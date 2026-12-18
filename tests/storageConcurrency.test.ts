import test from "node:test";
import assert from "node:assert/strict";
import { createEmpty } from "../src/model.ts";
import { prepareBackup } from "../src/backup.ts";
import { createWorkspaceSession } from "../src/useFamilyWorkspace.ts";
import * as disk from "../src/storage.ts";

const sample = (title: string) => prepareBackup(createEmpty("合成成员", title));

// Node has no IndexedDB. Model just this store's API: same-scope transactions
// run in order; request success is provisional until the transaction commits.
// No browser profile, disk files or network are involved.
function memoryIDB(
  t: { after(fn: () => void): void },
  blockFirstUpgrade = false,
) {
  const rows = new Map<string, unknown>();
  let tail = Promise.resolve();
  const writes: unknown[] = [];
  let abortCommits = 0;
  let hold: (() => Promise<void>) | undefined;
  function holdNextCommit() {
    const started = Promise.withResolvers<void>(),
      released = Promise.withResolvers<void>();
    hold = () => {
      started.resolve();
      return released.promise;
    };
    return { started: started.promise, release: released.resolve };
  }
  let finishUpgrade: (() => void) | undefined;
  const versions: number[] = [];
  const db = {
    onversionchange: null as (() => void) | null,
    close() {},
    transaction() {
      const queue: (() => void)[] = [];
      let working: Map<string, unknown>,
        aborted = false,
        changed = false;
      function request(op: () => unknown) {
        const req = {
          result: undefined as unknown,
          onsuccess: null as (() => void) | null,
        };
        queue.push(() => {
          req.result = op();
          req.onsuccess?.();
        });
        return req;
      }
      const tx = {
        oncomplete: null as (() => void) | null,
        onabort: null as (() => void) | null,
        error: null as Error | null,
        abort() {
          aborted = true;
        },
        objectStore() {
          return {
            transaction: tx,
            get: (key: string) =>
              request(() => structuredClone(working.get(key))),
            count: (key: string) => request(() => Number(working.has(key))),
            put(value: unknown, key: string) {
              const copy = structuredClone(value);
              return request(() => {
                changed = true;
                if (key === "family") writes.push(copy);
                working.set(key, copy);
                return key;
              });
            },
            delete: (key: string) =>
              request(() => {
                changed = true;
                working.delete(key);
              }),
          };
        },
      };
      tail = tail.then(async () => {
        working = new Map(rows);
        // Let request success continuations enqueue work before auto-commit.
        while (queue.length && !aborted) {
          queue.shift()!();
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
        if (changed && hold) {
          const wait = hold;
          hold = undefined;
          await wait();
        }
        if (changed && abortCommits > 0) {
          abortCommits--;
          aborted = true;
          tx.error = new DOMException("synthetic quota", "QuotaExceededError");
        }
        if (aborted) tx.onabort?.();
        else {
          rows.clear();
          for (const entry of working) rows.set(...entry);
          tx.oncomplete?.();
        }
      });
      return tx;
    },
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: {
      open(_name: string, version: number) {
        versions.push(version);
        const req = {
          result: db,
          onsuccess: null as (() => void) | null,
          onblocked: null as (() => void) | null,
          onupgradeneeded: null as
            ((event: { oldVersion: number }) => void) | null,
        };
        if (blockFirstUpgrade && versions.length === 1) {
          queueMicrotask(() => req.onblocked?.());
          finishUpgrade = () => {
            req.onupgradeneeded?.({ oldVersion: 1 });
            req.onsuccess?.();
          };
        } else queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    },
  });
  t.after(() => {
    db.onversionchange?.();
    if (descriptor) Object.defineProperty(globalThis, "indexedDB", descriptor);
    else Reflect.deleteProperty(globalThis, "indexedDB");
  });
  return {
    rows,
    writes,
    holdNextCommit,
    versions,
    finishUpgrade: () => finishUpgrade!(),
    failCommits: (count: number) => {
      abortCommits = count;
    },
  };
}

test("two tabs opening an empty workspace get the same committed starter", async (t) => {
  const { writes } = memoryIDB(t);
  const [a, b] = await Promise.all([
    disk.readWorkspace(),
    disk.readWorkspace(),
  ]);
  assert.ok(a.data);
  assert.deepEqual(a, b);
  assert.equal(writes.length, 1);
});

test("a stale tab cannot overwrite a newer edit", async (t) => {
  const { rows } = memoryIDB(t);
  rows.set("family", sample("initial"));
  const a = await disk.readWorkspace(),
    b = await disk.readWorkspace();
  await disk.writeData(sample("winner"), a.revision);
  await assert.rejects(
    disk.writeData(sample("stale"), b.revision),
    disk.WorkspaceConflict,
  );
  assert.equal((await disk.readWorkspace()).data?.title, "winner");
});

test("all destructive actions check the same revision, including a replaced restore point", async (t) => {
  const { rows } = memoryIDB(t);
  const start = await disk.readWorkspace();
  const a = await disk.replaceData(sample("first import"), start.revision);
  const b = await disk.replaceData(sample("second import"), a.revision);
  const committed = structuredClone(rows);
  for (const stale of [
    () => disk.replaceData(sample("stale replacement"), a.revision),
    () => disk.undoReplacement(a.revision),
    () => disk.forgetPrevious(a.revision),
  ]) {
    await assert.rejects(stale, disk.WorkspaceConflict);
    assert.deepEqual(rows, committed);
  }
  const undo = await disk.undoReplacement(b.revision);
  assert.equal(undo.value.title, "first import");
  assert.equal(rows.has("before-replacement"), false);
  // An identical current payload (ABA) does not resurrect its old revision.
  await assert.rejects(
    disk.writeData(sample("late edit"), a.revision),
    disk.WorkspaceConflict,
  );
});

test("simultaneous submissions from two tabs: exactly one commits", async (t) => {
  memoryIDB(t);
  const { revision } = await disk.readWorkspace();
  const attempts = await Promise.allSettled([
    disk.writeData(sample("A"), revision),
    disk.replaceData(sample("B"), revision),
  ]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(
    attempts.some(
      (r) =>
        r.status === "rejected" && r.reason instanceof disk.WorkspaceConflict,
    ),
  );
  const saved = await disk.readWorkspace();
  assert.equal(
    saved.data.title,
    attempts[0].status === "fulfilled" ? "A" : "B",
  );
  assert.equal(saved.hasPrevious, saved.data.title === "B");
});

test("v1 payloads remain untouched on open; replace snapshots disk, undo uses the normal migration", async (t) => {
  const { rows } = memoryIDB(t);
  const old = createEmpty("旧格式合成成员", "legacy");
  delete old.revision;
  rows.set("family", structuredClone(old));
  rows.set("before-replacement", sample("older checkpoint"));
  const start = await disk.readWorkspace();
  assert.deepEqual(start.data, prepareBackup(old));
  assert.deepEqual(rows.get("family"), old);
  assert.ok(start.hasPrevious);
  start.data.title = "not on disk";
  const replaced = await disk.replaceData(sample("new"), start.revision);
  assert.deepEqual(rows.get("before-replacement"), old);
  const undo = await disk.undoReplacement(replaced.revision);
  assert.deepEqual(undo.value, prepareBackup(old));
  assert.deepEqual((await disk.readWorkspace()).data, undo.value);
});

test("aborted replace/undo/forget preserve BOTH records and revision; same action can retry", async (t) => {
  const { rows, failCommits } = memoryIDB(t);
  let { revision } = await disk.readWorkspace();
  for (const mutate of [
    (v: string) => disk.replaceData(sample("new"), v),
    (v: string) => disk.undoReplacement(v),
    (v: string) => disk.replaceData(sample("another"), v),
    (v: string) => disk.forgetPrevious(v),
  ]) {
    const before = structuredClone(rows);
    failCommits(1);
    await assert.rejects(mutate(revision), { name: "QuotaExceededError" });
    assert.deepEqual(rows, before);
    revision = (await mutate(revision)).revision;
    assert.equal((await disk.readWorkspace()).revision, revision);
  }
  assert.equal(rows.has("before-replacement"), false);
});

test("invalid current/undo data is never replaced with a starter or consumed", async (t) => {
  const { rows } = memoryIDB(t);
  rows.set("family", { version: -1 });
  rows.set("before-replacement", { version: -2 });
  let before = structuredClone(rows);
  await assert.rejects(disk.readWorkspace());
  assert.deepEqual(rows, before);
  rows.set("family", sample("valid"));
  const current = await disk.readWorkspace();
  before = structuredClone(rows);
  await assert.rejects(disk.undoReplacement(current.revision));
  assert.deepEqual(rows, before);
  const bad = Object.assign(sample("uncloneable"), { extra() {} });
  await assert.rejects(disk.replaceData(bad, current.revision), {
    name: "DataCloneError",
  });
  await disk.readWorkspace(); // wait for the failed transaction's abort
  assert.deepEqual(rows, before);
});

const session = (messages: string[] = []) =>
  createWorkspaceSession((message) => messages.push(message));

test("failed initial commit exposes only loadError; retry publishes a committed starter", async (t) => {
  const { rows, failCommits } = memoryIDB(t);
  const tab = session();
  failCommits(1);
  await tab.load();
  assert.equal(tab.getSnapshot().data, null);
  assert.match(tab.getSnapshot().loadError, /重试/);
  assert.equal(rows.size, 0);
  await tab.load();
  assert.deepEqual(tab.getSnapshot().data, rows.get("family"));
  assert.equal(tab.getSnapshot().loadError, "");
});

test("one transient failure retries; a persistent failure keeps an exportable draft and can retry without editing", async (t) => {
  const { rows, writes, failCommits } = memoryIDB(t);
  const messages: string[] = [],
    tab = session(messages);
  await tab.load();
  const first = sample("first");
  failCommits(1);
  const saving = tab.edit(first);
  assert.equal(tab.getSnapshot().status, "saving");
  await saving;
  assert.deepEqual(rows.get("family"), first);
  assert.equal(tab.getSnapshot().status, "saved");
  const draft = sample("last unsaved");
  const before = writes.length;
  failCommits(20);
  await tab.edit(draft);
  assert.equal(writes.length - before, 2); // no unbounded retry loop
  await tab.load();
  assert.equal(tab.getSnapshot().data, draft);
  assert.equal(tab.getSnapshot().status, "error");
  assert.deepEqual(rows.get("family"), first);
  assert.match(messages.at(-1)!, /导出/);
  failCommits(0);
  await tab.retrySave();
  assert.deepEqual(rows.get("family"), draft);
  assert.equal(tab.getSnapshot().status, "saved");
});

test("an older commit cannot announce a newer draft as saved; archive waits for the last edit", async (t) => {
  const { rows, holdNextCommit, writes } = memoryIDB(t);
  const tab = session();
  await tab.load();
  const gate = holdNextCommit();
  const oldSave = tab.edit(sample("in flight"));
  await gate.started;
  const skipped = tab.edit(sample("superseded"));
  const latest = sample("latest");
  const lastSave = tab.edit(latest);
  const replaced = tab.changeArchive("replace", sample("import"));
  assert.ok(tab.getSnapshot().busy);
  assert.equal(await tab.changeArchive("undo"), null);
  gate.release();
  await oldSave;
  assert.equal(tab.getSnapshot().data, latest);
  assert.equal(tab.getSnapshot().status, "saving");
  await Promise.all([skipped, lastSave, replaced]);
  assert.deepEqual(rows.get("before-replacement"), latest);
  assert.ok(
    !writes.some((w) => (w as { title: string }).title === "superseded"),
  );
  assert.equal(tab.getSnapshot().data?.title, "import");
  assert.deepEqual(await tab.changeArchive("undo"), latest);
  assert.equal(tab.getSnapshot().hasPrevious, false);
  assert.equal(tab.getSnapshot().busy, false);
});

test("a failed draft blocks undo even while a save is in flight; recovery keeps the original checkpoint", async (t) => {
  const { rows, failCommits } = memoryIDB(t);
  const tab = session();
  await tab.load();
  const original = tab.getSnapshot().data;
  await tab.changeArchive("replace", sample("replacement"));
  const before = structuredClone(rows);
  failCommits(10);
  const draft = sample("unsaved but exportable");
  tab.edit(draft);
  assert.equal(await tab.changeArchive("undo"), null);
  assert.equal(await tab.changeArchive("forget"), null);
  assert.deepEqual(rows, before);
  assert.equal(tab.getSnapshot().status, "error");
  assert.equal(tab.getSnapshot().data, draft);
  assert.ok(tab.getSnapshot().hasPrevious);
  failCommits(0);
  assert.equal(await tab.changeArchive("replace", sample("not allowed")), null);
  assert.deepEqual(rows, before);
  await tab.retrySave();
  assert.deepEqual(rows.get("family"), draft);
  assert.deepEqual(await tab.changeArchive("undo"), original);
  assert.equal(tab.getSnapshot().status, "saved");
});

test("retry after another tab's commit never rebases a dirty snapshot or reports saved", async (t) => {
  const { rows, writes, failCommits } = memoryIDB(t);
  const messages: string[] = [],
    a = session(messages),
    b = session();
  await Promise.all([a.load(), b.load()]);
  failCommits(2);
  const draft = sample("offline draft");
  await a.edit(draft);
  await b.changeArchive("replace", sample("authoritative archive"));
  const before = structuredClone(rows),
    count = writes.length;
  await a.retrySave();
  await a.retrySave();
  assert.equal(await a.changeArchive("undo"), null);
  assert.equal(a.getSnapshot().data, draft);
  assert.equal(a.getSnapshot().status, "error");
  assert.match(messages.at(-1)!, /过期.*导出/);
  assert.deepEqual(rows, before);
  assert.equal(writes.length, count);
});

test("delayed confirmation from an older render cannot consume a newer archive", async (t) => {
  const { rows } = memoryIDB(t);
  const tab = session();
  await tab.load();
  await tab.changeArchive("replace", sample("first"));
  const oldRender = tab.getSnapshot().data;
  await tab.changeArchive("replace", sample("second"));
  const before = structuredClone(rows);
  assert.equal(await tab.changeArchive("undo", undefined, oldRender), null);
  assert.deepEqual(rows, before);
  assert.ok(tab.getSnapshot().hasPrevious);
});

test("retry while a v1 tab still blocks upgrade does not hang or queue more opens", async (t) => {
  const { rows, versions, finishUpgrade } = memoryIDB(t, true);
  const legacy = sample("v1 payload");
  rows.set("family", legacy);
  const tab = session();
  await tab.load();
  assert.match(tab.getSnapshot().loadError, /关闭.*旧版/);
  await tab.load();
  assert.equal(tab.getSnapshot().data, null);
  assert.deepEqual(versions, [2]);
  finishUpgrade();
  await tab.load();
  assert.deepEqual(versions, [2, 2]);
  assert.deepEqual(tab.getSnapshot().data, legacy);
  assert.equal(tab.getSnapshot().loadError, "");
});

test("explicit conflict recovery reads before discarding, restores checkpoint state and resumes editing", async (t) => {
  const { rows } = memoryIDB(t);
  const a = session(),
    b = session();
  await Promise.all([a.load(), b.load()]);
  await b.changeArchive("replace", sample("on disk"));
  const draft = sample("keep me on read failure"),
    newerDraft = sample("after confirm opened");
  await a.edit(draft);
  assert.ok(a.getSnapshot().conflicted);
  await a.edit(newerDraft);
  assert.equal(await a.reloadLatest(draft), false); // expired confirmation
  const committed = structuredClone(rows.get("family"));
  rows.set("family", { invalid: true });
  assert.equal(await a.reloadLatest(), false);
  assert.equal(a.getSnapshot().data, newerDraft);
  assert.equal(a.getSnapshot().status, "error");
  assert.ok(a.getSnapshot().conflicted);
  rows.set("family", committed);
  assert.equal(await a.reloadLatest(), true);
  assert.deepEqual(a.getSnapshot().data, committed);
  assert.equal(a.getSnapshot().status, "saved");
  assert.equal(a.getSnapshot().conflicted, false);
  assert.ok(a.getSnapshot().hasPrevious);
  const next = sample("edited after reload");
  await a.edit(next);
  assert.deepEqual(rows.get("family"), next);
});

test("resuming an idle tab detects a stale saved indicator without replacing its displayed data", async (t) => {
  const { rows, failCommits } = memoryIDB(t);
  const a = session(),
    b = session();
  await Promise.all([a.load(), b.load()]);
  const old = a.getSnapshot().data;
  await b.changeArchive("replace", sample("new while away"));
  await a.resume();
  assert.ok(a.getSnapshot().conflicted);
  assert.equal(a.getSnapshot().status, "error");
  assert.equal(a.getSnapshot().data, old);
  assert.ok(await a.reloadLatest());
  failCommits(2);
  await a.edit(sample("retry on return"));
  assert.equal(a.getSnapshot().status, "error");
  await a.resume();
  assert.equal(a.getSnapshot().status, "saved");
  assert.equal(
    (rows.get("family") as { title: string }).title,
    "retry on return",
  );
});

test("failed replacement is not published or marked undoable; a later attempt can commit", async (t) => {
  const { rows, failCommits, holdNextCommit } = memoryIDB(t);
  const tab = session();
  await tab.load();
  const initial = tab.getSnapshot().data,
    next = sample("preview");
  const before = structuredClone(rows),
    gate = holdNextCommit();
  failCommits(1);
  const attempt = tab.changeArchive("replace", next);
  await gate.started;
  assert.ok(tab.getSnapshot().busy);
  assert.equal(tab.getSnapshot().data, initial);
  assert.equal(tab.getSnapshot().hasPrevious, false);
  gate.release();
  assert.equal(await attempt, null);
  assert.deepEqual(rows, before);
  assert.equal(tab.getSnapshot().data, initial);
  assert.equal(tab.getSnapshot().hasPrevious, false);
  assert.equal(tab.getSnapshot().busy, false);
  assert.equal(await tab.changeArchive("replace", next), next);
  assert.ok(tab.getSnapshot().hasPrevious);
});
