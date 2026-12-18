import { automaticHouseholds } from "./households.ts";
import { completeFamilyRelations, migrateData, validateData } from "./model.ts";
import type { FamilyData } from "./model.ts";

export const maxBackupBytes = 30 * 1024 * 1024;
export function prepareBackup(value: unknown): FamilyData {
  return validateData(
    automaticHouseholds(
      completeFamilyRelations(migrateData(validateData(value))),
    ),
  );
}
export async function readBackupFile(
  file: Blob,
  allowLarge = false,
): Promise<FamilyData> {
  if (!allowLarge && file.size > maxBackupBytes)
    throw new Error("此备份超过 30 MB，读取前需要确认");
  const text = await file.text();
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(
      "无法解析 JSON，请选择完整的家族备份文件。当前资料未更改。",
    );
  }
  return prepareBackup(value);
}
