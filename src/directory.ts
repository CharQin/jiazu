import { deriveBranches } from "./kinship.ts";
import { resolveAllKinships, sortPeopleNaturally } from "./kinshipTitle.ts";
import {
  familyName,
  isFriend,
  personName,
  visibleFamilyMembers,
} from "./model.ts";
import type { Branch, FamilyData, Person } from "./model.ts";

const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();
const words = (query: string) => normalize(query).split(/\s+/).filter(Boolean);
const matches = (haystack: string, terms: string[]) =>
  terms.every((term) => haystack.includes(term));

export function familyDirectory(data: FamilyData) {
  const members = visibleFamilyMembers(data);
  const branches = deriveBranches(data);
  const byId = new Map(data.people.map((p) => [p.id, p]));
  const groups = new Map<string, Person[]>();
  for (const p of members) {
    if (!groups.has(p.familyId)) groups.set(p.familyId, []);
    groups.get(p.familyId)!.push(p);
  }
  const names = new Map(
    [...groups].map(([id, people]) => [id, familyName({ id }, people)]),
  );
  const kinships = resolveAllKinships(data);

  const fields = new Map(
    members.map((p) => {
      const kin = kinships.get(p.id);
      const partner = p.partnerId ? byId.get(p.partnerId) : undefined;
      const parents = p.parentIds
        .map((id) => byId.get(id))
        .filter((x): x is Person => Boolean(x));
      return [
        p.id,
        normalize(
          [
            personName(p, data.selfId),
            p.id === data.selfId ? "我" : "",
            p.relation,
            kin?.primaryCallout ?? "",
            ...(kin?.suggestedTitles ?? []),
            kin?.summary ?? "",
            names.get(p.familyId) ?? "",
            partner ? personName(partner, data.selfId) : "",
            partner?.relation ?? "",
            ...parents.flatMap((parent) => [
              personName(parent, data.selfId),
              parent.relation,
            ]),
            p.address,
            p.phone,
            p.occupation,
            p.note,
            ...p.tags,
          ].join("\n"),
        ),
      ];
    }),
  );

  const sorted = sortPeopleNaturally(members, data.selfId).sort(
    (a, b) =>
      Number(isFriend(a)) - Number(isFriend(b)) ||
      a.generation - b.generation,
  );

  const generations = [
    ...new Set(members.filter((p) => !isFriend(p)).map((p) => p.generation)),
  ].sort((a, b) => a - b);

  const notes = data.memories
    .toSorted((a, b) => b.date.localeCompare(a.date))
    .map((m) => {
      const p = byId.get(m.personId);
      return {
        m,
        text: normalize(
          [
            m.title,
            m.note,
            m.date,
            m.kind,
            p ? personName(p, data.selfId) : "",
            p?.relation,
          ].join("\n"),
        ),
      };
    });

  return {
    members,
    byId,
    branches,
    names,
    kinships,
    generations,
    findPeople(
      query: string,
      branch: Branch | "all",
      generation: number | "all" = "all",
    ) {
      const terms = words(query);
      return sorted.filter(
        (p) =>
          (branch === "all" || branches.get(p.id)?.has(branch)) &&
          (generation === "all" ||
            (!isFriend(p) && p.generation === generation)) &&
          matches(fields.get(p.id)!, terms),
      );
    },
    findMemories(query: string) {
      const terms = words(query);
      return notes.filter((n) => matches(n.text, terms)).map((n) => n.m);
    },
  };
}
