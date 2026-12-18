/** Small messages avoid duplicating a whole photo-heavy archive in the native bridge. */
export interface DocumentDestination {
  chooseFile(options: {
    filename: string;
  }): Promise<{ chosen: boolean; ticket?: string }>;
  writeChunk(options: {
    ticket: string;
    text: string;
    final: boolean;
  }): Promise<void>;
  abortWrite(options: { ticket: string }): Promise<void>;
}
const maxChunk = 128 * 1024;
export async function saveDocument(
  target: DocumentDestination,
  filename: string,
  json: string,
) {
  const { chosen, ticket } = await target.chooseFile({ filename });
  if (!chosen) return false;
  if (!ticket) throw new Error("没有可写入的目标文件");
  try {
    let start = 0;
    do {
      let end = Math.min(start + maxChunk, json.length);
      // Do not split a supplementary character across two bridge messages.
      const last = json.charCodeAt(end - 1);
      if (end < json.length && last >= 0xd800 && last <= 0xdbff) end--;
      await target.writeChunk({
        ticket,
        text: json.slice(start, end),
        final: end === json.length,
      });
      start = end;
    } while (start < json.length);
    return true;
  } catch (error) {
    await target.abortWrite({ ticket }).catch(() => {});
    throw error;
  }
}
