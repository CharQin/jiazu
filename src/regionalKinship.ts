import relationship from "relationship.js";

export type DialectId =
  | "mandarin"
  | "northern"
  | "southwest"
  | "sichuan"
  | "xiang"
  | "gan"
  | "hakka"
  | "minnan"
  | "cantonese";

export interface DialectRegion {
  id: DialectId;
  name: string;
  short: string;
  area: string;
  data: Record<string, string[]>;
}

export const dialectStorageKey = "jiazu:dialect-region";

export const dialectRegions: readonly DialectRegion[] = [
  {
    id: "mandarin",
    name: "普通话（官话）",
    short: "官话",
    area: "全国通用标准称谓",
    data: {},
  },
  {
    id: "northern",
    name: "北方官话",
    short: "北方官话",
    area: "京津冀·鲁豫·东北",
    data: {
      f: ["爸", "爹"],
      m: ["妈", "娘"],
      "f,f": ["爷爷"],
      "f,m": ["奶奶"],
      "m,f": ["姥爷"],
      "m,m": ["姥姥"],
      "f,ob": ["大爷", "大伯"],
      "f,ob,w": ["大娘", "大妈"],
      "f,lb": ["叔叔", "老叔"],
      "f,lb,w": ["婶子", "婶儿"],
      "f,xs": ["姑姑", "姑"],
      "f,xs,h": ["姑父"],
      "m,xb": ["舅舅"],
      "m,xb,w": ["舅妈", "妗子"],
      "m,xs": ["姨", "姨妈"],
      "m,xs,h": ["姨夫"],
      "m,f,ob": ["大姥爷"],
      "m,f,ob,w": ["大姥姥"],
      "m,f,lb": ["小姥爷"],
      "m,f,lb,w": ["小姥姥"],
      "m,m,xb": ["舅姥爷"],
      "m,m,xb,w": ["舅姥姥"],
      "m,m,xs": ["姨姥姥"],
      "m,m,xs,h": ["姨姥爷"],
      "h,f": ["公公"],
      "h,m": ["婆婆"],
      "w,f": ["老丈人", "岳父"],
      "w,m": ["丈母娘", "岳母"],
      "s,w": ["儿媳妇"],
      "d,h": ["姑爷", "女婿"],
    },
  },
  {
    id: "southwest",
    name: "西南官话",
    short: "西南官话",
    area: "云贵·渝·鄂西·桂北",
    data: {
      f: ["爸爸 / 老汉"],
      m: ["妈妈 / 老妈"],
      "f,f": ["爷爷 / 公公"],
      "f,m": ["奶奶 / 婆婆"],
      "m,f": ["外爷 / 家公"],
      "m,m": ["外婆 / 家婆"],
      "f,ob": ["大伯 / 伯伯"],
      "f,ob,w": ["大妈 / 伯娘"],
      "f,lb": ["幺爸 / 幺叔"],
      "f,lb,w": ["幺婶 / 嬢嬢"],
      "f,os": ["大姑 / 姑妈"],
      "f,ls": ["幺姑 / 嬢嬢"],
      "f,xs,h": ["姑爹"],
      "m,xb": ["舅舅 / 舅爹"],
      "m,xb,w": ["舅娘 / 舅妈"],
      "m,os": ["大姨 / 姨妈"],
      "m,ls": ["幺姨 / 嬢嬢"],
      "m,xs,h": ["姨爹"],
      "f,f,ob": ["伯公 / 大爷爷"],
      "f,f,lb": ["叔公 / 幺爷爷"],
      "f,m,xb": ["舅公"],
      "m,f,xb": ["外伯公 / 外叔公"],
      "m,m,xb": ["舅公"],
      "h,f": ["家公 / 公公"],
      "h,m": ["家婆 / 婆婆"],
      "w,f": ["老丈人 / 岳父"],
      "w,m": ["丈母娘 / 岳母"],
      "f,xs,s&o": ["表哥 / 老表"],
      "f,xs,s&l": ["表弟 / 老表"],
      "m,xb,s&o": ["表哥 / 老表"],
      "m,xb,s&l": ["表弟 / 老表"],
      "s,w": ["儿媳妇"],
      "d,h": ["姑爷 / 女婿"],
    },
  },
  {
    id: "sichuan",
    name: "四川方言",
    short: "四川方言",
    area: "成都·川渝巴蜀",
    data: {
      f: ["老汉儿", "爸爸"],
      m: ["妈", "妈妈"],
      "f,f": ["爷爷"],
      "f,m": ["婆婆", "奶奶"],
      "m,f": ["嘎公 / 外公"],
      "m,m": ["嘎婆 / 外婆"],
      "f,f,f": ["老爷爷", "太公"],
      "f,f,m": ["老婆婆", "太婆"],
      "f,ob": ["大伯", "伯伯"],
      "f,ob,w": ["大妈", "伯娘"],
      "f,lb": ["幺爸", "二爸", "叔叔"],
      "f,lb,w": ["幺婶", "婶娘", "嬢嬢"],
      "f,os": ["大姑", "姑妈"],
      "f,ls": ["幺姑", "嬢嬢"],
      "f,xs,h": ["姑爷", "姑父"],
      "m,ob": ["大舅", "舅舅"],
      "m,lb": ["幺舅", "舅舅"],
      "m,xb,w": ["舅娘", "舅妈"],
      "m,os": ["大姨", "姨妈"],
      "m,ls": ["幺姨", "嬢嬢"],
      "m,xs,h": ["姨爹", "姨父"],
      "h,f": ["公公", "老汉儿"],
      "h,m": ["婆婆"],
      "w,f": ["老丈人", "岳父"],
      "w,m": ["丈母娘"],
      w: ["婆娘", "媳妇儿"],
      h: ["老公", "男人"],
      ob: ["哥", "大哥"],
      lb: ["老弟", "幺弟"],
      os: ["姐", "大姐"],
      ls: ["妹儿", "幺妹"],
      "ob,w": ["嫂子", "大嫂"],
      "lb,w": ["弟媳妇"],
      s: ["娃儿", "儿子"],
      d: ["闺女", "女儿", "幺妹儿"],
      "s,w": ["儿媳妇"],
      "d,h": ["女婿", "姑爷"],
      "f,xs,s&o": ["表哥", "老表"],
      "f,xs,s&l": ["表弟", "老表"],
      "m,xb,s&o": ["表哥", "老表"],
      "m,xb,s&l": ["表弟", "老表"],
    },
  },
  {
    id: "xiang",
    name: "湘语（湖南）",
    short: "湘语",
    area: "长沙·湘潭·衡阳·邵阳等",
    data: {
      f: ["爷老子", "爸爸", "老爸"],
      m: ["姆妈", "妈妈", "老妈"],
      "f,f": ["嗲嗲", "爷爷"],
      "f,m": ["娭毑", "奶奶"],
      "m,f": ["外公", "外嗲"],
      "m,m": ["外婆", "外娭毑"],
      "f,f,f": ["太嗲", "祖公"],
      "f,f,m": ["太娭毑", "祖婆"],
      "f,ob": ["伯伯", "大伯"],
      "f,ob,w": ["伯娘", "大妈"],
      "f,lb": ["满叔", "细叔", "叔叔"],
      "f,lb,w": ["满婶", "婶娘", "细婶"],
      "f,os": ["大姑", "姑妈"],
      "f,ls": ["满姑", "细姑", "姑姑"],
      "f,xs,h": ["姑爷", "姑父"],
      "m,ob": ["大舅", "舅爷"],
      "m,lb": ["满舅", "细舅", "舅舅"],
      "m,xb,w": ["舅娘", "舅妈"],
      "m,os": ["大姨", "姨妈"],
      "m,ls": ["满姨", "细姨", "阿姨"],
      "m,xs,h": ["姨爷", "姨父"],
      "h,f": ["公公", "家公"],
      "h,m": ["婆婆", "家婆"],
      "w,f": ["岳父", "丈人老子"],
      "w,m": ["岳母", "丈母娘"],
      w: ["堂客", "老婆"],
      h: ["老公"],
      ob: ["老兄", "哥哥"],
      lb: ["老弟", "满弟", "细弟"],
      os: ["姐姐", "阿姐"],
      ls: ["老妹", "满妹", "细妹"],
      s: ["崽", "儿子"],
      d: ["妹子", "女", "女儿"],
      "s,w": ["堂客媳妇", "儿媳妇"],
      "d,h": ["郎婿", "女婿"],
      "s,s": ["孙崽", "孙子"],
      "s,d": ["孙女"],
    },
  },
  {
    id: "gan",
    name: "赣语（江西）",
    short: "赣语",
    area: "南昌·抚州·吉安·宜春等",
    data: {
      f: ["爷", "爸爸", "阿爸"],
      m: ["娘", "妈妈", "阿妈"],
      "f,f": ["公公", "爷爷"],
      "f,m": ["婆婆", "奶奶"],
      "m,f": ["外公", "外公公"],
      "m,m": ["外婆", "外婆婆"],
      "f,f,f": ["太公"],
      "f,f,m": ["太婆"],
      "f,ob": ["大伯", "伯伯"],
      "f,ob,w": ["伯母", "伯娘"],
      "f,lb": ["细叔", "满叔", "叔叔"],
      "f,lb,w": ["婶子", "细婶", "婶娘"],
      "f,os": ["姑妈", "大姑"],
      "f,ls": ["细姑", "满姑", "姑姑"],
      "f,xs,h": ["姑丈", "姑父"],
      "m,ob": ["大舅", "舅舅"],
      "m,lb": ["细舅", "满舅", "舅舅"],
      "m,xb,w": ["舅娘", "舅妈"],
      "m,os": ["姨妈", "大姨"],
      "m,ls": ["细姨", "满姨", "阿姨"],
      "m,xs,h": ["姨丈", "姨父"],
      "h,f": ["家公", "公公"],
      "h,m": ["家婆", "婆婆"],
      "w,f": ["丈人", "老丈人"],
      "w,m": ["丈母娘"],
      ob: ["阿哥", "哥哥"],
      lb: ["细弟", "老弟"],
      os: ["阿姐", "姐姐"],
      ls: ["细妹", "老妹"],
      s: ["崽", "儿子"],
      d: ["女", "妹仔", "女儿"],
      "s,w": ["新妇", "儿媳妇"],
      "d,h": ["郎婿", "女婿"],
      "f,xs,s&o": ["表哥", "老表"],
      "f,xs,s&l": ["表弟", "老表"],
      "m,xb,s&o": ["表哥", "老表"],
      "m,xb,s&l": ["表弟", "老表"],
    },
  },
  {
    id: "hakka",
    name: "客家话",
    short: "客家话",
    area: "梅州·赣南·闽西·惠州等",
    data: {
      f: ["阿爸", "阿爷", "爷哀"],
      m: ["阿姆", "阿妈", "阿哀"],
      "f,f": ["阿公"],
      "f,m": ["阿婆"],
      "m,f": ["姐公", "外公"],
      "m,m": ["姐婆", "外婆"],
      "f,f,f": ["阿太", "太公"],
      "f,f,m": ["太婆"],
      "f,ob": ["阿伯", "伯公"],
      "f,ob,w": ["伯姆"],
      "f,lb": ["阿叔"],
      "f,lb,w": ["叔姆", "阿婶"],
      "f,os": ["阿姑", "姑妈"],
      "f,ls": ["阿姑", "细姑"],
      "f,xs,h": ["姑丈"],
      "m,xb": ["阿舅", "舅爷"],
      "m,xb,w": ["舅姆"],
      "m,os": ["大姨", "姨妈"],
      "m,ls": ["阿姨", "细姨"],
      "m,xs,h": ["姨丈"],
      "h,f": ["家官", "阿公"],
      "h,m": ["家娘", "阿婆"],
      "w,f": ["丈人老", "外父"],
      "w,m": ["丈人哀", "外母"],
      w: ["老婆", "脯娘"],
      h: ["老公"],
      ob: ["阿哥"],
      lb: ["老弟"],
      os: ["阿姐"],
      ls: ["老妹"],
      "ob,w": ["阿嫂"],
      "lb,w": ["老弟心舅"],
      s: ["赖仔", "细倈仔"],
      d: ["妹仔", "细妹仔"],
      "s,w": ["心舅", "新妇"],
      "d,h": ["郎婿", "细郎"],
      "s,s": ["孙仔"],
      "s,d": ["孙女"],
      "d,s": ["外孙仔"],
      "d,d": ["外孙女"],
    },
  },
  {
    id: "minnan",
    name: "闽语（闽南）",
    short: "闽语",
    area: "泉州·厦门·漳州·潮汕·台湾",
    data: {
      f: ["阿爸", "老爸"],
      m: ["阿母", "阿妈"],
      "f,f": ["阿公"],
      "f,m": ["阿嬷"],
      "m,f": ["外公", "阿公"],
      "m,m": ["外嬷", "阿嬷"],
      "f,f,f": ["阿祖", "公祖"],
      "f,f,m": ["阿祖", "嬷祖"],
      "f,ob": ["阿伯"],
      "f,ob,w": ["阿姆"],
      "f,lb": ["阿叔"],
      "f,lb,w": ["阿婶"],
      "f,xs": ["阿姑"],
      "f,xs,h": ["姑丈"],
      "m,xb": ["阿舅"],
      "m,xb,w": ["阿妗"],
      "m,xs": ["阿姨"],
      "m,xs,h": ["姨丈"],
      "h,f": ["大官", "公公"],
      "h,m": ["大家", "婆婆"],
      "w,f": ["丈人", "丈公"],
      "w,m": ["丈姆"],
      w: ["牵手", "某"],
      h: ["翁", "老公"],
      ob: ["阿兄", "阿哥"],
      lb: ["小弟"],
      os: ["阿姐"],
      ls: ["小妹"],
      "ob,w": ["阿嫂"],
      s: ["后生", "囝"],
      d: ["查某囝", "女儿"],
      "s,w": ["新妇"],
      "d,h": ["囝婿"],
      "s,s": ["孙仔"],
      "s,d": ["孙女"],
      "d,s": ["外孙仔"],
      "d,d": ["外孙女"],
    },
  },
  {
    id: "cantonese",
    name: "粤语（广府）",
    short: "粤语",
    area: "广州·佛山·港澳·珠三角",
    data: {
      f: ["阿爸", "老豆"],
      m: ["阿妈", "老母"],
      "f,f": ["阿爷"],
      "f,m": ["阿嫲"],
      "m,f": ["阿公", "外公"],
      "m,m": ["阿婆", "外婆"],
      "f,f,f": ["太公"],
      "f,f,m": ["太婆"],
      "m,f,f": ["外太公"],
      "m,f,m": ["外太婆"],
      "f,ob": ["伯爷", "伯伯"],
      "f,ob,w": ["伯娘"],
      "f,lb": ["阿叔"],
      "f,lb,w": ["阿婶"],
      "f,os": ["姑妈"],
      "f,ls": ["姑姐"],
      "f,xs,h": ["姑丈"],
      "m,ob": ["舅父", "大舅父"],
      "m,lb": ["舅父", "细舅父"],
      "m,xb,w": ["舅母"],
      "m,os": ["姨妈"],
      "m,ls": ["阿姨", "细姨"],
      "m,xs,h": ["姨丈"],
      "h,f": ["老爷"],
      "h,m": ["奶奶"],
      "w,f": ["外父", "岳父"],
      "w,m": ["外母", "岳母"],
      ob: ["大佬", "阿哥"],
      lb: ["细佬"],
      os: ["家姐"],
      ls: ["细妹", "阿妹"],
      "ob,w": ["阿嫂"],
      "lb,w": ["弟妇"],
      s: ["仔", "阿仔"],
      d: ["女", "阿女"],
      "s,w": ["新抱", "新妇"],
      "d,h": ["女婿"],
      "s,s": ["孙", "孙仔"],
      "s,d": ["孙女"],
      "d,s": ["外孙", "外孙仔"],
      "d,d": ["外孙女"],
    },
  },
];

let registered = false;

/**
 * Expands generic `xb` / `xs` keys into specific `ob`/`lb` and `os`/`ls` keys
 * when not explicitly overridden, because relationship.js matches specific
 * elder/younger chains (e.g. `m,ob,w`) before generic `m,xb,w`.
 */
function expandDialectRules(
  rules: Record<string, string[]>,
): Record<string, string[]> {
  const expanded: Record<string, string[]> = { ...rules };
  const expandKey = (key: string): string[] => {
    const parts = key.split(",");
    let variants: string[][] = [[]];
    for (const part of parts) {
      const choices =
        part === "xb"
          ? ["xb", "ob", "lb"]
          : part === "xs"
            ? ["xs", "os", "ls"]
            : [part];
      variants = variants.flatMap((prefix) =>
        choices.map((choice) => [...prefix, choice]),
      );
    }
    return variants.map((v) => v.join(","));
  };
  for (const [key, value] of Object.entries(rules)) {
    if (!key.includes("xb") && !key.includes("xs")) continue;
    for (const variant of expandKey(key)) {
      if (!(variant in expanded)) expanded[variant] = value;
    }
  }
  return expanded;
}

export function ensureDialectsRegistered() {
  if (registered) return;
  for (const region of dialectRegions) {
    if (region.id !== "mandarin") {
      relationship.setMode(region.id, expandDialectRules(region.data));
    }
  }
  registered = true;
}

export function readSavedDialect(): DialectId {
  try {
    const raw = localStorage.getItem(dialectStorageKey);
    if (dialectRegions.some((r) => r.id === raw)) return raw as DialectId;
  } catch {
    /* Ignore storage errors in restricted environments. */
  }
  return "mandarin";
}

export function saveDialect(dialect: DialectId) {
  try {
    localStorage.setItem(dialectStorageKey, dialect);
  } catch {
    /* Ignore storage errors. */
  }
}

export function calculateRegionalKinship(options: {
  steps: readonly string[];
  sex: 0 | 1;
  dialect: DialectId;
  reverse?: boolean;
}): { primary: string[]; mandarin: string[] } {
  ensureDialectsRegistered();
  if (!options.steps.length) return { primary: [], mandarin: [] };
  const text = options.steps.join("的");
  const mode = options.dialect === "mandarin" ? "default" : options.dialect;
  const primary = relationship({
    text,
    sex: options.sex,
    type: "default",
    reverse: Boolean(options.reverse),
    mode,
  });
  const mandarin =
    options.dialect === "mandarin"
      ? primary
      : relationship({
          text,
          sex: options.sex,
          type: "default",
          reverse: Boolean(options.reverse),
          mode: "default",
        });
  return { primary, mandarin };
}
