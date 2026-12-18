import { Capacitor, registerPlugin } from "@capacitor/core";
import { today } from "./model";
import type { FamilyData } from "./model";
import { saveDocument } from "./documentExport";
import type { DocumentDestination } from "./documentExport";
const LocalBackup = registerPlugin<DocumentDestination>("LocalBackup");
export async function exportBackup(data: FamilyData) {
  const filename = `家族备份-${today()}.json`;
  if (Capacitor.getPlatform() === "android") {
    return saveDocument(LocalBackup, filename, JSON.stringify(data));
  } else {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  return true;
}
