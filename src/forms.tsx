import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  Check,
  ChevronDown,
  Pencil,
  Sparkles,
  Sprout,
  Trash2,
  X,
} from "lucide-react";
import { Avatar } from "./Avatar";
import { AvatarCropper } from "./AvatarCropper";
import { BirthdayFields } from "./BirthdayFields";
import { relationExclusions } from "./automaticKinship";
import {
  birthdayError,
  birthdayParts,
  completeBirthday,
} from "./birthdayDate";
import { siblingIdsFor } from "./familyRelations";
import {
  firstGeneration,
  generationName,
  lastGeneration,
  selfGeneration,
} from "./generations";
import { inferPlacement, parentRoles } from "./kinship";
import { resolveKinship } from "./kinshipTitle";
import {
  editableMaritalStatus,
  isFriend,
  maritalStatusInfo,
  maritalStatusOptions,
  personName,
  saveFamilyPerson,
  uid,
  visibleFamilyMembers,
} from "./model";
import type { FamilyData, Gender, MaritalStatus, Person } from "./model";

export interface PersonDefaults {
  familyId?: string;
  kind?: "family" | "friend";
  gender?: Gender;
  friendOfId?: string;
  parentIds?: string[];
  parentRoles?: { father?: string; mother?: string };
  partnerId?: string;
  siblingIds?: string[];
  childIds?: string[];
  generation?: number;
  contextHint?: string;
}

function RelationshipPicker({
  label,
  selected,
  candidates,
  byId,
  selfId,
  onChange,
}: {
  label: string;
  selected: string[];
  candidates: Person[];
  byId: ReadonlyMap<string, Person>;
  selfId: string;
  onChange: (ids: string[]) => void;
}) {
  return (
    <div className="relationship-picker">
      <label>
        {label}
        <select
          aria-label={label}
          value=""
          onChange={(e) => {
            if (e.target.value) onChange([...selected, e.target.value]);
          }}
        >
          <option value="">选择家人，可添加多位</option>
          {candidates
            .filter((p) => !selected.includes(p.id))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {personName(p, selfId)}
                {p.relation ? `（${p.relation}）` : ""}
              </option>
            ))}
        </select>
      </label>
      {selected.length > 0 && (
        <div className="relationship-chips">
          {selected.map((id) => {
            const p = byId.get(id);
            return (
              <button
                type="button"
                key={id}
                aria-label={`取消连接${label}：${p ? personName(p, selfId) : "家人"}`}
                onClick={() =>
                  onChange(selected.filter((value) => value !== id))
                }
              >
                {p ? personName(p, selfId) : "家人"}
                <X size={12} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function formSnapshot(
  draft: Person,
  birth: { year: string; month: string; day: string },
  tagText: string,
  childIds: readonly string[],
) {
  return JSON.stringify({
    name: draft.name,
    relation: draft.relation,
    gender: draft.gender,
    maritalStatus: draft.maritalStatus ?? "",
    deceased: Boolean(draft.deceased),
    kind: draft.kind ?? "family",
    friendOfId: draft.friendOfId ?? "",
    phone: draft.phone,
    address: draft.address,
    occupation: draft.occupation,
    note: draft.note,
    avatar: draft.avatar,
    parentIds: draft.parentIds,
    parentRoles: draft.parentRoles,
    partnerId: draft.partnerId,
    siblingIds: draft.siblingIds ?? [],
    generation: draft.generation,
    birth,
    tagText,
    childIds,
  });
}

export function PersonForm({
  data,
  initial,
  defaults,
  discardPrompt = false,
  onDirtyChange,
  onKeepEditing,
  onDiscard,
  onDelete,
  onSave,
  onCancel,
}: {
  data: FamilyData;
  initial?: Person;
  defaults?: PersonDefaults;
  discardPrompt?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onKeepEditing?: () => void;
  onDiscard?: () => void;
  onDelete?: () => void;
  onSave: (p: Person, childIds: string[]) => void;
  onCancel: () => void;
}) {
  const byId = useMemo(
    () => new Map(data.people.map((p) => [p.id, p])),
    [data.people],
  );

  const [draft, setDraft] = useState<Person>(() => {
    if (initial) {
      return {
        ...initial,
        parentIds: [...initial.parentIds],
        siblingIds: [
          ...new Set([
            ...(initial.siblingIds ?? []),
            ...data.people
              .filter((p) => p.siblingIds?.includes(initial.id))
              .map((p) => p.id),
          ]),
        ],
      };
    }
    const base: Person = {
      id: uid(),
      name: "",
      relation: "",
      gender: defaults?.gender ?? "other",
      birthday: "",
      phone: "",
      address: "",
      occupation: "",
      note: "",
      avatar: "",
      familyId:
        defaults?.familyId ??
        (
          visibleFamilyMembers(data).find((p) => p.id === data.selfId) ??
          visibleFamilyMembers(data).find((p) => !isFriend(p)) ??
          data.people[0]
        ).familyId,
      kind: defaults?.kind ?? "family",
      friendOfId: defaults?.friendOfId ?? "",
      parentIds: defaults?.parentIds ? [...defaults.parentIds] : [],
      parentRoles: defaults?.parentRoles
        ? { ...defaults.parentRoles }
        : undefined,
      partnerId: defaults?.partnerId ?? "",
      siblingIds: defaults?.siblingIds ? [...defaults.siblingIds] : [],
      generation: defaults?.generation ?? selfGeneration,
      tags: [],
    };
    if (
      !isFriend(base) &&
      (base.parentIds.length ||
        base.partnerId ||
        base.siblingIds?.length ||
        defaults?.childIds?.length)
    ) {
      try {
        const placement = inferPlacement(data, base, defaults?.childIds, true);
        const resolved = "person" in placement ? placement.person : undefined;
        return {
          ...base,
          ...(resolved
            ? {
                parentIds: resolved.parentIds,
                parentRoles: resolved.parentRoles,
                siblingIds: resolved.siblingIds,
                inferredParentIds: resolved.inferredParentIds,
                inferredSiblingIds: resolved.inferredSiblingIds,
              }
            : {}),
          generation: placement.generation,
        };
      } catch {
        return base;
      }
    }
    return base;
  });

  const [error, setError] = useState("");
  const [tagText, setTagText] = useState(initial?.tags.join("，") ?? "");
  const { father: parent1, mother: parent2 } = parentRoles(draft, data.people);
  const unassignedParents = draft.parentIds.filter(
    (id) => id !== parent1 && id !== parent2,
  );
  const [birth, setBirth] = useState(
    initial?.birthdayParts ?? birthdayParts(initial?.birthday),
  );
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [childIds, setChildIds] = useState<string[]>(() =>
    initial
      ? data.people
          .filter((p) => !isFriend(p) && p.parentIds.includes(initial.id))
          .map((p) => p.id)
      : defaults?.childIds
        ? [...defaults.childIds]
        : [],
  );

  // Track whether user actually changed any field since opening the form
  const [initialSnapshot] = useState(() =>
    formSnapshot(draft, birth, tagText, childIds),
  );
  const isDirty =
    formSnapshot(draft, birth, tagText, childIds) !== initialSnapshot;
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Auto-open extra details section only when editing someone who already has optional fields filled
  const hasInitialExtras = Boolean(
    initial &&
      (initial.birthday ||
        initial.birthdayParts?.year ||
        initial.birthdayParts?.month ||
        initial.phone ||
        initial.address ||
        initial.occupation ||
        initial.maritalStatus ||
        initial.deceased ||
        initial.tags.length > 0 ||
        initial.note ||
        isFriend(initial)),
  );

  function change<K extends keyof Person>(key: K, value: Person[K]) {
    setDraft((p) => ({ ...p, [key]: value }));
  }

  function connect(
    father: string,
    mother: string,
    partnerId: string,
    siblingIds = draft.siblingIds ?? [],
    children = childIds,
    unassigned = unassignedParents,
  ) {
    const parentIds = [
      ...new Set([father, mother, ...unassigned].filter(Boolean)),
    ];
    if (parentIds.length > 2) {
      setError("已有两位家长，请先移除旧连接或为已连接的家长指定角色。");
      return;
    }
    const connections = {
      parentIds:
        father === parent1 &&
        mother === parent2 &&
        unassigned === unassignedParents
          ? draft.parentIds
          : parentIds,
      parentRoles:
        father === parent1 && mother === parent2
          ? draft.parentRoles
          : { father, mother },
      partnerId,
      siblingIds,
    };
    setChildIds(children);
    const connectedDraft = relationExclusions(
      relationExclusions(
        { ...draft, ...connections },
        "excludedParentIds",
        draft.parentIds.filter((id) => !connections.parentIds.includes(id)),
        connections.parentIds,
      ),
      "excludedSiblingIds",
      (draft.siblingIds ?? []).filter((id) => !siblingIds.includes(id)),
      siblingIds,
    );
    try {
      const placement = inferPlacement(data, connectedDraft, children, true);
      const resolved = "person" in placement ? placement.person : undefined;
      setDraft((p) => ({
        ...p,
        ...connections,
        ...(resolved
          ? {
              parentIds: resolved.parentIds,
              parentRoles: resolved.parentRoles,
              siblingIds: resolved.siblingIds,
              inferredParentIds: resolved.inferredParentIds,
              inferredSiblingIds: resolved.inferredSiblingIds,
              excludedParentIds: resolved.excludedParentIds,
              excludedSiblingIds: resolved.excludedSiblingIds,
            }
          : {}),
        generation: placement.generation,
      }));
      setError("");
    } catch (e) {
      setDraft((p) => ({ ...p, ...connectedDraft }));
      setError(e instanceof Error ? e.message : "请检查亲属连接");
    }
  }

  // Only recompute suggested kinship titles when kinship-relevant fields change
  // (never when typing name, phone, address, occupation, or notes!)
  const kinshipSignature = JSON.stringify({
    id: draft.id,
    kind: draft.kind ?? "family",
    gender: draft.gender,
    parentIds: draft.parentIds,
    parentRoles: draft.parentRoles,
    partnerId: draft.partnerId,
    siblingIds: draft.siblingIds ?? [],
    generation: draft.generation,
    birth,
    childIds,
  });

  const suggestedTitles = useMemo(() => {
    const parsed = JSON.parse(kinshipSignature) as {
      id: string;
      kind: "family" | "friend";
      gender: Gender;
      parentIds: string[];
      parentRoles?: { father?: string; mother?: string };
      partnerId: string;
      siblingIds: string[];
      generation: number;
      birth: { year: string; month: string; day: string };
      childIds: string[];
    };
    if (parsed.id === data.selfId || parsed.kind === "friend") return [];
    const hasLinks = Boolean(
      parsed.parentIds.length ||
        parsed.partnerId ||
        parsed.siblingIds.length ||
        parsed.childIds.length,
    );
    if (!hasLinks) return [];
    try {
      const previewDraft: Person = {
        id: parsed.id,
        name: "",
        relation: "",
        gender: parsed.gender,
        birthday: completeBirthday(parsed.birth),
        birthdayParts: parsed.birth,
        phone: "",
        address: "",
        occupation: "",
        note: "",
        avatar: "",
        familyId: data.families[0].id,
        parentIds: parsed.parentIds,
        parentRoles: parsed.parentRoles,
        partnerId: parsed.partnerId,
        siblingIds: parsed.siblingIds,
        generation: parsed.generation,
        tags: [],
        kind: "family",
      };
      const preview = saveFamilyPerson(
        data,
        previewDraft,
        undefined,
        parsed.childIds,
      );
      return resolveKinship(preview, parsed.id).suggestedTitles;
    } catch {
      return [];
    }
  }, [data, kinshipSignature]);

  const automaticGeneration =
    !isFriend(draft) &&
    (draft.id === data.selfId ||
      Boolean(draft.parentIds.length || draft.partnerId) ||
      Boolean(draft.siblingIds?.length || childIds.length) ||
      data.people.some((p) => !isFriend(p) && p.parentIds.includes(draft.id)));

  const candidates = visibleFamilyMembers(data).filter(
    (p) => p.id !== draft.id && !isFriend(p),
  );
  const [relativeQuery, setRelativeQuery] = useState("");
  const term = relativeQuery.normalize("NFKC").trim().toLowerCase();
  const matched = candidates.filter((p) =>
    `${personName(p, data.selfId)}\n${p.relation}`
      .normalize("NFKC")
      .toLowerCase()
      .includes(term),
  );
  const matchIds = new Set(matched.map((p) => p.id));
  const listed = (selected: readonly string[]) =>
    term
      ? candidates.filter((p) => selected.includes(p.id) || matchIds.has(p.id))
      : candidates;
  const suggestedSiblings = siblingIdsFor(draft, candidates).filter(
    (id) => !draft.siblingIds?.includes(id),
  );

  const otherGenerations = data.people
    .filter((p) => p.id !== draft.id && !isFriend(p))
    .map((p) => p.generation);
  const minGeneration =
    Math.max(selfGeneration, ...otherGenerations) -
    (lastGeneration - selfGeneration);
  const maxGeneration =
    Math.min(selfGeneration, ...otherGenerations) +
    (selfGeneration - firstGeneration);
  const generationOptions = automaticGeneration
    ? [draft.generation]
    : Array.from(
        { length: maxGeneration - minGeneration + 1 },
        (_, i) => minGeneration + i,
      );

  function photo(file?: File) {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setError("请选择 12 MB 以内的图片");
      return;
    }
    setCropFile(file);
    setError("");
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    try {
      if (birthdayError(birth)) throw new Error(birthdayError(birth));
      if (!isFriend(draft) && parent1 && parent1 === parent2)
        throw new Error("两位父母不能选择同一个人");
      if (
        !isFriend(draft) &&
        ((parent1 && parent1 === draft.partnerId) ||
          (parent2 && parent2 === draft.partnerId))
      )
        throw new Error("父母和伴侣不能是同一个人");
      const value: Person = {
        ...draft,
        name: String(
          new FormData(e.currentTarget).get("member-name") ?? draft.name,
        ).trim(),
        relation: draft.id === data.selfId ? "" : draft.relation.trim(),
        birthday: completeBirthday(birth),
        birthdayParts: birth,
        phone: draft.phone.trim(),
        parentIds: isFriend(draft) ? [] : draft.parentIds,
        parentRoles: isFriend(draft) ? undefined : draft.parentRoles,
        partnerId: isFriend(draft) ? "" : draft.partnerId,
        siblingIds: isFriend(draft) ? [] : (draft.siblingIds ?? []),
        friendOfId: isFriend(draft) ? draft.friendOfId : "",
        tags: [
          ...new Set(
            tagText
              .split(/[,，、]/)
              .map((v) => v.trim())
              .filter(Boolean),
          ),
        ].slice(0, 6),
      };
      onSave(value, isFriend(draft) ? [] : childIds);
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法保存，请检查资料");
    }
  }

  return (
    <form className="person-form" onSubmit={submit}>
      {defaults?.contextHint && !initial && (
        <div className="form-context-banner">{defaults.contextHint}</div>
      )}

      {/* Compact Avatar + Core Identity */}
      <div className="avatar-editor">
        <label className="avatar-upload-trigger">
          <Avatar person={draft} size={54} shape="rounded" />
          <span className="avatar-edit-dot" aria-hidden="true">
            <Pencil size={11} />
          </span>
          <input
            className="visually-hidden"
            type="file"
            accept="image/*"
            aria-label="上传家人头像"
            onChange={(e) => {
              photo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <div className="avatar-editor-text">
          <strong>点击设置头像（选填）</strong>
          <small>照片仅保存在本机</small>
          {draft.avatar && (
            <button
              type="button"
              className="text-link"
              onClick={() => change("avatar", "")}
            >
              恢复默认头像
            </button>
          )}
        </div>
      </div>

      <div className="form-grid">
        <label className={draft.id === data.selfId ? "span-two" : ""}>
          姓名
          <input
            name="member-name"
            autoComplete="off"
            autoFocus={!initial}
            maxLength={30}
            placeholder="例如：张建军"
            value={draft.name}
            onChange={(e) => change("name", e.target.value)}
          />
        </label>

        {draft.id !== data.selfId && (
          <label>
            我对 TA 的称呼
            <input
              maxLength={20}
              placeholder="留空则按关系自动推算"
              value={draft.relation}
              onChange={(e) => change("relation", e.target.value)}
            />
          </label>
        )}

        {suggestedTitles.length > 0 && draft.id !== data.selfId && (
          <div className="suggested-callouts span-two">
            <Sparkles size={13} />
            <span>推算称呼：</span>
            {suggestedTitles.map((title) => (
              <button
                type="button"
                key={title}
                className={`suggested-chip ${draft.relation === title ? "active" : ""}`}
                onClick={() => change("relation", title)}
              >
                {title}
              </button>
            ))}
          </div>
        )}

        {/* Segmented Gender Selector */}
        <fieldset className="segment-field span-two">
          <legend>性别</legend>
          <div className="segment-options">
            {(
              [
                ["other", "未填"],
                ["male", "男"],
                ["female", "女"],
              ] as const
            ).map(([val, label]) => (
              <label
                key={val}
                className={draft.gender === val ? "active" : ""}
              >
                <input
                  type="radio"
                  name="member-gender"
                  value={val}
                  checked={draft.gender === val}
                  onChange={() => change("gender", val as Gender)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {/* Kinship Links (Core of the app!) */}
      {!isFriend(draft) && (
        <div className="form-group-block">
          <div className="form-section-title">
            <span>亲属关系</span>
            <small>自动推导称呼、家庭和辈分</small>
          </div>
          <div className="form-grid">
            {candidates.length > 8 && (
              <label className="span-two">
                筛选要关联的家人
                <input
                  type="search"
                  enterKeyHint="search"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing)
                      event.preventDefault();
                  }}
                  value={relativeQuery}
                  onChange={(e) => setRelativeQuery(e.target.value)}
                  placeholder="输入姓名或称呼缩小选项…"
                />
                {term && (
                  <small role="status">
                    匹配 {matched.length} 位（已选项会保持显示）
                  </small>
                )}
              </label>
            )}

            {unassignedParents.length > 0 && (
              <div className="relationship-picker span-two">
                <strong className="mini-label">已连接家长（未分父母）</strong>
                <div className="relationship-chips">
                  {unassignedParents.map((id) => {
                    const p = byId.get(id);
                    if (!p) return null;
                    return (
                      <button
                        type="button"
                        key={id}
                        aria-label={`取消连接家长：${personName(p, data.selfId)}`}
                        onClick={() =>
                          connect(
                            parent1,
                            parent2,
                            draft.partnerId,
                            draft.siblingIds,
                            childIds,
                            unassignedParents.filter((value) => value !== id),
                          )
                        }
                      >
                        {personName(p, data.selfId)} <X size={12} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <label>
              父亲
              <select
                value={parent1}
                onChange={(e) =>
                  connect(e.target.value, parent2, draft.partnerId)
                }
              >
                <option value="">暂不关联</option>
                {listed([parent1, ...unassignedParents])
                  .filter((p) => p.id !== parent2 && p.id !== draft.partnerId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {personName(p, data.selfId)}
                      {p.relation ? `（${p.relation}）` : ""}
                    </option>
                  ))}
              </select>
            </label>

            <label>
              母亲
              <select
                value={parent2}
                onChange={(e) =>
                  connect(parent1, e.target.value, draft.partnerId)
                }
              >
                <option value="">暂不关联</option>
                {listed([parent2, ...unassignedParents])
                  .filter((p) => p.id !== parent1 && p.id !== draft.partnerId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {personName(p, data.selfId)}
                      {p.relation ? `（${p.relation}）` : ""}
                    </option>
                  ))}
              </select>
            </label>

            <label className="span-two">
              伴侣
              <select
                value={draft.partnerId}
                onChange={(e) => connect(parent1, parent2, e.target.value)}
              >
                <option value="">暂不关联</option>
                {listed([draft.partnerId])
                  .filter((p) => !draft.parentIds.includes(p.id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {personName(p, data.selfId)}
                      {p.relation ? `（${p.relation}）` : ""}
                    </option>
                  ))}
              </select>
            </label>

            <RelationshipPicker
              label="兄弟姐妹"
              selfId={data.selfId}
              byId={byId}
              selected={draft.siblingIds ?? []}
              candidates={listed(draft.siblingIds ?? []).filter(
                (p) =>
                  ![...draft.parentIds, draft.partnerId, ...childIds].includes(
                    p.id,
                  ),
              )}
              onChange={(ids) =>
                connect(parent1, parent2, draft.partnerId, ids)
              }
            />

            <RelationshipPicker
              label="子女"
              selfId={data.selfId}
              byId={byId}
              selected={childIds}
              candidates={listed(childIds).filter(
                (p) =>
                  ![
                    ...draft.parentIds,
                    draft.partnerId,
                    ...(draft.siblingIds ?? []),
                  ].includes(p.id),
              )}
              onChange={(ids) =>
                connect(
                  parent1,
                  parent2,
                  draft.partnerId,
                  draft.siblingIds ?? [],
                  ids,
                )
              }
            />

            {suggestedSiblings.length > 0 && (
              <p className="placement-hint span-two">
                已按共同父母自动识别同胞：
                {suggestedSiblings
                  .map((id) =>
                    personName(byId.get(id)!, data.selfId),
                  )
                  .join("、")}
              </p>
            )}

            {!automaticGeneration && (
              <label className="span-two">
                辈分（未连接亲属时可手动指定）
                <select
                  value={draft.generation}
                  onChange={(e) =>
                    change("generation", Number(e.target.value))
                  }
                >
                  {generationOptions.map((g) => (
                    <option value={g} key={g}>
                      {generationName(g)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      )}

      {isFriend(draft) && (
        <div className="form-grid">
          <label className="span-two">
            谁的朋友
            <select
              value={draft.friendOfId ?? ""}
              onChange={(e) => change("friendOfId", e.target.value)}
            >
              <option value="">暂不指定</option>
              {candidates.map((p) => (
                <option value={p.id} key={p.id}>
                  {personName(p, data.selfId)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* Optional Details folded inside native <details> for fast entry */}
      <details className="more-fields" open={hasInitialExtras || isFriend(draft)}>
        <summary>
          <span>更多信息（生日、电话、住址、备注等）</span>
          <ChevronDown size={16} />
        </summary>
        <div className="form-grid more-fields-body">
          <BirthdayFields value={birth} onChange={setBirth} />

          <label>
            联系电话
            <input
              type="tel"
              inputMode="tel"
              maxLength={25}
              placeholder="手机号或座机"
              value={draft.phone}
              onChange={(e) => change("phone", e.target.value)}
            />
          </label>

          <label>
            职业
            <input
              maxLength={40}
              placeholder="工作或行业"
              value={draft.occupation}
              onChange={(e) => change("occupation", e.target.value)}
            />
          </label>

          <label className="span-two">
            常住地 / 住址
            <input
              maxLength={200}
              placeholder="例如：杭州西湖区、老家村东头"
              value={draft.address}
              onChange={(e) => change("address", e.target.value)}
            />
          </label>

          <div className="marital-field">
            <label htmlFor="member-marital-status">婚姻状况</label>
            {draft.maritalStatus && (
              <button
                type="button"
                className="clear-marital"
                onClick={() => change("maritalStatus", "")}
              >
                清空
              </button>
            )}
            <select
              id="member-marital-status"
              value={editableMaritalStatus(draft.maritalStatus)}
              onChange={(e) =>
                change("maritalStatus", e.target.value as MaritalStatus)
              }
            >
              <option value="" disabled>
                可留空
              </option>
              {maritalStatusOptions.map((value) => (
                <option key={value} value={value}>
                  {maritalStatusInfo[value]}
                </option>
              ))}
            </select>
          </div>

          <label>
            记忆标签
            <input
              maxLength={100}
              placeholder="逗号分隔，如：爱喝茶，戴眼镜"
              value={tagText}
              onChange={(e) => setTagText(e.target.value)}
            />
          </label>

          <label className="deceased-field span-two">
            <input
              type="checkbox"
              checked={draft.deceased ?? false}
              onChange={(e) => change("deceased", e.target.checked)}
            />
            <span>已离世（灰色纪念显示，不显示年龄）</span>
          </label>

          {draft.id !== data.selfId && (
            <fieldset className="segment-field span-two">
              <legend>身份类型</legend>
              <div className="segment-options">
                {(["family", "friend"] as const).map((kind) => (
                  <label
                    key={kind}
                    className={
                      (draft.kind ?? "family") === kind ? "active" : ""
                    }
                  >
                    <input
                      type="radio"
                      name="record-kind"
                      value={kind}
                      checked={(draft.kind ?? "family") === kind}
                      onChange={() => change("kind", kind)}
                    />
                    {kind === "family" ? "家人亲属" : "朋友"}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <label className="span-two">
            备注（认人提示）
            <textarea
              rows={3}
              maxLength={3000}
              placeholder="例如：去年在成都见过、老家开五金店、喜欢聊钓鱼…"
              value={draft.note}
              onChange={(e) => change("note", e.target.value)}
            />
          </label>
        </div>
      </details>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {onDelete && (
        <div className="form-danger-zone">
          <button
            type="button"
            className="form-delete-btn"
            onClick={onDelete}
          >
            <Trash2 size={15} />
            删除这位{isFriend(draft) ? "朋友" : "成员"}
          </button>
        </div>
      )}

      <div className="sticky-actions">
        {discardPrompt && (
          <div className="discard-bar" role="alert" id="discard-guard-msg">
            <span>有尚未保存的更改，确定放弃吗？</span>
            <div className="discard-bar-actions">
              <button
                type="button"
                className="button danger-button small-btn"
                aria-describedby="discard-guard-msg"
                onClick={onDiscard}
              >
                放弃更改
              </button>
              <button
                type="button"
                className="button secondary small-btn"
                autoFocus
                onClick={onKeepEditing}
              >
                继续编辑
              </button>
            </div>
          </div>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="button secondary"
            onClick={onCancel}
          >
            取消
          </button>
          <button type="submit" className="button primary">
            <Check size={16} />
            保存资料
          </button>
        </div>
      </div>

      {cropFile && (
        <AvatarCropper
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onConfirm={(avatar) => {
            change("avatar", avatar);
            setCropFile(null);
          }}
        />
      )}
    </form>
  );
}

export function StartForm({
  demo,
  onSave,
}: {
  demo: boolean;
  onSave: (name: string, title: string) => void;
}) {
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  return (
    <form
      className="start-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name.trim(), title.trim());
      }}
    >
      <p className="form-intro">
        {demo
          ? "创建后将清空示例数据，从空白家族开始记录。"
          : "新建家族会替换当前所有资料（替换前会保留一个本机还原点，也建议先导出 JSON 备份）。"}
      </p>
      <div className="form-grid">
        <label className="span-two">
          我的姓名（选填）
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={30}
            placeholder="例如：张明"
          />
        </label>
        <label className="span-two">
          家族名称（选填）
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={24}
            placeholder="例如：老张家"
          />
        </label>
      </div>
      <button type="submit" className="button primary full-width">
        <Sprout size={16} />
        替换并建立空白家族
      </button>
    </form>
  );
}
