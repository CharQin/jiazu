import { sortPeopleNaturally } from "./kinshipTitle.ts";
import type { Person } from "./model.ts";

/**
 * Sorts a list of siblings / children within a family:
 * respects explicit manual `layoutOrder` first, then falls back to natural birth/name order.
 */
export function sortPeopleWithCustomOrder(
  people: readonly Person[],
  selfId?: string,
): Person[] {
  const naturalIndex = new Map(
    sortPeopleNaturally(people, selfId).map((p, i) => [p.id, i]),
  );
  return [...people].sort((a, b) => {
    const aHas = typeof a.layoutOrder === "number" && Number.isFinite(a.layoutOrder);
    const bHas = typeof b.layoutOrder === "number" && Number.isFinite(b.layoutOrder);
    if (aHas && bHas && a.layoutOrder !== b.layoutOrder) {
      return a.layoutOrder! - b.layoutOrder!;
    }
    if (aHas !== bHas) return aHas ? -1 : 1;
    return (naturalIndex.get(a.id) ?? 0) - (naturalIndex.get(b.id) ?? 0);
  });
}

/**
 * Persists a reordered sequence of sibling/family primary IDs into `layoutOrder`
 * without affecting any other family's order or relationships.
 */
export function applyFamilyMemberOrder(
  allPeople: readonly Person[],
  orderedIds: readonly string[],
): Person[] {
  const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
  return allPeople.map((person) => {
    const order = orderMap.get(person.id);
    if (order === undefined) return person;
    return person.layoutOrder === order
      ? person
      : { ...person, layoutOrder: order };
  });
}

export function hasCustomFamilyOrder(allPeople: readonly Person[]): boolean {
  return allPeople.some(
    (p) => typeof p.layoutOrder === "number" && Number.isFinite(p.layoutOrder),
  );
}

export function clearCustomFamilyOrder(allPeople: readonly Person[]): Person[] {
  return allPeople.map((p) => {
    if (p.layoutOrder === undefined) return p;
    const { layoutOrder: _removed, ...rest } = p;
    return rest;
  });
}
