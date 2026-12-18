import { Lunar, LunarYear, Solar } from "lunar-typescript";
import {
  birthdayError,
  birthdayParts,
  completeBirthday,
} from "./birthdayDate.ts";
import type { BirthdayParts } from "./birthdayDate.ts";
import type { Person } from "./model.ts";
import { isFriend } from "./model.ts";

export { birthdayError, birthdayParts, completeBirthday };
export type { BirthdayParts };

function birthLunar(birthday: string) {
  const [year, month, day] = birthday.split("-").map(Number);
  return Solar.fromYmd(year, month, day).getLunar();
}
function lunarMonthDay(lunar: Lunar) {
  return `${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`;
}
export function lunarBirthday(birthday: string): string {
  if (!birthday || !completeBirthday(birthdayParts(birthday))) return "";
  try {
    const birth = birthLunar(birthday);
    return `${birth.getYear()}${birth.getYearInGanZhi()}年 ${lunarMonthDay(birth)}`;
  } catch {
    return "暂无法换算农历";
  }
}
const DAY = 86_400_000;
export interface LunarBirthdayOccurrence {
  solarDate: string;
  lunarDate: string;
  days: number;
  adjustment: string;
}
const birthCache = new Map<
  string,
  { year: number; month: number; day: number }
>();
export function nextLunarBirthday(
  birthday: string,
  now = new Date(),
): LunarBirthdayOccurrence | null {
  if (!birthday || !completeBirthday(birthdayParts(birthday))) return null;
  try {
    // Represent each Beijing calendar day as an integer, without host timezone or DST.
    const today = Math.floor((now.getTime() + 8 * 3_600_000) / DAY);
    const civil = new Date(today * DAY);
    const currentYear = Solar.fromYmd(
      civil.getUTCFullYear(),
      civil.getUTCMonth() + 1,
      civil.getUTCDate(),
    )
      .getLunar()
      .getYear();
    let birth = birthCache.get(birthday);
    if (!birth) {
      const lunar = birthLunar(birthday);
      birth = {
        year: lunar.getYear(),
        month: lunar.getMonth(),
        day: lunar.getDay(),
      };
      if (birthCache.size >= 5000) birthCache.clear();
      birthCache.set(birthday, birth);
    }
    for (
      let year = Math.max(currentYear, birth.year);
      year <= currentYear + 1;
      year++
    ) {
      const calendar = LunarYear.fromYear(year);
      // Prefer the actual leap month; fall back only when that year's leap month is absent.
      const month =
        calendar.getMonth(birth.month) ??
        calendar.getMonth(Math.abs(birth.month));
      if (!month) continue;
      const day = Math.min(birth.day, month.getDayCount());
      const lunar = Lunar.fromYmd(year, month.getMonth(), day);
      const solar = lunar.getSolar();
      const occurrence =
        Date.UTC(solar.getYear(), solar.getMonth() - 1, solar.getDay()) / DAY;
      if (occurrence < today) continue;
      const adjustments = [];
      if (month.getMonth() !== birth.month)
        adjustments.push("当年无对应闰月，按常月");
      if (day !== birth.day) adjustments.push("当月无三十，按廿九");
      return {
        solarDate: solar.toYmd(),
        lunarDate: lunarMonthDay(lunar),
        days: occurrence - today,
        adjustment: adjustments.join("；"),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function upcomingBirthdays(people: Person[], now = new Date()) {
  return people
    .filter((p) => p.birthday && !p.deceased && !isFriend(p))
    .flatMap((person) => {
      const next = nextLunarBirthday(person.birthday, now);
      return next ? [{ person, ...next }] : [];
    })
    .sort((a, b) => a.days - b.days);
}
