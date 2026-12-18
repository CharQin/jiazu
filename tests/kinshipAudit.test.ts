import { strict as assert } from "node:assert";
import { test } from "node:test";
import { prepareBackup } from "../src/backup.ts";
import { inferPlacement } from "../src/kinship.ts";
import {
  completeFamilyRelations,
  createEmpty,
  saveFamilyPerson,
  validateData,
} from "../src/model.ts";
import type { FamilyData, Person } from "../src/model.ts";
import { createDemo } from "./fixtures.ts";

// All inputs are constructed in memory, including the JSON restore path.
function family(rows: Record<string, Partial<Person>>) {
  const data = createEmpty();
  data.selfId = "me";
  data.people = Object.entries(rows).map(([id, fields]) => ({
    ...data.people[0],
    id,
    name: id,
    ...fields,
  }));
  return data;
}
const member = (data: FamilyData, id: string) =>
  data.people.find((p) => p.id === id)!;
const restore = (data: FamilyData) =>
  prepareBackup(JSON.parse(JSON.stringify(data)));
const parents = () =>
  completeFamilyRelations(
    family({
      me: { parentIds: ["a"] },
      a: { partnerId: "b", gender: "male" },
      b: { partnerId: "a", gender: "female" },
      peer: { parentIds: ["a"] },
      extra: {},
    }),
  );

test("preview then save: retracting a source is not a manual veto on all its consequences", () => {
  const d = parents(),
    original = structuredClone(d);
  const draft = {
    ...member(d, "me"),
    parentIds: ["b"],
    parentRoles: { mother: "b" },
    excludedParentIds: ["a"],
  };
  const preview = inferPlacement(d, draft, [], true).person!;
  assert.deepEqual(preview.parentIds, []);
  const removed = restore(saveFamilyPerson(d, preview, undefined, []));
  assert.deepEqual(member(removed, "me").excludedParentIds, ["a"]);
  assert.deepEqual(member(removed, "me").excludedSiblingIds ?? [], []);
  const saved = saveFamilyPerson(removed, {
    ...member(removed, "me"),
    parentIds: ["a"],
  });
  assert.deepEqual(member(saved, "me").inferredParentIds, ["b"]);
  assert.deepEqual(member(saved, "me").inferredSiblingIds, ["peer"]);
  assert.deepEqual(d, original);
});

test("an intentional inferred-edge disconnect survives preview/save, reload and an unrelated edit until reselected", () => {
  const d = parents();
  const preview = inferPlacement(
    d,
    {
      ...member(d, "me"),
      parentIds: ["a"],
      siblingIds: [],
      parentRoles: { father: "a" },
    },
    [],
    true,
  ).person!;
  const removed = restore(saveFamilyPerson(d, preview, undefined, []));
  const edited = saveFamilyPerson(removed, {
    ...member(removed, "peer"),
    note: "test",
  });
  assert.deepEqual(member(edited, "me").parentIds, ["a"]);
  assert.deepEqual(member(edited, "me").siblingIds ?? [], []);
  const saved = saveFamilyPerson(edited, {
    ...member(edited, "me"),
    parentIds: ["a", "b"],
    siblingIds: ["peer"],
  });
  assert.ok(!member(saved, "peer").excludedSiblingIds?.includes("me"));
  assert.deepEqual(member(restore(saved), "me").parentIds, ["a", "b"]);
});

test("unselecting a child retracts the inferred co-parent without promoting it to a recorded parent", () => {
  const d = parents();
  const saved = restore(
    saveFamilyPerson(d, member(d, "a"), undefined, ["peer"]),
  );
  assert.deepEqual(member(saved, "me").parentIds, []);
  assert.deepEqual(member(saved, "me").excludedParentIds, ["a"]);
  assert.deepEqual(member(saved, "peer").inferredParentIds, ["b"]);
});

test("child picker cannot evict a displayed parent, even an inferred one", () => {
  const d = parents(),
    snapshot = structuredClone(d);
  assert.throws(
    () => inferPlacement(d, member(d, "extra"), ["me"]),
    /两位父母/,
  );
  assert.throws(
    () => saveFamilyPerson(d, member(d, "extra"), undefined, ["me"]),
    /两位父母/,
  );
  assert.deepEqual(d, snapshot);
});

test("editing a parent does not overwrite the child's explicit role with the parent's gender", () => {
  const d = family({
    me: { parentIds: ["p"], parentRoles: { mother: "p" } },
    p: { gender: "male", generation: 1 },
  });
  const saved = saveFamilyPerson(
    d,
    { ...member(d, "p"), note: "only a note" },
    undefined,
    ["me"],
  );
  assert.deepEqual(member(saved, "me").parentRoles, { mother: "p" });
});

test("editing the receiving end of a legacy sibling edge preserves its explicit source until disconnected", () => {
  const d = restore(
    family({ me: {}, source: { siblingIds: ["me"], parentIds: ["p"] }, p: {} }),
  );
  const saved = saveFamilyPerson(
    d,
    { ...member(d, "me"), note: "unrelated" },
    undefined,
    [],
  );
  assert.deepEqual(member(saved, "source").siblingIds, ["me"]);
  assert.deepEqual(member(saved, "me").inferredParentIds, ["p"]);
  const removed = saveFamilyPerson(saved, {
    ...member(saved, "me"),
    siblingIds: [],
  });
  assert.deepEqual(member(removed, "source").siblingIds ?? [], []);
  assert.deepEqual(member(restore(removed), "me").parentIds, []);
});

test("distinct recorded fathers on legacy siblings do not become father and mother on both children", () => {
  const d = family({
    me: { siblingIds: ["peer"], parentIds: ["a"] },
    peer: { parentIds: ["b"] },
    a: { gender: "male" },
    b: { gender: "male" },
  });
  const saved = restore(d);
  assert.deepEqual(member(saved, "me").parentIds, ["a"]);
  assert.deepEqual(member(saved, "peer").parentIds, ["b"]);
  assert.ok(member(saved, "peer").siblingIds?.includes("me"));
});

test("a sibling chain through a third person is not proof that partners share parents", () => {
  const d = family({
    me: { siblingIds: ["middle"], parentIds: ["p"], partnerId: "spouse" },
    middle: { siblingIds: ["spouse"] },
    spouse: { partnerId: "me" },
    p: {},
  });
  assert.deepEqual(member(restore(d), "spouse").parentIds, []);
});

test("a legacy one-way partner is visible and removable from the receiving end on restore", () => {
  const d = restore(
    family({
      me: {},
      spouse: { partnerId: "me" },
      child: { parentIds: ["me"] },
    }),
  );
  assert.equal(member(d, "me").partnerId, "spouse");
  assert.deepEqual(member(d, "child").inferredParentIds, ["spouse"]);
  const removed = saveFamilyPerson(d, { ...member(d, "me"), partnerId: "" });
  assert.equal(member(removed, "spouse").partnerId, "");
  assert.deepEqual(member(removed, "child").parentIds, ["me"]);
});

for (const [label, rows, message] of [
  [
    "two people claim the same partner",
    { me: {}, a: { partnerId: "me" }, b: { partnerId: "me" } },
    /伴侣/,
  ],
  [
    "partner chain",
    { me: { partnerId: "a" }, a: { partnerId: "b" }, b: {} },
    /伴侣/,
  ],
  [
    "incoming partner is an explicit sibling",
    { me: { partnerId: "a" }, a: { siblingIds: ["me"] } },
    /兄弟姐妹|伴侣/,
  ],
  [
    "both recorded and excluded parent",
    { me: { parentIds: ["a"], excludedParentIds: ["a"] }, a: {} },
    /父母|亲属/,
  ],
  [
    "other end excludes a recorded sibling",
    { me: { siblingIds: ["a"] }, a: { excludedSiblingIds: ["me"] } },
    /兄弟姐妹|亲属/,
  ],
] as const) {
  test(`reject ambiguous backup: ${label}`, () => {
    const d = family(structuredClone(rows) as Record<string, Partial<Person>>),
      before = structuredClone(d);
    assert.throws(() => validateData(d), message);
    assert.deepEqual(d, before);
  });
}

for (const [field, value] of [
  ["demo", "false"],
  ["revision", 3],
  ["revision", "2"],
] as const) {
  test(`do not run a destructive legacy migration with ${field}=${JSON.stringify(value)}`, () => {
    const d = { ...createDemo(), [field]: value };
    assert.throws(() => prepareBackup(d), /备份/);
  });
}

test("backup enum and object fields cannot pass by coercion and break the next edit", () => {
  for (const fields of [
    { maritalStatus: ["single"] },
    { parentRoles: [] },
    { birthdayParts: false },
    { kind: 0 },
  ]) {
    const d = createEmpty();
    Object.assign(d.people[0], fields);
    assert.throws(() => validateData(d), /婚姻|父亲|出生日期|成员类型/);
  }
  const d = createEmpty();
  Object.assign(d.families[0], { branch: ["home"] });
  assert.throws(() => validateData(d), /家庭/);
});

test("legacy migration preserves edits outside the original demo fingerprint and partial birthdays", () => {
  const d = createDemo(),
    p = member(d, "dad");
  p.deceased = true;
  assert.equal(member(restore(d), "dad")?.deceased, true);
  p.birthday = "";
  p.birthdayParts = { year: "", month: "6", day: "" };
  assert.deepEqual(member(restore(d), "dad").birthdayParts, p.birthdayParts);
});

test("valid synthetic IDs are data, not inherited sample records during migration", () => {
  const d = createDemo();
  d.people.push({
    ...member(d, "me"),
    id: "constructor",
    name: "custom",
    partnerId: "",
    parentIds: [],
  });
  d.memories.push({
    id: "__proto__",
    personId: "constructor",
    date: "",
    kind: "",
    title: "custom memory",
    note: "",
  });
  const result = restore(d);
  assert.equal(member(result, "constructor").name, "custom");
  assert.equal(result.memories[0].title, "custom memory");
});

test("restore aligns stale generations even when no automatic edge needs adding", () => {
  const d = family({
      me: { generation: 9, parentIds: ["parent"] },
      parent: { generation: 9 },
      child: { parentIds: ["me"], generation: 9 },
      unrelated: { generation: -3 },
    }),
    before = structuredClone(d);
  const saved = restore(d);
  assert.deepEqual(
    saved.people.map((p) => p.generation),
    [2, 1, 3, -3],
  );
  assert.deepEqual(restore(saved), saved);
  assert.deepEqual(d, before);
});

test("deep malformed ancestry fails with a model diagnostic, not a call-stack error", () => {
  const d = createEmpty(),
    base = d.people[0];
  d.people = Array.from({ length: 4500 }, (_, i) => ({
    ...base,
    id: String(i),
    parentIds: [String((i + 1) % 4500)],
  }));
  d.selfId = "0";
  assert.throws(() => validateData(d), /循环/);
  d.people.at(-1)!.parentIds = [];
  assert.throws(() => validateData(d), /100 代/);
});

test("a note edit on either end of a one-way sibling record never promotes the inferred reverse link", () => {
  const d = restore(family({ me: { siblingIds: ["peer"] }, peer: {} }));
  const saved = saveFamilyPerson(
    d,
    { ...member(d, "me"), note: "updated" },
    undefined,
    [],
  );
  assert.deepEqual(member(saved, "peer").inferredSiblingIds, ["me"]);
});

test("a manual sibling veto also prevents sharing parents through a third sibling", () => {
  const d = restore(
    family({
      me: { parentIds: ["p"], siblingIds: ["middle"] },
      middle: { siblingIds: ["peer"] },
      peer: {},
      p: {},
    }),
  );
  assert.deepEqual(member(d, "peer").inferredParentIds, ["p"]);
  const removed = saveFamilyPerson(d, {
    ...member(d, "me"),
    siblingIds: ["middle"],
  });
  assert.deepEqual(member(restore(removed), "peer").parentIds, []);
});

test("unknown roles in a two-parent household are not invented or swapped on the next restore", () => {
  const d = family({
    me: { parentIds: ["m"], siblingIds: ["peer"] },
    peer: { parentIds: ["m", "co"] },
    m: { gender: "female", partnerId: "partner" },
    co: { gender: "female" },
    partner: { gender: "male" },
  });
  const first = restore(d),
    child = member(first, "me");
  assert.deepEqual(child.parentIds, ["m", "co"]);
  assert.equal(child.parentRoles?.mother, "m");
  assert.ok(!child.parentRoles?.father);
  assert.deepEqual(restore(first), first);
});

// Models an older export: the sibling proves both parent edges, but only
// the child's own saved record names B as mother. Neither gender is known.
function legacyRoleBackup() {
  return family({
    me: {
      parentIds: ["A", "B"],
      inferredParentIds: ["A", "B"],
      parentRoles: { father: "A", mother: "B" },
      siblingIds: ["source"],
    },
    source: {
      parentIds: ["A", "B"],
      parentRoles: { father: "A" },
      siblingIds: ["me"],
    },
    A: { generation: 1 },
    B: { generation: 1 },
  });
}

test("legacy inferred roles survive restore, repeated restore, preview and unrelated saves", () => {
  const d = legacyRoleBackup(),
    snapshot = structuredClone(d);
  const restored = restore(d);
  function check(child: Person) {
    assert.deepEqual(child.parentIds, ["A", "B"]);
    assert.deepEqual(child.inferredParentIds, ["A", "B"]);
    assert.deepEqual(child.parentRoles, { father: "A", mother: "B" });
  }
  check(member(restored, "me"));
  assert.deepEqual(restore(restored), restored);
  const note = { ...member(restored, "me"), note: "nothing about kinship" };
  const preview = inferPlacement(restored, note, [], true).person!;
  check(preview);
  const saved = saveFamilyPerson(restored, preview, undefined, []);
  check(member(saved, "me"));
  const sourceEdit = saveFamilyPerson(saved, {
    ...member(saved, "source"),
    note: "also unrelated",
  });
  check(member(restore(sourceEdit), "me"));
  assert.deepEqual(d, snapshot);
});

test("legacy inferred roles are local labels, not evidence for a sibling or a missing edge", () => {
  const d = legacyRoleBackup();
  member(d, "source").siblingIds!.push("new-sibling");
  d.people.push({ ...member(d, "A"), id: "new-sibling", generation: 2 });
  const restored = restore(d);
  assert.equal(member(restored, "me").parentRoles?.mother, "B");
  for (const id of ["source", "new-sibling"]) {
    assert.deepEqual(member(restored, id).parentIds, ["A", "B"]);
    assert.ok(!member(restored, id).parentRoles?.mother);
  }
  const cleared = saveFamilyPerson(restored, {
    ...member(restored, "me"),
    parentRoles: { father: "A", mother: "" },
  });
  assert.ok(!member(restore(cleared), "me").parentRoles?.mother);
  const disconnected = saveFamilyPerson(restored, {
    ...member(restored, "me"),
    parentIds: ["A"],
    parentRoles: { father: "A" },
  });
  const child = member(restore(disconnected), "me");
  assert.deepEqual(child.inferredParentIds, ["A"]);
  assert.deepEqual(child.excludedParentIds, ["B"]);
  assert.ok(!child.parentRoles?.mother);
});

test("legacy inferred roles do not follow a replacement parent or overwrite newer role evidence", () => {
  const d = legacyRoleBackup();
  d.people.push({ ...member(d, "B"), id: "replacement" });
  member(d, "source").parentIds = ["A", "replacement"];
  const replaced = member(restore(d), "me");
  assert.deepEqual(replaced.inferredParentIds, ["A", "replacement"]);
  assert.ok(!replaced.parentRoles?.mother);
  member(d, "source").parentIds = ["A", "B"];
  for (const roles of [
    { father: "B", mother: "A" },
    { father: "B" },
    { mother: "A" },
  ]) {
    member(d, "source").parentRoles = roles;
    const child = member(restore(d), "me");
    assert.deepEqual(child.inferredParentIds, ["A", "B"]);
    assert.equal(child.parentRoles?.father || "", roles.father || "");
    assert.equal(child.parentRoles?.mother || "", roles.mother || "");
  }
});

test("legacy inferred roles match by ID, not parent order, even when neither role can be recomputed", () => {
  const d = legacyRoleBackup();
  const source = member(d, "source");
  source.parentIds.reverse();
  delete source.parentRoles;
  const restored = restore(d),
    child = member(restored, "me");
  assert.deepEqual(child.inferredParentIds, ["B", "A"]);
  assert.deepEqual(child.parentRoles, { father: "A", mother: "B" });
  assert.deepEqual(restore(restored), restored);
  delete member(d, "me").parentRoles;
  const unlabelled = member(restore(d), "me");
  assert.deepEqual(unlabelled.inferredParentIds, ["B", "A"]);
  assert.ok(!unlabelled.parentRoles?.father && !unlabelled.parentRoles?.mother);
});
