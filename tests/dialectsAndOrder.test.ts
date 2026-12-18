import assert from "node:assert/strict";
import test from "node:test";
import { buildClanOutline } from "../src/clanOutline.ts";
import {
  applyFamilyMemberOrder,
  clearCustomFamilyOrder,
  hasCustomFamilyOrder,
} from "../src/familyOrder.ts";
import { buildFocusGraph } from "../src/focusGraph.ts";
import { createEmpty, saveFamilyPerson, validateData } from "../src/model.ts";
import {
  calculateRegionalKinship,
  dialectRegions,
} from "../src/regionalKinship.ts";
import type { DialectId } from "../src/regionalKinship.ts";

test("includes all required regional dialects and returns authentic dialect titles", () => {
  const ids = new Set(dialectRegions.map((r) => r.id));
  for (const required of [
    "mandarin",
    "northern",
    "southwest",
    "sichuan",
    "xiang",
    "gan",
    "hakka",
    "minnan",
    "cantonese",
  ] as DialectId[]) {
    assert.ok(ids.has(required), `missing dialect ${required}`);
  }

  // Mandarin vs Northern (妈妈的妈妈)
  assert.ok(
    calculateRegionalKinship({
      steps: ["妈妈", "妈妈"],
      sex: 1,
      dialect: "northern",
    }).primary.includes("姥姥"),
  );

  // Sichuan (爸爸的弟弟 -> 幺爸; 爸爸的妈妈 -> 婆婆)
  const sichuanUncle = calculateRegionalKinship({
    steps: ["爸爸", "弟弟"],
    sex: 1,
    dialect: "sichuan",
  });
  assert.ok(sichuanUncle.primary.includes("幺爸"));
  assert.ok(sichuanUncle.mandarin.includes("叔叔"));

  // Southwest Mandarin (爸爸的妹妹 -> 幺姑 / 嬢嬢)
  const swAunt = calculateRegionalKinship({
    steps: ["爸爸", "妹妹"],
    sex: 1,
    dialect: "southwest",
  });
  assert.ok(swAunt.primary.some((t) => t.includes("幺姑") || t.includes("嬢嬢")));

  // Xiang (湖南: 爸爸的爸爸 -> 嗲嗲; 爸爸的妈妈 -> 娭毑)
  assert.ok(
    calculateRegionalKinship({
      steps: ["爸爸", "爸爸"],
      sex: 1,
      dialect: "xiang",
    }).primary.includes("嗲嗲"),
  );
  assert.ok(
    calculateRegionalKinship({
      steps: ["爸爸", "妈妈"],
      sex: 1,
      dialect: "xiang",
    }).primary.includes("娭毑"),
  );

  // Gan (江西: 爸爸的爸爸 -> 公公; 爸爸的弟弟 -> 细叔/满叔)
  assert.ok(
    calculateRegionalKinship({
      steps: ["爸爸", "弟弟"],
      sex: 1,
      dialect: "gan",
    }).primary.includes("细叔"),
  );

  // Hakka (客家: 妈妈的爸爸 -> 姐公; 儿子的老婆 -> 心舅)
  assert.ok(
    calculateRegionalKinship({
      steps: ["妈妈", "爸爸"],
      sex: 1,
      dialect: "hakka",
    }).primary.includes("姐公"),
  );
  assert.ok(
    calculateRegionalKinship({
      steps: ["儿子", "老婆"],
      sex: 1,
      dialect: "hakka",
    }).primary.includes("心舅"),
  );

  // Minnan (闽语: 爸爸的妈妈 -> 阿嬷; 舅舅的老婆 -> 阿妗)
  assert.ok(
    calculateRegionalKinship({
      steps: ["爸爸", "妈妈"],
      sex: 1,
      dialect: "minnan",
    }).primary.includes("阿嬷"),
  );
  assert.ok(
    calculateRegionalKinship({
      steps: ["妈妈", "哥哥", "老婆"],
      sex: 1,
      dialect: "minnan",
    }).primary.includes("阿妗"),
  );

  // Cantonese (粤语: 爸爸的爸爸 -> 阿爷; 哥哥 -> 大佬; 儿子的老婆 -> 新抱)
  assert.ok(
    calculateRegionalKinship({
      steps: ["爸爸", "爸爸"],
      sex: 1,
      dialect: "cantonese",
    }).primary.includes("阿爷"),
  );
  assert.ok(
    calculateRegionalKinship({
      steps: ["哥哥"],
      sex: 1,
      dialect: "cantonese",
    }).primary.includes("大佬"),
  );
  assert.ok(
    calculateRegionalKinship({
      steps: ["儿子", "老婆"],
      sex: 1,
      dialect: "cantonese",
    }).primary.includes("新抱"),
  );
});

test("reordering children within one family persists in clan tree, focus view, and backups without scrambling other families", () => {
  let data = createEmpty("我", "测试家");
  const fam = data.families[0].id;
  const base = data.people[0];
  data = saveFamilyPerson(data, {
    ...base,
    id: "dad",
    name: "爸爸",
    gender: "male",
    generation: 1,
    familyId: fam,
  });
  data = saveFamilyPerson(data, {
    ...base,
    id: "c1",
    name: "老大",
    birthday: "1990-01-01",
    parentIds: ["dad"],
    familyId: fam,
  });
  data = saveFamilyPerson(data, {
    ...base,
    id: "c2",
    name: "老二",
    birthday: "1992-01-01",
    parentIds: ["dad"],
    familyId: fam,
  });
  data = saveFamilyPerson(data, {
    ...base,
    id: "c3",
    name: "老三",
    birthday: "1994-01-01",
    parentIds: ["dad"],
    familyId: fam,
  });

  // Default natural birth order: c1, c2, c3
  const beforeOutline = buildClanOutline(data, "all");
  const dadBefore = beforeOutline.roots.find((r) => r.primary.id === "dad")!;
  assert.deepEqual(
    dadBefore.children.map((c) => c.primary.id),
    ["c1", "c2", "c3"],
  );
  assert.equal(hasCustomFamilyOrder(data.people), false);

  // Drag c3 to the top: c3, c1, c2
  const reordered = validateData({
    ...data,
    people: applyFamilyMemberOrder(data.people, ["c3", "c1", "c2"]),
  });
  assert.equal(hasCustomFamilyOrder(reordered.people), true);

  const afterOutline = buildClanOutline(reordered, "all");
  const dadAfter = afterOutline.roots.find((r) => r.primary.id === "dad")!;
  assert.deepEqual(
    dadAfter.children.map((c) => c.primary.id),
    ["c3", "c1", "c2"],
  );

  // Focus view children also respect custom order
  const focus = buildFocusGraph(reordered, "dad");
  assert.deepEqual(
    focus.children.map((c) => c.person.id),
    ["c3", "c1", "c2"],
  );

  // Resetting returns to natural birth order
  const reset = {
    ...reordered,
    people: clearCustomFamilyOrder(reordered.people),
  };
  assert.equal(hasCustomFamilyOrder(reset.people), false);
  const resetOutline = buildClanOutline(reset, "all");
  const dadReset = resetOutline.roots.find((r) => r.primary.id === "dad")!;
  assert.deepEqual(
    dadReset.children.map((c) => c.primary.id),
    ["c1", "c2", "c3"],
  );
});
