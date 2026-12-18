export interface BirthdayParts {
  year: string;
  month: string;
  day: string;
}

export function birthdayParts(birthday = ""): BirthdayParts {
  const [year = "", month = "", day = ""] = birthday.split("-");
  return { year, month, day };
}

export function birthdayError(parts: BirthdayParts): string {
  if (
    !/^\d{0,4}$/.test(parts.year) ||
    !/^\d{0,2}$/.test(parts.month) ||
    !/^\d{0,2}$/.test(parts.day)
  )
    return "日期请填写数字";
  if (parts.month && (+parts.month < 1 || +parts.month > 12))
    return "月份应在 1 至 12 之间";
  if (parts.day && (+parts.day < 1 || +parts.day > 31))
    return "日期应在 1 至 31 之间";
  if (
    parts.year.length === 4 &&
    (+parts.year < 1 || +parts.year > new Date().getFullYear())
  )
    return "请填写有效的出生年份";
  if (parts.year.length !== 4 || !parts.month || !parts.day) return "";
  const date = new Date(
    `${parts.year}-${parts.month.padStart(2, "0")}-${parts.day.padStart(2, "0")}T12:00:00+08:00`,
  );
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCDate() !== +parts.day ||
    date.getUTCMonth() + 1 !== +parts.month
  )
    return "这一天不存在，请检查年月日";
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (
    `${parts.year}-${parts.month.padStart(2, "0")}-${parts.day.padStart(2, "0")}` >
    today
  )
    return "出生日期不能晚于今天";
  return "";
}

export function completeBirthday(parts: BirthdayParts): string {
  if (
    birthdayError(parts) ||
    parts.year.length !== 4 ||
    !parts.month ||
    !parts.day
  )
    return "";
  return `${parts.year}-${parts.month.padStart(2, "0")}-${parts.day.padStart(2, "0")}`;
}
