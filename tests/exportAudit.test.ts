import assert from "node:assert/strict";
import test from "node:test";
import { saveDocument } from "../src/documentExport.ts";
import { createEmpty } from "../src/model.ts";
import { maxBackupBytes, readBackupFile } from "../src/backup.ts";

test("large user-selected archives need opt-in before reading but can be restored", async () => {
  const d = createEmpty("合成成员");
  d.people[0].note = "x".repeat(maxBackupBytes);
  const file = new Blob([JSON.stringify(d)]);
  assert.ok(file.size > maxBackupBytes);
  await assert.rejects(() => readBackupFile(file), /30 MB/);
  const restored = await readBackupFile(file, true);
  assert.equal(restored.people[0].note.length, d.people[0].note.length);
});
test("document export keeps astral names intact across bounded ordered native writes", async () => {
  const fixture = "x".repeat(128 * 1024 - 1) + "𠮷" + "例".repeat(150000),
    buffers: Buffer[] = [];
  let closes = 0;
  const result = await saveDocument(
    {
      chooseFile: async () => ({ chosen: true, ticket: "test" }),
      writeChunk: async ({ ticket, text, final }) => {
        assert.equal(ticket, "test");
        assert.ok(text.length <= 128 * 1024);
        assert.equal(closes, 0);
        buffers.push(Buffer.from(text));
        if (final) closes++;
      },
      abortWrite: () => {
        throw new Error("unexpected abort");
      },
    },
    "合成.json",
    fixture,
  );
  assert.equal(result, true);
  assert.equal(closes, 1);
  assert.ok(buffers.length >= 3);
  assert.equal(Buffer.concat(buffers).toString("utf8"), fixture);
});
test("picker cancellation never writes; a provider failure aborts only the selected document", async () => {
  let attempts = 0,
    aborts = 0;
  const port = {
    chooseFile: async () => ({ chosen: false, ticket: "x" }),
    writeChunk: async () => {
      attempts++;
      throw new Error("provider");
    },
    abortWrite: async ({ ticket }: { ticket: string }) => {
      assert.equal(ticket, "x");
      aborts++;
    },
  };
  assert.equal(await saveDocument(port, "test", "many"), false);
  assert.equal(attempts, 0);
  assert.equal(aborts, 0);
  port.chooseFile = async () => ({ chosen: true, ticket: "x" });
  await assert.rejects(() => saveDocument(port, "test", "many"), /provider/);
  assert.equal(attempts, 1);
  assert.equal(aborts, 1);
});
