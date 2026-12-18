import { useEffect, useState } from "react";

const lunarCache = new Map<string, string>();
let lunarLoader: Promise<typeof import("./birthday.ts")> | undefined;

export function useLunarBirthday(birthday: string): string {
  const [loaded, setLoaded] = useState<{ key: string; text: string }>({
    key: "",
    text: "",
  });

  const cached = birthday ? lunarCache.get(birthday) : "";

  useEffect(() => {
    if (!birthday || lunarCache.has(birthday)) return;
    let active = true;
    lunarLoader ??= import("./birthday.ts");
    void lunarLoader.then((mod) => {
      const text = mod.lunarBirthday(birthday);
      lunarCache.set(birthday, text);
      if (active) setLoaded({ key: birthday, text });
    });
    return () => {
      active = false;
    };
  }, [birthday]);

  if (!birthday) return "";
  if (cached !== undefined) return cached;
  return loaded.key === birthday ? loaded.text : "";
}
