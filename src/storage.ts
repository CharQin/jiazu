import { prepareBackup } from "./backup.ts";
import { createEmpty } from "./model.ts";
import type { FamilyData } from "./model.ts";

const currentKey = "family",
  previousKey = "before-replacement",
  revisionKey = "workspace-revision";

export class WorkspaceConflict extends Error {
  constructor() {
    super(
      "本页资料已过期，未覆盖其他页面的更改。请先导出本页资料，再重新读取本机最新版。",
    );
  }
}
class UpgradeBlocked extends Error {}
let connection: Promise<IDBDatabase> | undefined;
function db() {
  if (!connection)
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      // Fence out v1 tabs: those writers do not check the workspace revision.
      const request = indexedDB.open("jiazu-local", 2);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(
          new UpgradeBlocked(
            "请关闭其他打开「家族」的页面或旧版窗口，再重新读取。",
          ),
        );
      };
      request.onupgradeneeded = (event) => {
        if (event.oldVersion === 0) request.result.createObjectStore("data");
      };
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          connection = undefined;
          database.close();
          return;
        }
        database.onversionchange = () => {
          database.close();
          connection = undefined;
        };
        database.onclose = () => {
          connection = undefined;
        };
        resolve(database);
      };
      request.onerror = () => {
        if (blocked) connection = undefined;
        reject(request.error);
      };
    }).catch((error) => {
      // A blocked open is still pending in IndexedDB. Reuse the actionable
      // rejection instead of queuing a second open behind it indefinitely.
      if (!(error instanceof UpgradeBlocked)) connection = undefined;
      throw error;
    });
  return connection;
}
export function loadErrorMessage(error: unknown) {
  return error instanceof UpgradeBlocked
    ? error.message
    : "暂时无法读取本机资料。请保留应用数据，重试后再继续。";
}
function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
// Only await requests on this transaction inside run. Even successful puts
// are provisional: quota errors can still abort the commit afterwards.
async function transaction<T>(
  run: (store: IDBObjectStore) => Promise<T>,
  mode: IDBTransactionMode = "readwrite",
): Promise<T> {
  const database = await db();
  const tx = database.transaction("data", mode);
  const committed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("本机存储事务未完成"));
  });
  try {
    const [value] = await Promise.all([run(tx.objectStore("data")), committed]);
    return value;
  } catch (error) {
    // Also roll back synchronous validation/structured-clone failures.
    try {
      tx.abort();
    } catch {
      /* Already aborted by IndexedDB. */
    }
    throw error;
  }
}
export const readRevision = (): Promise<string | undefined> =>
  transaction((store) => result(store.get(revisionKey)), "readonly");

export const readWorkspace = () =>
  transaction(async (store) => {
    const [raw, stamp, count] = await Promise.all([
      result(store.get(currentKey)),
      result(store.get(revisionKey)),
      result(store.count(previousKey)),
    ]);
    const data = prepareBackup(raw === undefined ? createEmpty() : raw);
    if (raw === undefined) store.put(data, currentKey);
    const revision: string = stamp ?? crypto.randomUUID();
    if (stamp == null) store.put(revision, revisionKey);
    return { data, revision, hasPrevious: count !== 0 };
  });

function change<T>(
  expected: string,
  run: (store: IDBObjectStore) => T | Promise<T>,
) {
  return transaction(async (store) => {
    if (!expected || (await result(store.get(revisionKey))) !== expected)
      throw new WorkspaceConflict();
    const value = await run(store);
    // A fresh token even on undo: restoring identical bytes must not revive a stale writer.
    const revision = crypto.randomUUID();
    store.put(revision, revisionKey);
    return { revision, value };
  });
}
export const writeData = (data: FamilyData, expected: string) =>
  change(expected, (store) => {
    store.put(data, currentKey);
  });
export const replaceData = (next: FamilyData, expected: string) =>
  change(expected, async (store) => {
    const previous = await result(store.get(currentKey));
    if (previous === undefined) throw new WorkspaceConflict();
    store.put(previous, previousKey);
    store.put(next, currentKey);
    return next;
  });
export const forgetPrevious = (expected: string) =>
  change(expected, (store) => {
    store.delete(previousKey);
  });
export const undoReplacement = (expected: string) =>
  change(expected, async (store) => {
    const previous = prepareBackup(await result(store.get(previousKey)));
    store.put(previous, currentKey);
    store.delete(previousKey);
    return previous;
  });
