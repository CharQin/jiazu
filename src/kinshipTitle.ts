import relationship from "relationship.js";
import { householdPairs } from "./households.ts";
import { parentRoles } from "./kinship.ts";
import { isFriend, personName } from "./model.ts";
import type { FamilyData, Person } from "./model.ts";

export interface KinshipStep {
  person: Person;
  edgeLabel: string;
  tokens: string[];
}

export interface KinshipResolution {
  path: Person[];
  steps: KinshipStep[];
  suggestedTitles: string[];
  primaryCallout: string;
  isInferred: boolean;
  summary: string;
}

function birthTuple(person: Person): [number, number, number] | null {
  if (person.birthday && /^\d{4}-\d{2}-\d{2}$/.test(person.birthday)) {
    return [
      Number(person.birthday.slice(0, 4)),
      Number(person.birthday.slice(5, 7)),
      Number(person.birthday.slice(8, 10)),
    ];
  }
  const parts = person.birthdayParts;
  if (parts?.year?.length === 4) {
    return [
      Number(parts.year),
      parts.month ? Number(parts.month) : 0,
      parts.day ? Number(parts.day) : 0,
    ];
  }
  return null;
}

/**
 * Returns -1 if `a` is definitively older than `b`,
 * +1 if `a` is definitively younger than `b`,
 * 0 if birth order cannot be determined.
 */
export function compareBirthOrder(a: Person, b: Person): -1 | 0 | 1 {
  const ta = birthTuple(a);
  const tb = birthTuple(b);
  if (!ta || !tb) return 0;
  if (ta[0] !== tb[0]) return ta[0] < tb[0] ? -1 : 1;
  if (ta[1] && tb[1] && ta[1] !== tb[1]) return ta[1] < tb[1] ? -1 : 1;
  if (ta[1] && tb[1] && ta[2] && tb[2] && ta[2] !== tb[2])
    return ta[2] < tb[2] ? -1 : 1;
  return 0;
}

export function sortPeopleNaturally(
  people: readonly Person[],
  selfId?: string,
): Person[] {
  return [...people].sort((a, b) => {
    const order = compareBirthOrder(a, b);
    if (order !== 0) return order;
    const hasA = birthTuple(a) ? 0 : 1;
    const hasB = birthTuple(b) ? 0 : 1;
    if (hasA !== hasB) return hasA - hasB;
    return (
      personName(a, selfId).localeCompare(personName(b, selfId), "zh-CN") ||
      a.id.localeCompare(b.id)
    );
  });
}

interface KinshipGraphIndex {
  byId: Map<string, Person>;
  relatives: Person[];
  relativeById: Map<string, Person>;
  pairs: Map<string, string>;
  childrenOf: Map<string, string[]>;
  siblingsOf: Map<string, string[]>;
  rolesCache: Map<string, { father: string; mother: string }>;
}

function buildKinshipIndex(people: readonly Person[]): KinshipGraphIndex {
  const byId = new Map(people.map((p) => [p.id, p]));
  const relatives = people.filter((p) => !isFriend(p));
  const relativeById = new Map(relatives.map((p) => [p.id, p]));
  // Includes both explicit partners and shared-children co-parents so kinship
  // paths never take a detour through children when partnerId was left blank.
  const pairs = householdPairs(relatives);

  const childrenOf = new Map<string, string[]>();
  for (const p of relatives) {
    for (const pid of p.parentIds) {
      if (!relativeById.has(pid)) continue;
      const list = childrenOf.get(pid);
      if (list) list.push(p.id);
      else childrenOf.set(pid, [p.id]);
    }
  }

  // Precompute sibling adjacency in O(N + E) via shared parents + explicit siblingIds
  const siblingSets = new Map<string, Set<string>>();
  const addSiblingEdge = (a: Person, b: Person) => {
    if (
      a.id === b.id ||
      a.excludedSiblingIds?.includes(b.id) ||
      b.excludedSiblingIds?.includes(a.id)
    )
      return;
    let sa = siblingSets.get(a.id);
    if (!sa) {
      sa = new Set();
      siblingSets.set(a.id, sa);
    }
    sa.add(b.id);
    let sb = siblingSets.get(b.id);
    if (!sb) {
      sb = new Set();
      siblingSets.set(b.id, sb);
    }
    sb.add(a.id);
  };

  for (const p of relatives) {
    for (const sid of p.siblingIds ?? []) {
      const other = relativeById.get(sid);
      if (other) addSiblingEdge(p, other);
    }
  }
  for (const kids of childrenOf.values()) {
    for (let i = 0; i < kids.length; i++) {
      const a = relativeById.get(kids[i])!;
      for (let j = i + 1; j < kids.length; j++) {
        const b = relativeById.get(kids[j])!;
        addSiblingEdge(a, b);
      }
    }
  }

  const siblingsOf = new Map<string, string[]>();
  for (const [id, set] of siblingSets) siblingsOf.set(id, [...set]);

  return {
    byId,
    relatives,
    relativeById,
    pairs,
    childrenOf,
    siblingsOf,
    rolesCache: new Map(),
  };
}

function getParentRoles(index: KinshipGraphIndex, person: Person) {
  let cached = index.rolesCache.get(person.id);
  if (!cached) {
    cached = parentRoles(person, index.relatives);
    index.rolesCache.set(person.id, cached);
  }
  return cached;
}

function describeStep(
  from: Person,
  to: Person,
  index: KinshipGraphIndex,
): { edgeLabel: string; tokens: string[] } {
  // 1. to is parent of from
  if (from.parentIds.includes(to.id)) {
    const roles = getParentRoles(index, from);
    if (roles.father === to.id || (!roles.mother && to.gender === "male")) {
      return { edgeLabel: "爸爸", tokens: ["爸爸"] };
    }
    if (roles.mother === to.id || (!roles.father && to.gender === "female")) {
      return { edgeLabel: "妈妈", tokens: ["妈妈"] };
    }
    return { edgeLabel: "父母", tokens: ["爸爸", "妈妈"] };
  }

  // 2. to is explicit or inferred co-parent partner of from
  if (
    from.partnerId === to.id ||
    to.partnerId === from.id ||
    index.pairs.get(from.id) === to.id
  ) {
    if (to.gender === "male") return { edgeLabel: "丈夫", tokens: ["老公"] };
    if (to.gender === "female") return { edgeLabel: "妻子", tokens: ["老婆"] };
    if (from.gender === "male") return { edgeLabel: "伴侣", tokens: ["老婆"] };
    if (from.gender === "female")
      return { edgeLabel: "伴侣", tokens: ["老公"] };
    return { edgeLabel: "伴侣", tokens: ["老公", "老婆"] };
  }

  // 3. to is child of from
  if (to.parentIds.includes(from.id)) {
    if (to.gender === "male") return { edgeLabel: "儿子", tokens: ["儿子"] };
    if (to.gender === "female") return { edgeLabel: "女儿", tokens: ["女儿"] };
    return { edgeLabel: "子女", tokens: ["儿子", "女儿"] };
  }

  // 4. to is sibling of from
  const birth = compareBirthOrder(to, from);
  if (to.gender === "male") {
    if (birth < 0) return { edgeLabel: "哥哥", tokens: ["哥哥"] };
    if (birth > 0) return { edgeLabel: "弟弟", tokens: ["弟弟"] };
    return { edgeLabel: "兄弟", tokens: ["哥哥", "弟弟"] };
  }
  if (to.gender === "female") {
    if (birth < 0) return { edgeLabel: "姐姐", tokens: ["姐姐"] };
    if (birth > 0) return { edgeLabel: "妹妹", tokens: ["妹妹"] };
    return { edgeLabel: "姐妹", tokens: ["姐姐", "妹妹"] };
  }
  if (birth < 0) return { edgeLabel: "兄姐", tokens: ["哥哥", "姐姐"] };
  if (birth > 0) return { edgeLabel: "弟妹", tokens: ["弟弟", "妹妹"] };
  return { edgeLabel: "同胞", tokens: ["哥哥", "弟弟", "姐姐", "妹妹"] };
}

function disambiguateByAge(
  titles: string[],
  compareTarget: Person,
  referencePerson: Person,
): string[] {
  if (titles.length < 2) return titles;
  const order = compareBirthOrder(compareTarget, referencePerson);
  if (order === 0) return titles;

  const isElder = (t: string) => /[哥兄姐嫂伯]/.test(t);
  const isYounger = (t: string) => /[弟妹叔婶]/.test(t);
  const hasElder = titles.some(isElder);
  const hasYounger = titles.some(isYounger);
  if (!hasElder || !hasYounger) return titles;

  const filtered = titles.filter((t) =>
    order < 0 ? isElder(t) && !isYounger(t) : isYounger(t) && !isElder(t),
  );
  return filtered.length ? filtered : titles;
}

// Memoize pure relationship.js lookups: in large clans many relatives share
// identical chains (e.g. multiple nieces/nephews/cousins).
const relationshipCache = new Map<string, string[]>();

function lookupRelationship(text: string, sex: number): string[] {
  const key = `${sex}:${text}`;
  const cached = relationshipCache.get(key);
  if (cached) return cached;
  let result: string[] = [];
  try {
    const raw = relationship({ text, sex, type: "default" });
    result = raw.map((item) => item.trim()).filter((c) => c && c !== "自己");
  } catch {
    result = [];
  }
  if (relationshipCache.size >= 4000) relationshipCache.clear();
  relationshipCache.set(key, result);
  return result;
}

function computeTitlesFromSteps(
  steps: readonly KinshipStep[],
  path: readonly Person[],
  self: Person,
  target: Person,
): string[] {
  if (!steps.length || steps.length > 6) return [];
  const sex = self.gender === "female" ? 0 : 1;
  let chains: string[][] = [[]];
  for (const step of steps) {
    const nextChains: string[][] = [];
    for (const chain of chains) {
      for (const token of step.tokens) {
        nextChains.push([...chain, token]);
        if (nextChains.length >= 16) break;
      }
      if (nextChains.length >= 16) break;
    }
    chains = nextChains;
  }

  const seen = new Set<string>();
  const titles: string[] = [];
  for (const chain of chains) {
    for (const clean of lookupRelationship(chain.join("的"), sex)) {
      if (!seen.has(clean)) {
        seen.add(clean);
        titles.push(clean);
      }
    }
  }

  if (titles.length < 2) return titles;

  // Pick the blood-relative person to compare birth order with (e.g. for 堂嫂/堂弟媳
  // or 堂伯母/堂婶, compare the blood cousin/uncle rather than their spouse).
  const lastStep = steps[steps.length - 1];
  const isPartnerStep =
    lastStep.edgeLabel === "妻子" ||
    lastStep.edgeLabel === "丈夫" ||
    lastStep.edgeLabel === "伴侣";
  const comparePerson =
    isPartnerStep && steps.length >= 2
      ? steps[steps.length - 2].person
      : target;

  // Compare against self (for same-generation cousins) OR against the earliest
  // direct ancestor on the path who shares target's generation (e.g. dad for 堂伯/堂叔).
  let reference: Person | undefined;
  if (target.generation === self.generation) {
    reference = self;
  } else {
    reference = path.find(
      (p) =>
        p.id !== target.id &&
        p.id !== comparePerson.id &&
        p.generation === target.generation,
    );
  }

  const refined = reference
    ? disambiguateByAge(titles, comparePerson, reference)
    : titles;
  return refined.slice(0, 3);
}

function buildPersonLabel(
  person: Person,
  selfId: string,
  resolvedCallout?: string,
) {
  const callout = person.relation.trim() || resolvedCallout?.trim() || "";
  const name = person.name.trim();
  if (callout && name && callout !== name) return `${callout}（${name}）`;
  return callout || personName(person, selfId);
}

/**
 * Computes kinship paths, titles, and human-readable summaries for EVERY member
 * using a single O(N + E) BFS from selfId.
 */
export function resolveAllKinships(
  data: Pick<FamilyData, "people" | "selfId">,
): Map<string, KinshipResolution> {
  const index = buildKinshipIndex(data.people);
  const results = new Map<string, KinshipResolution>();
  const self = index.relativeById.get(data.selfId);

  // Single-source BFS from selfId in O(N + E)
  const prev = new Map<string, string>();
  const bfsOrder: string[] = [];
  if (self) {
    prev.set(self.id, "");
    bfsOrder.push(self.id);
    for (let i = 0; i < bfsOrder.length; i++) {
      const id = bfsOrder[i];
      const person = index.relativeById.get(id)!;
      const neighbors = [
        index.pairs.get(id) ?? "",
        ...person.parentIds,
        ...(index.childrenOf.get(id) ?? []),
        ...(index.siblingsOf.get(id) ?? []),
      ];
      for (const next of neighbors) {
        if (next && index.relativeById.has(next) && !prev.has(next)) {
          prev.set(next, id);
          bfsOrder.push(next);
        }
      }
    }
  }

  // Process connected relatives in BFS distance order so predecessor callouts
  // are already resolved when building downstream human-readable summaries!
  for (const id of bfsOrder) {
    const target = index.relativeById.get(id)!;
    if (id === data.selfId) {
      results.set(id, {
        path: [target],
        steps: [],
        suggestedTitles: [],
        primaryCallout: "我",
        isInferred: false,
        summary: "关系起点",
      });
      continue;
    }

    const path: Person[] = [];
    for (let cur = id; cur; cur = prev.get(cur)!) {
      path.push(index.relativeById.get(cur)!);
    }
    path.reverse();

    const steps: KinshipStep[] = [];
    for (let i = 1; i < path.length; i++) {
      const info = describeStep(path[i - 1], path[i], index);
      steps.push({
        person: path[i],
        edgeLabel: info.edgeLabel,
        tokens: info.tokens,
      });
    }

    const suggestedTitles = self
      ? computeTitlesFromSteps(steps, path, self, target)
      : [];
    const manual = target.relation.trim();
    const inferred = suggestedTitles.slice(0, 2).join(" / ");
    const primaryCallout = manual || inferred;

    let summary = "";
    if (steps.length === 1) {
      summary = `我的${steps[0].edgeLabel}`;
    } else if (steps.length >= 2) {
      const prevPerson = path[path.length - 2];
      const prevCallout = results.get(prevPerson.id)?.primaryCallout;
      summary = `${buildPersonLabel(prevPerson, data.selfId, prevCallout)}的${steps[steps.length - 1].edgeLabel}`;
    }

    results.set(id, {
      path,
      steps,
      suggestedTitles,
      primaryCallout,
      isInferred: !manual && Boolean(inferred),
      summary,
    });
  }

  // Handle disconnected relatives & friends
  for (const target of data.people) {
    if (results.has(target.id)) continue;
    if (isFriend(target)) {
      const host = target.friendOfId ? index.byId.get(target.friendOfId) : undefined;
      const hostCallout = host ? results.get(host.id)?.primaryCallout : undefined;
      const hostLabel = host
        ? host.id === data.selfId
          ? "我的朋友"
          : `${buildPersonLabel(host, data.selfId, hostCallout)}的朋友`
        : "亲友圈朋友";
      results.set(target.id, {
        path: host ? [host, target] : [target],
        steps: [],
        suggestedTitles: [],
        primaryCallout: target.relation.trim() || "朋友",
        isInferred: !target.relation.trim(),
        summary: hostLabel,
      });
    } else {
      results.set(target.id, {
        path: [],
        steps: [],
        suggestedTitles: [],
        primaryCallout: target.relation.trim(),
        isInferred: false,
        summary: "",
      });
    }
  }

  return results;
}

export function resolveKinship(
  data: Pick<FamilyData, "people" | "selfId">,
  targetId: string,
): KinshipResolution {
  const all = resolveAllKinships(data);
  return (
    all.get(targetId) ?? {
      path: [],
      steps: [],
      suggestedTitles: [],
      primaryCallout: "",
      isInferred: false,
      summary: "",
    }
  );
}
