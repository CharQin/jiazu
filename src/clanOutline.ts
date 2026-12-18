import { sortPeopleWithCustomOrder } from "./familyOrder.ts";
import { householdPairs } from "./households.ts";
import { deriveBranches } from "./kinship.ts";
import { sortPeopleNaturally } from "./kinshipTitle.ts";
import { isFriend, visibleFamilyMembers } from "./model.ts";
import type { Branch, FamilyData, Person } from "./model.ts";

export interface ClanTreeNode {
  id: string;
  primary: Person;
  partner?: Person;
  isExplicitPartner: boolean;
  branch: Branch;
  generation: number;
  children: ClanTreeNode[];
  /** Children already displayed under their partner's lineage (cross-link reference). */
  linkedChildren: Person[];
  /** Total distinct people in this node + all descendants. */
  totalPeople: number;
}

export interface ClanOutline {
  roots: ClanTreeNode[];
  friends: Person[];
  totalRelatives: number;
}

const branchPriority: Record<Branch, number> = {
  father: 0,
  mother: 1,
  home: 2,
  other: 3,
};

function primaryBranchOf(
  people: readonly Person[],
  branches: ReadonlyMap<string, Set<Branch>>,
  selfId: string,
): Branch {
  if (people.some((p) => p.id === selfId)) return "home";
  const all = new Set<Branch>();
  for (const p of people) {
    for (const b of branches.get(p.id) ?? []) all.add(b);
  }
  if (all.has("father") && !all.has("mother")) return "father";
  if (all.has("mother") && !all.has("father")) return "mother";
  if (all.has("home")) return "home";
  if (all.has("father")) return "father";
  if (all.has("mother")) return "mother";
  return "other";
}

export function buildClanOutline(
  data: FamilyData,
  branchFilter: Branch | "all" = "all",
): ClanOutline {
  const visible = visibleFamilyMembers(data);
  const branches = deriveBranches(data);
  const allRelatives = visible.filter((p) => !isFriend(p));
  const relatives =
    branchFilter === "all"
      ? allRelatives
      : allRelatives.filter((p) => branches.get(p.id)?.has(branchFilter));
  const allowedIds = new Set(relatives.map((p) => p.id));
  const byId = new Map(relatives.map((p) => [p.id, p]));
  const pairs = householdPairs(relatives);

  // Build children adjacency strictly inside filtered relatives
  const childrenOf = new Map<string, string[]>();
  for (const p of relatives) {
    for (const pid of p.parentIds) {
      if (!allowedIds.has(pid)) continue;
      const list = childrenOf.get(pid);
      if (list) list.push(p.id);
      else childrenOf.set(pid, [p.id]);
    }
  }

  const hasVisibleParent = (p: Person) =>
    p.parentIds.some((id) => allowedIds.has(id));

  // Determine who should be the "bloodline primary" in a couple:
  // prefer the one who has parents in the visible set, or self, or older/male.
  function pickPrimary(a: Person, b: Person): [Person, Person] {
    if (a.id === data.selfId) return [a, b];
    if (b.id === data.selfId) return [b, a];
    const aHasP = hasVisibleParent(a);
    const bHasP = hasVisibleParent(b);
    if (aHasP !== bHasP) return aHasP ? [a, b] : [b, a];
    const aBranch = branches.get(a.id);
    const bBranch = branches.get(b.id);
    if (branchFilter !== "all") {
      const aMatch = aBranch?.has(branchFilter) ?? false;
      const bMatch = bBranch?.has(branchFilter) ?? false;
      if (aMatch !== bMatch) return aMatch ? [a, b] : [b, a];
    }
    const sorted = sortPeopleNaturally([a, b], data.selfId);
    return [sorted[0], sorted[1]];
  }

  // Track which person IDs have already been placed as a node (primary or partner)
  const placed = new Set<string>();

  function buildSubtree(person: Person): ClanTreeNode | null {
    if (placed.has(person.id)) return null;
    const partnerId = pairs.get(person.id);
    const candidatePartner =
      partnerId && !placed.has(partnerId) ? byId.get(partnerId) : undefined;

    // Only pull partner into this node if partner does NOT have their own
    // unplaced parents in this same filtered view — OR if person is the one
    // being expanded from their parent.
    let primary = person;
    let partner = candidatePartner;
    if (partner && !hasVisibleParent(person) && hasVisibleParent(partner)) {
      // Wait — partner has visible parents; partner's own lineage will place both!
      return null;
    }
    if (partner && !hasVisibleParent(person) && !hasVisibleParent(partner)) {
      [primary, partner] = pickPrimary(person, partner);
    }

    placed.add(primary.id);
    if (partner) placed.add(partner.id);

    const childIds = new Set<string>(childrenOf.get(primary.id) ?? []);
    if (partner) {
      for (const cid of childrenOf.get(partner.id) ?? []) childIds.add(cid);
    }

    const allChildPeople = sortPeopleWithCustomOrder(
      [...childIds]
        .map((id) => byId.get(id))
        .filter((p): p is Person => Boolean(p)),
      data.selfId,
    );

    const children: ClanTreeNode[] = [];
    const linkedChildren: Person[] = [];
    for (const child of allChildPeople) {
      if (placed.has(child.id)) {
        linkedChildren.push(child);
        continue;
      }
      // When descending from a parent, always keep `child` as primary and attach their partner inline.
      const cPartnerId = pairs.get(child.id);
      const cPartner =
        cPartnerId && !placed.has(cPartnerId) ? byId.get(cPartnerId) : undefined;
      const node = buildChildSubtree(child, cPartner);
      if (node) children.push(node);
    }

    const selfCount = partner ? 2 : 1;
    const totalPeople =
      selfCount + children.reduce((sum, c) => sum + c.totalPeople, 0);

    return {
      id: partner ? `${primary.id}+${partner.id}` : primary.id,
      primary,
      partner,
      isExplicitPartner: Boolean(
        partner &&
          (primary.partnerId === partner.id ||
            partner.partnerId === primary.id),
      ),
      branch: primaryBranchOf(
        partner ? [primary, partner] : [primary],
        branches,
        data.selfId,
      ),
      generation: primary.generation,
      children,
      linkedChildren,
      totalPeople,
    };
  }

  function buildChildSubtree(
    primary: Person,
    partner?: Person,
  ): ClanTreeNode | null {
    if (placed.has(primary.id)) return null;
    placed.add(primary.id);
    const attachedPartner =
      partner && !placed.has(partner.id) ? partner : undefined;
    if (attachedPartner) placed.add(attachedPartner.id);

    const childIds = new Set<string>(childrenOf.get(primary.id) ?? []);
    if (attachedPartner) {
      for (const cid of childrenOf.get(attachedPartner.id) ?? [])
        childIds.add(cid);
    }
    const allChildPeople = sortPeopleWithCustomOrder(
      [...childIds]
        .map((id) => byId.get(id))
        .filter((p): p is Person => Boolean(p)),
      data.selfId,
    );

    const children: ClanTreeNode[] = [];
    const linkedChildren: Person[] = [];
    for (const child of allChildPeople) {
      if (placed.has(child.id)) {
        linkedChildren.push(child);
        continue;
      }
      const cPartnerId = pairs.get(child.id);
      const cPartner =
        cPartnerId && !placed.has(cPartnerId) ? byId.get(cPartnerId) : undefined;
      const node = buildChildSubtree(child, cPartner);
      if (node) children.push(node);
    }

    const selfCount = attachedPartner ? 2 : 1;
    const totalPeople =
      selfCount + children.reduce((sum, c) => sum + c.totalPeople, 0);

    return {
      id: attachedPartner ? `${primary.id}+${attachedPartner.id}` : primary.id,
      primary,
      partner: attachedPartner,
      isExplicitPartner: Boolean(
        attachedPartner &&
          (primary.partnerId === attachedPartner.id ||
            attachedPartner.partnerId === primary.id),
      ),
      branch: primaryBranchOf(
        attachedPartner ? [primary, attachedPartner] : [primary],
        branches,
        data.selfId,
      ),
      generation: primary.generation,
      children,
      linkedChildren,
      totalPeople,
    };
  }

  // Top-level root candidates: people with no visible parents, sorted by elder generation first,
  // then branch priority (father -> mother -> home -> other), then natural birth/name order.
  const topCandidates = relatives
    .filter((p) => !hasVisibleParent(p))
    .sort((a, b) => {
      if (a.generation !== b.generation) return a.generation - b.generation;
      const ba = primaryBranchOf([a], branches, data.selfId);
      const bb = primaryBranchOf([b], branches, data.selfId);
      if (ba !== bb) return branchPriority[ba] - branchPriority[bb];
      return sortPeopleNaturally([a, b], data.selfId)[0].id === a.id ? -1 : 1;
    });

  const roots: ClanTreeNode[] = [];
  for (const candidate of topCandidates) {
    if (placed.has(candidate.id)) continue;
    const node = buildSubtree(candidate);
    if (node) roots.push(node);
  }

  // Fallback for any remaining unplaced relatives (e.g. two-parent couple where both had parents outside or complex in-law links)
  for (const person of sortPeopleNaturally(relatives, data.selfId)) {
    if (placed.has(person.id)) continue;
    const partnerId = pairs.get(person.id);
    const partner =
      partnerId && !placed.has(partnerId) ? byId.get(partnerId) : undefined;
    const node = buildChildSubtree(person, partner);
    if (node) roots.push(node);
  }

  // Sort roots cleanly: branch order -> manual order (if set) -> elder generation -> larger subtree first
  roots.sort((a, b) => {
    if (a.branch !== b.branch)
      return branchPriority[a.branch] - branchPriority[b.branch];
    const aHas =
      typeof a.primary.layoutOrder === "number" &&
      Number.isFinite(a.primary.layoutOrder);
    const bHas =
      typeof b.primary.layoutOrder === "number" &&
      Number.isFinite(b.primary.layoutOrder);
    if (aHas && bHas && a.primary.layoutOrder !== b.primary.layoutOrder) {
      return a.primary.layoutOrder! - b.primary.layoutOrder!;
    }
    if (a.generation !== b.generation) return a.generation - b.generation;
    return b.totalPeople - a.totalPeople;
  });

  const friends = visible.filter(
    (p) =>
      isFriend(p) &&
      (branchFilter === "all" || branches.get(p.id)?.has(branchFilter)),
  );

  return {
    roots,
    friends,
    totalRelatives: relatives.length,
  };
}
