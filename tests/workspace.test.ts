import test from "node:test";
import assert from "node:assert/strict";
import { createEmpty, relationshipPath, validateData } from "../src/model.ts";
import {
  readBackupFile,
  prepareBackup,
  maxBackupBytes,
} from "../src/backup.ts";
import { familyDirectory } from "../src/directory.ts";

const fixture = () => {
  const d = createEmpty("测试成员", "合成样例");
  Object.assign(d.people[0], {
    address: "North 区",
    occupation: "教师",
    tags: ["示例"],
    phone: "12345",
  });
  d.memories.push({
    id: "m",
    personId: d.selfId,
    date: "2020-05-10",
    title: "合成记录",
    note: "",
    kind: "聚会",
  });
  return d;
};
test("local backup preview handles BOM and round-trips without mutating the source", async () => {
  const d = fixture(),
    snapshot = structuredClone(d);
  const n = await readBackupFile(new Blob(["\uFEFF" + JSON.stringify(d)]));
  assert.deepEqual(d, snapshot);
  assert.deepEqual(prepareBackup(JSON.parse(JSON.stringify(n))), n);
});
test("invalid JSON never includes the input text in the user-facing error", async () => {
  await assert.rejects(
    () => readBackupFile(new Blob(["not-json secret-sentinel"])),
    (e) =>
      e instanceof Error &&
      /JSON/.test(e.message) &&
      !e.message.includes("secret-sentinel"),
  );
  await assert.rejects(
    () => readBackupFile({ size: maxBackupBytes + 1 } as Blob),
    /30 MB/,
  );
});
test("external avatar references are removed without changing the supplied object", () => {
  const d = fixture();
  d.people[0].avatar = "https://invalid.example/test";
  const safe = prepareBackup(d);
  assert.equal(safe.people[0].avatar, "");
  assert.notEqual(d.people[0].avatar, "");
});
test("reject malformed records and ambiguous memory identities before replacement", () => {
  const d = fixture();
  assert.throws(() => validateData({ ...d, people: [null] }), /记录/);
  assert.throws(
    () => validateData({ ...d, memories: [d.memories[0], d.memories[0]] }),
    /往来/,
  );
});
test("contradictory generations are caught even without explicit siblings", () => {
  const d = fixture(),
    p = d.people[0];
  d.people.push(
    { ...p, id: "mid", parentIds: [p.id] },
    { ...p, id: "last", parentIds: ["mid", p.id] },
  );
  assert.throws(() => validateData(d), /辈分有冲突/);
});
test("map and roster search combine normalized name, address, occupation, phone and tags", () => {
  const idx = familyDirectory(fixture());
  for (const q of ["  ＮＯＲＴＨ   教师 ", "示例 １２３", "我 测试成员", " "])
    assert.equal(idx.findPeople(q, "all").length, 1);
  assert.equal(idx.findPeople("North", "mother").length, 0);
  assert.equal(idx.findPeople("南区", "all").length, 0);
  assert.equal(idx.findMemories("聚会 2020 测试").length, 1);
  assert.equal(idx.findMemories("undefined").length, 0);
});
test("relationship traversal works from incoming one-way links and unknown targets", () => {
  const d = fixture(),
    p = d.people[0];
  d.people.push(
    { ...p, id: "child", parentIds: [p.id] },
    { ...p, id: "grandchild", parentIds: ["child"] },
  );
  assert.deepEqual(
    relationshipPath(d, "grandchild").map((p) => p.id),
    [d.selfId, "child", "grandchild"],
  );
  assert.deepEqual(relationshipPath(d, "absent"), []);
});
