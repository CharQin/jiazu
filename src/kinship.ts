import {
  checkGenerationSpan,
  selfGeneration,
  maxGenerations,
} from "./generations.ts";
import type { Branch, FamilyData, Person } from "./model.ts";
import { siblingIdsFor } from "./familyRelations.ts";
import {
  completeKinship,
  explicitKinship,
  parentRoles,
  relationExclusions,
} from "./automaticKinship.ts";

type KinshipData = Pick<FamilyData, "people" | "families" | "selfId">;
const relative = (p: Person) => p.kind !== "friend";

export { parentRoles };

// Keep partner links reciprocal, including when replacing an existing partner.
export function upsertKinship(
  people: readonly Person[],
  person: Person,
  childIds?: readonly string[],
) {
  if (
    childIds?.some(
      (id) =>
        id === person.id || !people.some((p) => p.id === id && relative(p)),
    )
  )
    throw new Error("请为儿女选择已记录的家人，不能选择自己或朋友");
  const draft = person;
  const original = new Map(people.map((p) => [p.id, p]));
  const previous = original.get(person.id);
  const incomingSiblings = people
    .filter((p) => p.siblingIds?.includes(person.id))
    .map((p) => p.id);
  const requestedSiblings = person.siblingIds ?? incomingSiblings;
  const requestedParents = person.parentIds;
  const missingParents = (previous?.parentIds ?? []).filter(
    (id) => !requestedParents.includes(id),
  );
  const missingSiblings = [
    ...new Set([...(previous?.siblingIds ?? []), ...incomingSiblings]),
  ].filter((id) => !requestedSiblings.includes(id));
  // A live picker carries the old inference markers on an actual deselection.
  // A resolved preview, however, may lack links simply because their source
  // disappeared. Don't turn those retractions into permanent exclusions.
  const removedParents = missingParents.filter(
    (id) =>
      !previous?.inferredParentIds?.includes(id) ||
      person.inferredParentIds?.includes(id),
  );
  const removedSiblings = missingSiblings.filter(
    (id) =>
      !previous?.inferredSiblingIds?.includes(id) ||
      person.inferredSiblingIds?.includes(id),
  );
  person = relationExclusions(
    relationExclusions(
      explicitKinship(person),
      "excludedParentIds",
      [...(previous?.excludedParentIds ?? []), ...removedParents],
      requestedParents,
    ),
    "excludedSiblingIds",
    [...(previous?.excludedSiblingIds ?? []), ...removedSiblings],
    requestedSiblings,
  );
  if (
    previous &&
    relative(person) &&
    !previous.partnerId &&
    !person.partnerId
  ) {
    const incoming = people.find((p) => p.partnerId === person.id);
    if (incoming) person = { ...person, partnerId: incoming.id };
  }
  people = people.map(explicitKinship);
  const updated: Person[] = people
    .filter((p) => p.id !== person.id)
    .map((p) => {
      const before = original.get(p.id)!;
      const selectedChild = relative(person) && childIds?.includes(p.id);
      const removeParent =
        !relative(person) || (childIds !== undefined && !selectedChild);
      const removedChild =
        childIds !== undefined &&
        !selectedChild &&
        before.parentIds.includes(person.id);
      const parentIds = removeParent
        ? p.parentIds.filter((id) => id !== person.id)
        : selectedChild
          ? [
              ...new Set([
                ...p.parentIds,
                ...(before.inferredParentIds?.includes(person.id)
                  ? []
                  : [person.id]),
              ]),
            ]
          : p.parentIds;
      if (
        parentIds.length > 2 ||
        (selectedChild &&
          before.parentIds.length === 2 &&
          !before.parentIds.includes(person.id))
      )
        throw new Error("这位儿女已有两位父母，请先调整已有的父母连接");
      let roles = p.parentRoles;
      if (
        removeParent &&
        roles &&
        (roles.father === person.id || roles.mother === person.id)
      )
        roles = {
          father: roles.father === person.id ? "" : roles.father,
          mother: roles.mother === person.id ? "" : roles.mother,
        };
      if (selectedChild && !before.parentIds.includes(person.id)) {
        const existing = parentRoles(p, people);
        if (person.gender === "male" && !existing.father)
          roles = { ...existing, father: person.id };
        else if (person.gender === "female" && !existing.mother)
          roles = { ...existing, mother: person.id };
      }
      const siblings = (p.siblingIds ?? []).filter((id) => id !== person.id);
      if (
        relative(person) &&
        requestedSiblings.includes(p.id) &&
        (p.siblingIds?.includes(person.id) ||
          (person.siblingIds?.includes(p.id) &&
            !previous?.siblingIds?.includes(p.id)))
      )
        siblings.push(person.id);
      p = relationExclusions(
        p,
        "excludedSiblingIds",
        person.excludedSiblingIds?.includes(p.id) ? [person.id] : [],
        requestedSiblings.includes(p.id) ? [person.id] : [],
      );
      p = relationExclusions(
        p,
        "excludedParentIds",
        removedChild ? [person.id] : [],
        selectedChild ? [person.id] : [],
      );
      if (!relative(person))
        p = relationExclusions(
          relationExclusions(p, "excludedParentIds", [], [person.id]),
          "excludedSiblingIds",
          [],
          [person.id],
        );
      return {
        ...p,
        parentIds,
        ...(roles !== undefined ? { parentRoles: roles } : {}),
        ...(p.siblingIds !== undefined || siblings.length
          ? { siblingIds: siblings }
          : {}),
        partnerId:
          relative(person) && p.id === person.partnerId
            ? person.id
            : p.partnerId === person.id ||
                (person.partnerId && p.partnerId === person.partnerId)
              ? ""
              : p.partnerId,
        friendOfId:
          p.friendOfId === person.id && !relative(person) ? "" : p.friendOfId,
      };
    });
  // Editing must preserve the member's original position in lists and layouts.
  const index = people.findIndex((p) => p.id === person.id);
  updated.splice(index < 0 ? updated.length : index, 0, person);
  // updated contains explicit edges only. Carry the unstripped records for
  // label reconciliation, using the draft so an intentional edit wins.
  original.set(draft.id, draft);
  return completeKinship(updated, original);
}

function generationLinks(relatives: readonly Person[]) {
  const links = new Map(
    relatives.map((p) => [p.id, [] as { id: string; step: number }[]]),
  );
  for (const p of relatives) {
    for (const id of p.parentIds) {
      links.get(p.id)!.push({ id, step: -1 });
      links.get(id)?.push({ id: p.id, step: 1 });
    }
    if (links.has(p.partnerId)) {
      links.get(p.id)!.push({ id: p.partnerId, step: 0 });
      links.get(p.partnerId)!.push({ id: p.id, step: 0 });
    }
    for (const id of p.siblingIds ?? []) {
      if (!links.has(id)) continue;
      links.get(p.id)!.push({ id, step: 0 });
      links.get(id)!.push({ id: p.id, step: 0 });
    }
  }
  return links;
}

function generationOffsets(
  links: ReturnType<typeof generationLinks>,
  editedId: string,
) {
  const offsets = new Map([[editedId, 0]]);
  const queue = [editedId];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const link of links.get(id) ?? []) {
      const offset = offsets.get(id)! + link.step;
      if (offsets.has(link.id)) {
        if (offsets.get(link.id) !== offset)
          throw new Error(
            "亲属关系的辈分有冲突，请检查父母、伴侣、兄弟姐妹和儿女的连接",
          );
      } else {
        offsets.set(link.id, offset);
        queue.push(link.id);
      }
    }
  }
  return offsets;
}

// Check each connected component once, not once for every recorded sibling.
export function checkKinshipGraph(people: readonly Person[], selfId: string) {
  const links = generationLinks(people.filter(relative));
  const visited = new Set<string>();
  for (const id of links.keys()) {
    if (visited.has(id)) continue;
    const offsets = generationOffsets(links, id);
    const values = [...offsets.values()];
    if (offsets.has(selfId))
      checkGenerationSpan(
        values.map((v) => selfGeneration + v - offsets.get(selfId)!),
      );
    else if (Math.max(...values) - Math.min(...values) >= maxGenerations)
      throw new Error(
        `家族树最多支持 ${maxGenerations} 代，请调整辈分或亲属连接`,
      );
    for (const key of offsets.keys()) visited.add(key);
  }
}

export function synchronizeGenerations(
  people: readonly Person[],
  selfId: string,
  editedId?: string,
) {
  const relatives = people.filter(relative);
  const links = generationLinks(relatives);
  const byId = new Map(relatives.map((p) => [p.id, p]));
  const generations = new Map<string, number>();
  // Saves re-anchor just the edited component; restores repair every component
  // even when its edges were already complete. Disconnected rows stay manual.
  for (const id of editedId === undefined ? links.keys() : [editedId]) {
    if (!links.has(id) || generations.has(id)) continue;
    const offsets = generationOffsets(links, id);
    const edited = byId.get(id)!;
    const anchor = offsets.has(selfId)
      ? byId.get(selfId)!
      : (byId.get(edited.partnerId) ??
        byId.get(edited.parentIds[0]) ??
        (editedId === undefined
          ? edited
          : relatives.find((p) => p.id !== id && offsets.has(p.id))) ??
        edited);
    const base =
      (anchor.id === selfId ? selfGeneration : anchor.generation) -
      offsets.get(anchor.id)!;
    for (const [key, step] of offsets) generations.set(key, base + step);
  }
  checkGenerationSpan(
    relatives.map((p) => generations.get(p.id) ?? p.generation),
  );
  return people.map((p) => {
    const generation = generations.get(p.id) ?? p.generation;
    return generation === p.generation ? p : { ...p, generation };
  });
}

export function inferPlacement(
  data: KinshipData,
  draft: Person,
  childIds?: readonly string[],
  details = false,
) {
  if (!relative(draft))
    return { familyId: draft.familyId, generation: draft.generation };
  const people = synchronizeGenerations(
    upsertKinship(data.people, draft, childIds),
    data.selfId,
    draft.id,
  );
  const partner = data.people.find(
    (p) => p.id === draft.partnerId && relative(p),
  );
  const roles = parentRoles(draft, data.people);
  const parent = data.people.find(
    (p) =>
      p.id === (roles.father || roles.mother || draft.parentIds[0]) &&
      relative(p),
  );
  const hasChildren = people.some(
    (p) => relative(p) && p.parentIds.includes(draft.id),
  );
  const sibling = data.people.find(
    (p) => draft.siblingIds?.includes(p.id) && relative(p),
  );
  const child = !data.people.some((p) => p.id === draft.id)
    ? data.people.find((p) => childIds?.includes(p.id))
    : undefined;
  return {
    familyId:
      partner?.familyId ??
      (!hasChildren ? parent?.familyId : undefined) ??
      (!hasChildren ? sibling?.familyId : undefined) ??
      child?.familyId ??
      draft.familyId,
    generation: people.find((p) => p.id === draft.id)!.generation,
    ...(details ? { person: people.find((p) => p.id === draft.id)! } : {}),
  };
}

export function deriveBranches(data: KinshipData) {
  const members = data.people.filter(relative);
  const byId = new Map(members.map((p) => [p.id, p]));
  const result = new Map(data.people.map((p) => [p.id, new Set<Branch>()]));
  const self = byId.get(data.selfId);
  const children = new Map<string, string[]>();
  for (const p of members)
    for (const id of p.parentIds) {
      children.set(id, [...(children.get(id) ?? []), p.id]);
    }
  const home = new Set<string>();
  function descendants(
    id: string,
    target: Set<string>,
    blocked: Set<string>,
    siblings = false,
  ) {
    if (!byId.has(id) || target.has(id) || blocked.has(id)) return;
    target.add(id);
    for (const child of children.get(id) ?? [])
      descendants(child, target, blocked, siblings);
    if (siblings)
      for (const sibling of siblingIdsFor(byId.get(id)!, members))
        descendants(sibling, target, blocked, true);
  }
  if (self) {
    descendants(self.id, home, new Set());
    for (const id of [...home]) {
      const partnerId = byId.get(id)?.partnerId;
      if (partnerId) home.add(partnerId);
    }
    const roles = parentRoles(self, members);
    for (const [side, root, opposite] of [
      ["father", roles.father, roles.mother],
      ["mother", roles.mother, roles.father],
    ] as const) {
      if (!root) continue;
      const ancestors = new Set<string>();
      function ascend(id: string) {
        if (
          !byId.has(id) ||
          ancestors.has(id) ||
          home.has(id) ||
          id === opposite
        )
          return;
        ancestors.add(id);
        byId.get(id)!.parentIds.forEach(ascend);
      }
      ascend(root);
      const sideMembers = new Set<string>();
      const blocked = new Set([...home, opposite]);
      for (const id of ancestors) descendants(id, sideMembers, blocked, true);
      // In-laws join this side, but their ancestors do not leak into it.
      for (const id of [...sideMembers]) {
        const partnerId = byId.get(id)?.partnerId;
        if (partnerId && !blocked.has(partnerId)) sideMembers.add(partnerId);
      }
      for (const id of sideMembers) result.get(id)?.add(side);
    }
  }
  for (const p of members) {
    if (home.has(p.id)) result.get(p.id)!.add("home");
    if (!result.get(p.id)!.size)
      result
        .get(p.id)!
        .add(data.families.find((f) => f.id === p.familyId)?.branch ?? "other");
  }
  for (const p of data.people.filter((p) => !relative(p))) {
    const sides = result.get(p.id)!;
    const host = byId.get(p.friendOfId ?? "");
    for (const side of (host && result.get(host.id)) || []) sides.add(side);
    if (!sides.size) sides.add("other");
  }
  return result;
}
