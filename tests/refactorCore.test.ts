import assert from "node:assert/strict";
import test from "node:test";
import { buildClanOutline } from "../src/clanOutline.ts";
import { familyDirectory } from "../src/directory.ts";
import { buildFocusGraph } from "../src/focusGraph.ts";
import { resolveAllKinships, resolveKinship } from "../src/kinshipTitle.ts";
import { createEmpty, saveFamilyPerson } from "../src/model.ts";
import type { FamilyData, Person } from "../src/model.ts";

function person(overrides: Partial<Person> & { id: string }): Person {
  return {
    name: "",
    relation: "",
    gender: "other",
    birthday: "",
    phone: "",
    address: "",
    occupation: "",
    note: "",
    avatar: "",
    familyId: "f1",
    parentIds: [],
    partnerId: "",
    generation: 2,
    tags: [],
    kind: "family",
    ...overrides,
  };
}

function buildLargeSample(): FamilyData {
  let data = createEmpty("张明", "老张家");
  const selfId = data.selfId;
  const famId = data.families[0].id;
  // Update self gender & birthday
  data = saveFamilyPerson(data, {
    ...data.people[0],
    gender: "male",
    birthday: "1995-05-10",
  });

  // Grandparents (father's side)
  data = saveFamilyPerson(
    data,
    person({
      id: "gf",
      name: "张大年",
      gender: "male",
      birthday: "1940-01-01",
      familyId: famId,
      generation: 0,
    }),
  );
  data = saveFamilyPerson(
    data,
    person({
      id: "gm",
      name: "王秀英",
      gender: "female",
      birthday: "1942-03-01",
      partnerId: "gf",
      familyId: famId,
      generation: 0,
    }),
  );

  // Father & older uncle & aunt
  data = saveFamilyPerson(
    data,
    person({
      id: "dad",
      name: "张建国",
      gender: "male",
      birthday: "1968-06-15",
      parentIds: ["gf", "gm"],
      parentRoles: { father: "gf", mother: "gm" },
      familyId: famId,
    }),
    undefined,
    [selfId],
  );
  data = saveFamilyPerson(
    data,
    person({
      id: "uncle",
      name: "张建军",
      gender: "male",
      birthday: "1964-02-20",
      parentIds: ["gf", "gm"],
      parentRoles: { father: "gf", mother: "gm" },
      familyId: famId,
    }),
  );
  data = saveFamilyPerson(
    data,
    person({
      id: "uncleWife",
      name: "李翠兰",
      gender: "female",
      partnerId: "uncle",
      familyId: famId,
    }),
  );
  // Cousin (older son of uncle)
  data = saveFamilyPerson(
    data,
    person({
      id: "cousin",
      name: "张伟",
      gender: "male",
      birthday: "1990-08-08",
      parentIds: ["uncle", "uncleWife"],
      parentRoles: { father: "uncle", mother: "uncleWife" },
      familyId: famId,
    }),
  );
  // Cousin's wife & kid
  data = saveFamilyPerson(
    data,
    person({
      id: "cousinWife",
      name: "陈敏",
      gender: "female",
      partnerId: "cousin",
      familyId: famId,
    }),
  );
  data = saveFamilyPerson(
    data,
    person({
      id: "nephew",
      name: "张小宝",
      gender: "male",
      birthday: "2018-09-01",
      parentIds: ["cousin", "cousinWife"],
      parentRoles: { father: "cousin", mother: "cousinWife" },
      familyId: famId,
    }),
  );

  // Mother & maternal grandparents & maternal uncle
  data = saveFamilyPerson(
    data,
    person({
      id: "mgf",
      name: "刘长河",
      gender: "male",
      birthday: "1941-04-04",
      familyId: famId,
      generation: 0,
    }),
  );
  data = saveFamilyPerson(
    data,
    person({
      id: "mgm",
      name: "周桂芬",
      gender: "female",
      partnerId: "mgf",
      familyId: famId,
      generation: 0,
    }),
  );
  data = saveFamilyPerson(
    data,
    person({
      id: "mom",
      name: "刘淑珍",
      gender: "female",
      birthday: "1970-11-11",
      partnerId: "dad",
      parentIds: ["mgf", "mgm"],
      parentRoles: { father: "mgf", mother: "mgm" },
      familyId: famId,
    }),
    undefined,
    [selfId],
  );
  data = saveFamilyPerson(
    data,
    person({
      id: "mUncle",
      name: "刘强",
      relation: "大舅",
      gender: "male",
      birthday: "1967-05-05",
      parentIds: ["mgf", "mgm"],
      parentRoles: { father: "mgf", mother: "mgm" },
      familyId: famId,
    }),
  );

  return data;
}

test("resolves accurate Mandarin kinship titles automatically from graph edges and birth order", () => {
  const data = buildLargeSample();

  const dad = resolveKinship(data, "dad");
  assert.equal(dad.primaryCallout, "爸爸");
  assert.equal(dad.isInferred, true);
  assert.equal(dad.summary, "我的爸爸");

  const uncle = resolveKinship(data, "uncle");
  assert.ok(uncle.suggestedTitles.includes("伯父"));
  assert.equal(uncle.summary, "爸爸（张建国）的哥哥");

  const cousin = resolveKinship(data, "cousin");
  assert.deepEqual(cousin.suggestedTitles, ["堂哥"]);
  assert.equal(cousin.primaryCallout, "堂哥");
  assert.equal(cousin.summary, "伯父（张建军）的儿子");

  const cousinWife = resolveKinship(data, "cousinWife");
  assert.equal(cousinWife.primaryCallout, "堂嫂");
  assert.equal(cousinWife.summary, "堂哥（张伟）的妻子");

  // Custom manual relation takes precedence over inferred title
  const mUncle = resolveKinship(data, "mUncle");
  assert.equal(mUncle.primaryCallout, "大舅");
  assert.equal(mUncle.isInferred, false);
  assert.ok(mUncle.suggestedTitles.includes("大舅"));
});

test("directory search matches auto-inferred kinship titles and parent names", () => {
  const data = buildLargeSample();
  const dir = familyDirectory(data);

  // Searching "伯父" finds uncle even though uncle.relation is blank!
  const byInferred = dir.findPeople("伯父", "all");
  assert.ok(byInferred.some((p) => p.id === "uncle"));

  // Searching "张建军" finds both uncle and his son/wife via parent/partner indexing
  const byFamily = dir.findPeople("张建军", "all");
  assert.ok(byFamily.some((p) => p.id === "uncle"));
  assert.ok(byFamily.some((p) => p.id === "cousin"));
  assert.ok(byFamily.some((p) => p.id === "uncleWife"));

  // Generation filter works cleanly
  const elders = dir.findPeople("", "all", 0);
  assert.deepEqual(
    elders.map((p) => p.id).sort(),
    ["gf", "gm", "mgf", "mgm"],
  );
});

test("focusGraph builds clean ego-centric parents, partner, siblings, and children with descendant counts", () => {
  const data = buildLargeSample();

  const onUncle = buildFocusGraph(data, "uncle");
  assert.equal(onUncle.focus.id, "uncle");
  assert.equal(onUncle.partner?.id, "uncleWife");
  assert.deepEqual(
    onUncle.parents.map((p) => p.person.id),
    ["gf", "gm"],
  );
  assert.deepEqual(
    onUncle.siblings.map((s) => s.id),
    ["dad"],
  );
  assert.equal(onUncle.children.length, 1);
  assert.equal(onUncle.children[0].person.id, "cousin");
  assert.equal(onUncle.children[0].partner?.id, "cousinWife");
  assert.equal(onUncle.children[0].childrenCount, 1);
  assert.equal(onUncle.children[0].descendantCount, 1);

  const onDad = buildFocusGraph(data, "dad");
  assert.equal(onDad.partner?.id, "mom");
  assert.deepEqual(
    onDad.partnerParents.map((p) => p.id).sort(),
    ["mgf", "mgm"],
  );
});

test("clanOutline organizes every relative into non-duplicated collapsible trees with cross-references", () => {
  const data = buildLargeSample();

  const full = buildClanOutline(data, "all");
  assert.equal(full.totalRelatives, data.people.length);

  // Count distinct placed people across all tree nodes — every relative placed exactly once!
  const placed: string[] = [];
  function walk(nodes: typeof full.roots) {
    for (const node of nodes) {
      placed.push(node.primary.id);
      if (node.partner) placed.push(node.partner.id);
      walk(node.children);
    }
  }
  walk(full.roots);
  assert.equal(new Set(placed).size, data.people.length);
  assert.equal(placed.length, data.people.length);

  // Maternal grandparents should have mom as a cross-reference since mom was placed beside dad
  const maternalRoot = full.roots.find(
    (r) => r.primary.id === "mgf" || r.partner?.id === "mgf",
  );
  assert.ok(maternalRoot);
  assert.ok(maternalRoot.linkedChildren.some((c) => c.id === "mom"));

  // Filtering to mother's side places mom directly under maternal grandparents
  const motherOnly = buildClanOutline(data, "mother");
  const mRootFiltered = motherOnly.roots.find(
    (r) => r.primary.id === "mgf" || r.partner?.id === "mgf",
  );
  assert.ok(mRootFiltered);
  assert.ok(mRootFiltered.children.some((c) => c.primary.id === "mom"));
});

test("co-parents sharing children resolve directly as spouse without detouring through children", () => {
  const data = buildLargeSample();
  // Remove explicit partner link between uncle and uncleWife while keeping their shared child `cousin`
  const unlinked: FamilyData = {
    ...data,
    people: data.people.map((p) =>
      p.id === "uncle" || p.id === "uncleWife" ? { ...p, partnerId: "" } : p,
    ),
  };
  const all = resolveAllKinships(unlinked);
  const aunt = all.get("uncleWife")!;
  assert.equal(aunt.primaryCallout, "伯母");
  assert.equal(aunt.summary, "伯父（张建军）的妻子");
  // Path must go through uncle directly, NOT via cousin
  assert.equal(
    aunt.path.some((p) => p.id === "cousin"),
    false,
  );
});

test("single-source resolveAllKinships handles 150-member clan quickly and accurately", () => {
  const data = buildLargeSample();
  const famId = data.families[0].id;
  for (let i = 0; i < 140; i++) {
    data.people.push(
      person({
        id: `rel-${i}`,
        name: `亲戚${i}`,
        gender: i % 2 === 0 ? "male" : "female",
        parentIds: [i === 0 ? "uncle" : `rel-${Math.floor((i - 1) / 3)}`],
        familyId: famId,
        generation: 2 + Math.floor(Math.log2(i + 2)),
      }),
    );
  }
  const start = performance.now();
  const all = resolveAllKinships(data);
  const elapsed = performance.now() - start;
  assert.equal(all.size, data.people.length);
  assert.equal(all.get("cousin")?.primaryCallout, "堂哥");
  assert.ok(elapsed < 1000, `expected fast batch resolution, took ${elapsed.toFixed(1)}ms`);
});
