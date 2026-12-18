import { sortPeopleWithCustomOrder } from "./familyOrder.ts";
import { siblingIdsFor } from "./familyRelations.ts";
import { householdPairs } from "./households.ts";
import { parentRoles } from "./kinship.ts";
import { isFriend, visibleFamilyMembers } from "./model.ts";
import type { FamilyData, Person } from "./model.ts";

export interface FocusChildUnit {
  person: Person;
  partner?: Person;
  isExplicitPartner: boolean;
  childrenCount: number;
  descendantCount: number;
}

export interface FocusGraph {
  focus: Person;
  partner?: Person;
  isExplicitPartner: boolean;
  parents: { person: Person; role: "father" | "mother" | "parent" }[];
  partnerParents: Person[];
  siblings: Person[];
  children: FocusChildUnit[];
  friends: Person[];
}

function countDescendants(
  rootId: string,
  childrenOf: ReadonlyMap<string, string[]>,
): number {
  const visited = new Set<string>([rootId]);
  const queue = [...(childrenOf.get(rootId) ?? [])];
  let count = 0;
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (visited.has(id)) continue;
    visited.add(id);
    count++;
    for (const next of childrenOf.get(id) ?? []) queue.push(next);
  }
  return count;
}

export function buildFocusGraph(data: FamilyData, focusId: string): FocusGraph {
  const visible = visibleFamilyMembers(data);
  const relatives = visible.filter((p) => !isFriend(p));
  const byId = new Map(visible.map((p) => [p.id, p]));
  const focus =
    byId.get(focusId) ??
    byId.get(data.selfId) ??
    relatives[0] ??
    data.people[0];

  if (isFriend(focus)) {
    const host = focus.friendOfId ? byId.get(focus.friendOfId) : undefined;
    return {
      focus,
      isExplicitPartner: false,
      parents: [],
      partnerParents: [],
      siblings: host ? [host] : [],
      children: [],
      friends: [],
    };
  }

  const pairs = householdPairs(relatives);
  const partnerId = pairs.get(focus.id);
  const partner = partnerId ? byId.get(partnerId) : undefined;
  const isExplicitPartner = Boolean(
    partner &&
      (focus.partnerId === partner.id || partner.partnerId === focus.id),
  );

  // Parents of focus (father left, mother right, unassigned after)
  const roles = parentRoles(focus, relatives);
  const parentOrder = [
    ...(roles.father
      ? [{ id: roles.father, role: "father" as const }]
      : []),
    ...(roles.mother
      ? [{ id: roles.mother, role: "mother" as const }]
      : []),
    ...focus.parentIds
      .filter((id) => id !== roles.father && id !== roles.mother)
      .map((id) => ({ id, role: "parent" as const })),
  ];
  const parents = parentOrder
    .map(({ id, role }) => {
      const person = byId.get(id);
      return person ? { person, role } : null;
    })
    .filter(
      (item): item is { person: Person; role: "father" | "mother" | "parent" } =>
        item !== null,
    );

  // Partner's parents (for 1-tap navigation to in-laws without cluttering screen)
  const partnerParents = partner
    ? partner.parentIds
        .map((id) => byId.get(id))
        .filter((p): p is Person => Boolean(p))
    : [];

  // Siblings of focus
  const siblingIds = siblingIdsFor(focus, relatives);
  const siblings = sortPeopleWithCustomOrder(
    siblingIds
      .map((id) => byId.get(id))
      .filter((p): p is Person => Boolean(p)),
    data.selfId,
  );

  // Children map across all relatives for descendant counters
  const childrenOf = new Map<string, string[]>();
  for (const p of relatives) {
    for (const pid of p.parentIds) {
      const list = childrenOf.get(pid);
      if (list) list.push(p.id);
      else childrenOf.set(pid, [p.id]);
    }
  }

  // Children of focus (and partner if paired)
  const childIdSet = new Set<string>(childrenOf.get(focus.id) ?? []);
  if (partner) {
    for (const cid of childrenOf.get(partner.id) ?? []) childIdSet.add(cid);
  }
  const childPeople = sortPeopleWithCustomOrder(
    [...childIdSet]
      .map((id) => byId.get(id))
      .filter(
        (p): p is Person =>
          p !== undefined && p.id !== focus.id && p.id !== partner?.id,
      ),
    data.selfId,
  );

  const children: FocusChildUnit[] = childPeople.map((child) => {
    const childPartnerId = pairs.get(child.id);
    const childPartner = childPartnerId ? byId.get(childPartnerId) : undefined;
    const directChildIds = new Set<string>(childrenOf.get(child.id) ?? []);
    if (childPartner) {
      for (const id of childrenOf.get(childPartner.id) ?? [])
        directChildIds.add(id);
    }
    return {
      person: child,
      partner: childPartner,
      isExplicitPartner: Boolean(
        childPartner &&
          (child.partnerId === childPartner.id ||
            childPartner.partnerId === child.id),
      ),
      childrenCount: directChildIds.size,
      descendantCount: countDescendants(child.id, childrenOf),
    };
  });

  // Direct friends of focus (or partner)
  const friends = visible.filter(
    (p) =>
      isFriend(p) &&
      (p.friendOfId === focus.id ||
        (partner && p.friendOfId === partner.id)),
  );

  return {
    focus,
    partner,
    isExplicitPartner,
    parents,
    partnerParents,
    siblings,
    children,
    friends,
  };
}
