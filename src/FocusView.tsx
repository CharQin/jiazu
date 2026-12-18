import { useMemo } from "react";
import {
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  Compass,
  Heart,
  Info,
  Plus,
  Users,
} from "lucide-react";
import { Avatar } from "./Avatar";
import { Memorial } from "./Memorial";
import { buildFocusGraph } from "./focusGraph";
import { generationName } from "./generations";
import type { KinshipResolution } from "./kinshipTitle";
import { ageLabel, isFriend, personName } from "./model";
import type { FamilyData, Gender, Person } from "./model";

export type QuickAddKind =
  | "father"
  | "mother"
  | "partner"
  | "sibling"
  | "child";

function CalloutBadge({
  kinship,
  isSelf,
}: {
  kinship?: KinshipResolution;
  isSelf: boolean;
}) {
  if (isSelf) return <span className="callout-pill is-self">我</span>;
  if (!kinship?.primaryCallout) return null;
  return (
    <span
      className={`callout-pill ${kinship.isInferred ? "is-inferred" : ""}`}
      title={kinship.isInferred ? "根据亲属关系自动推算" : "自定义称呼"}
    >
      {kinship.primaryCallout}
    </span>
  );
}

function genderTone(person: Person) {
  if (person.deceased) return "tone-deceased";
  if (person.gender === "male") return "tone-male";
  if (person.gender === "female") return "tone-female";
  return "tone-neutral";
}

export function FocusView({
  data,
  focusId,
  kinships,
  familyNames,
  canGoBack,
  onGoBack,
  onGoHome,
  onFocus,
  onOpenProfile,
  onQuickAdd,
  onQuickSetSelfGender,
}: {
  data: FamilyData;
  focusId: string;
  kinships: ReadonlyMap<string, KinshipResolution>;
  familyNames: ReadonlyMap<string, string>;
  canGoBack: boolean;
  onGoBack: () => void;
  onGoHome: () => void;
  onFocus: (personId: string) => void;
  onOpenProfile: (person: Person) => void;
  onQuickAdd: (kind: QuickAddKind, anchor: Person) => void;
  onQuickSetSelfGender?: (gender: Gender) => void;
}) {
  const graph = useMemo(
    () => buildFocusGraph(data, focusId),
    [data, focusId],
  );
  const { focus, partner, parents, partnerParents, siblings, children, friends } =
    graph;
  const focusIsSelf = focus.id === data.selfId;
  const focusKin = kinships.get(focus.id);
  const partnerKin = partner ? kinships.get(partner.id) : undefined;
  const focusFamily = familyNames.get(focus.familyId);

  const hasFather = parents.some((p) => p.role === "father");
  const hasMother = parents.some((p) => p.role === "mother");
  const canAddFather = parents.length < 2 && !hasFather;
  const canAddMother = parents.length < 2 && !hasMother;

  const self = data.people.find((p) => p.id === data.selfId);
  const showSelfGenderHint = Boolean(
    onQuickSetSelfGender &&
      self &&
      self.gender === "other" &&
      (self.partnerId || data.people.length > 1),
  );

  return (
    <div className="focus-view">
      {/* Top orientation bar: back history + quick return to self + generation context */}
      <div className="focus-topbar">
        <div className="focus-nav-actions">
          {canGoBack && (
            <button
              type="button"
              className="chip-action is-back"
              onClick={onGoBack}
            >
              <ArrowLeft size={14} />
              上一位
            </button>
          )}
          {!focusIsSelf ? (
            <button
              type="button"
              className="chip-action is-home"
              onClick={onGoHome}
            >
              <Compass size={14} />
              回到我
            </button>
          ) : (
            <span className="focus-anchor-tag">
              <Compass size={14} />
              以「我」为中心
            </span>
          )}
        </div>
        <span className="focus-gen-tag">
          {isFriend(focus) ? "朋友" : generationName(focus.generation)}
          {focusFamily ? ` · ${focusFamily}` : ""}
        </span>
      </div>

      {/* Gentle self-gender picker when unset so in-law kinship titles are accurate */}
      {showSelfGenderHint && (
        <div className="gender-hint-bar" role="region" aria-label="设置我的性别">
          <span>选择我的性别，姻亲称呼推算更准确：</span>
          <div className="gender-hint-actions">
            <button
              type="button"
              className="gender-hint-btn"
              onClick={() => onQuickSetSelfGender?.("male")}
            >
              男
            </button>
            <button
              type="button"
              className="gender-hint-btn"
              onClick={() => onQuickSetSelfGender?.("female")}
            >
              女
            </button>
          </div>
        </div>
      )}

      {/* New Year Quick-Callout Spotlight when inspecting any relative */}
      {!focusIsSelf && focusKin && (
        <section className="callout-spotlight" aria-label="称呼与关系">
          <div className="callout-spotlight-main">
            <span className="callout-spotlight-label">
              {focusKin.isInferred ? "推算称呼" : "我对 TA 的称呼"}
            </span>
            <strong className="callout-spotlight-title">
              {focusKin.primaryCallout || "暂未设置称呼"}
            </strong>
            {focusKin.summary && (
              <p className="callout-spotlight-summary">{focusKin.summary}</p>
            )}
          </div>
          {focusKin.steps.length > 0 && (
            <nav className="kinship-chain" aria-label="与我的关系路径">
              <button
                type="button"
                className="chain-node is-self"
                onClick={onGoHome}
              >
                我
              </button>
              {focusKin.steps.map((step) => (
                <span className="chain-segment" key={step.person.id}>
                  <span className="chain-arrow">
                    <em>{step.edgeLabel}</em>
                    <ChevronRight size={12} />
                  </span>
                  <button
                    type="button"
                    className={`chain-node ${step.person.id === focus.id ? "is-current" : ""}`}
                    onClick={() => onFocus(step.person.id)}
                  >
                    {personName(step.person, data.selfId)}
                  </button>
                </span>
              ))}
            </nav>
          )}
        </section>
      )}

      {/* Tier 1: Parents */}
      {!isFriend(focus) && (
        <section className="focus-tier" aria-label="父母">
          <div className="tier-header">
            <span className="tier-title">
              父母{parents.length > 0 ? ` · ${parents.length}` : ""}
            </span>
            {(canAddFather || canAddMother) && (
              <div className="tier-add-group">
                {canAddFather && (
                  <button
                    type="button"
                    className="tier-add"
                    onClick={() => onQuickAdd("father", focus)}
                  >
                    <Plus size={13} />
                    父亲
                  </button>
                )}
                {canAddMother && (
                  <button
                    type="button"
                    className="tier-add"
                    onClick={() => onQuickAdd("mother", focus)}
                  >
                    <Plus size={13} />
                    母亲
                  </button>
                )}
              </div>
            )}
          </div>
          {parents.length > 0 ? (
            <div className="parents-row">
              {parents.map(({ person, role }) => {
                const kin = kinships.get(person.id);
                return (
                  <button
                    type="button"
                    key={person.id}
                    className={`mini-person-card ${genderTone(person)}`}
                    onClick={() => onFocus(person.id)}
                  >
                    <Avatar person={person} size={40} shape="rounded" />
                    <div className="mini-person-meta">
                      <div className="mini-person-name-row">
                        <strong>{personName(person, data.selfId)}</strong>
                        <CalloutBadge
                          kinship={kin}
                          isSelf={person.id === data.selfId}
                        />
                      </div>
                      <small>
                        {role === "father"
                          ? "父亲"
                          : role === "mother"
                            ? "母亲"
                            : "家长"}
                        {person.deceased ? (
                          <>
                            {" · "}
                            <Memorial />
                          </>
                        ) : ageLabel(person) ? (
                          ` · ${ageLabel(person)}`
                        ) : null}
                      </small>
                    </div>
                    <ArrowUp size={14} className="jump-hint" />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="empty-parents-row">
              <button
                type="button"
                className="empty-slot-btn"
                onClick={() => onQuickAdd("father", focus)}
              >
                <Plus size={14} />
                添加父亲
              </button>
              <button
                type="button"
                className="empty-slot-btn"
                onClick={() => onQuickAdd("mother", focus)}
              >
                <Plus size={14} />
                添加母亲
              </button>
            </div>
          )}
          <div className="vertical-stem" aria-hidden="true" />
        </section>
      )}

      {/* Tier 2: Focus Core (+ Partner side-by-side) */}
      <section className="focus-tier focus-core-tier" aria-label="当前焦点人物">
        <div className={`couple-stage ${partner ? "has-partner" : ""}`}>
          <div className={`core-card ${genderTone(focus)}`}>
            <button
              type="button"
              className="core-card-main"
              onClick={() => onOpenProfile(focus)}
            >
              <Avatar person={focus} size={56} shape="rounded" />
              <div className="core-card-info">
                <div className="core-card-head">
                  <h2>{personName(focus, data.selfId)}</h2>
                  <CalloutBadge kinship={focusKin} isSelf={focusIsSelf} />
                </div>
                <p className="core-card-sub">
                  {focus.deceased ? (
                    <Memorial />
                  ) : ageLabel(focus) ? (
                    ageLabel(focus)
                  ) : (
                    generationName(focus.generation)
                  )}
                  {focus.occupation ? ` · ${focus.occupation}` : ""}
                  {focus.address ? ` · ${focus.address}` : ""}
                </p>
              </div>
              <span className="core-detail-pill">
                <Info size={14} />
                资料
              </span>
            </button>
          </div>

          {!isFriend(focus) && partner && (
            <>
              <span
                className="couple-link"
                title={graph.isExplicitPartner ? "伴侣" : "共同养育子女"}
                aria-hidden="true"
              >
                <Heart
                  size={14}
                  fill={graph.isExplicitPartner ? "currentColor" : "none"}
                />
              </span>
              <div className={`partner-card ${genderTone(partner)}`}>
                <button
                  type="button"
                  className="partner-card-main"
                  onClick={() => onFocus(partner.id)}
                >
                  <Avatar person={partner} size={46} shape="rounded" />
                  <div className="partner-card-info">
                    <div className="mini-person-name-row">
                      <strong>{personName(partner, data.selfId)}</strong>
                      <CalloutBadge
                        kinship={partnerKin}
                        isSelf={partner.id === data.selfId}
                      />
                    </div>
                    <small>
                      {graph.isExplicitPartner ? "伴侣" : "子女的另一位家长"}
                      {partner.deceased ? (
                        <>
                          {" · "}
                          <Memorial />
                        </>
                      ) : ageLabel(partner) ? (
                        ` · ${ageLabel(partner)}`
                      ) : null}
                    </small>
                  </div>
                  <ChevronRight size={15} className="jump-hint" />
                </button>
                {partnerParents.length > 0 && (
                  <button
                    type="button"
                    className="inlaw-jump"
                    onClick={() => onFocus(partnerParents[0].id)}
                  >
                    <ArrowUp size={12} />
                    看配偶父母（
                    {partnerParents
                      .map((p) => personName(p, data.selfId))
                      .join("、")}
                    ）
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Contextual Quick-Add Action Strip */}
        {!isFriend(focus) && (
          <div className="quick-add-strip" aria-label="快捷添加亲属">
            {!partner && (
              <button
                type="button"
                className="quick-add-btn"
                onClick={() => onQuickAdd("partner", focus)}
              >
                <Plus size={13} />
                伴侣
              </button>
            )}
            <button
              type="button"
              className="quick-add-btn"
              onClick={() => onQuickAdd("sibling", focus)}
            >
              <Plus size={13} />
              兄弟姐妹
            </button>
            <button
              type="button"
              className="quick-add-btn"
              onClick={() => onQuickAdd("child", focus)}
            >
              <Plus size={13} />
              子女
            </button>
          </div>
        )}
      </section>

      {/* Siblings Shelf (compact wrap chips, zero overflow) */}
      {siblings.length > 0 && (
        <section className="focus-shelf" aria-label="兄弟姐妹">
          <div className="tier-header">
            <span className="tier-title">
              {isFriend(focus)
                ? "关联家人"
                : `同辈兄弟姐妹 · ${siblings.length}`}
            </span>
          </div>
          <div className="sibling-chips">
            {siblings.map((sib) => {
              const kin = kinships.get(sib.id);
              return (
                <button
                  type="button"
                  key={sib.id}
                  className={`sibling-chip ${genderTone(sib)}`}
                  onClick={() => onFocus(sib.id)}
                >
                  <Avatar person={sib} size={30} shape="rounded" />
                  <span className="sibling-chip-text">
                    <strong>{personName(sib, data.selfId)}</strong>
                    {sib.id === data.selfId ? (
                      <em>我</em>
                    ) : kin?.primaryCallout ? (
                      <em>{kin.primaryCallout}</em>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Tier 3: Children Grid */}
      {!isFriend(focus) && (
        <section className="focus-tier" aria-label="子女">
          <div className="vertical-stem" aria-hidden="true" />
          <div className="tier-header">
            <span className="tier-title">
              子女{children.length > 0 ? ` · ${children.length}` : ""}
            </span>
            <button
              type="button"
              className="tier-add"
              onClick={() => onQuickAdd("child", focus)}
            >
              <Plus size={13} />
              添加子女
            </button>
          </div>
          {children.length > 0 ? (
            <div className="children-grid">
              {children.map((unit) => {
                const kin = kinships.get(unit.person.id);
                const pKin = unit.partner
                  ? kinships.get(unit.partner.id)
                  : undefined;
                return (
                  <button
                    type="button"
                    key={unit.person.id}
                    className={`child-card ${genderTone(unit.person)}`}
                    onClick={() => onFocus(unit.person.id)}
                  >
                    <div className="child-card-top">
                      <Avatar person={unit.person} size={40} shape="rounded" />
                      <div className="child-card-meta">
                        <div className="mini-person-name-row">
                          <strong>
                            {personName(unit.person, data.selfId)}
                          </strong>
                          <CalloutBadge
                            kinship={kin}
                            isSelf={unit.person.id === data.selfId}
                          />
                        </div>
                        <small>
                          {unit.person.deceased ? (
                            <Memorial />
                          ) : (
                            ageLabel(unit.person) ||
                            generationName(unit.person.generation)
                          )}
                        </small>
                      </div>
                    </div>
                    {(unit.partner || unit.childrenCount > 0) && (
                      <div className="child-card-foot">
                        {unit.partner && (
                          <span className="child-partner-tag">
                            <Heart size={11} />
                            {personName(unit.partner, data.selfId)}
                            {pKin?.primaryCallout
                              ? ` · ${pKin.primaryCallout}`
                              : ""}
                          </span>
                        )}
                        {unit.childrenCount > 0 && (
                          <span className="child-next-tag">
                            <Users size={11} />
                            {unit.childrenCount} 子女
                            <ChevronRight size={12} />
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              className="empty-slot-btn"
              onClick={() => onQuickAdd("child", focus)}
            >
              <Plus size={14} />
              记录 {personName(focus, data.selfId)} 的子女
            </button>
          )}
        </section>
      )}

      {/* Friends attached to focus (only shown if any exist) */}
      {friends.length > 0 && (
        <section className="focus-shelf" aria-label="关联朋友">
          <div className="tier-header">
            <span className="tier-title">关联朋友 · {friends.length}</span>
          </div>
          <div className="sibling-chips">
            {friends.map((friend) => (
              <button
                type="button"
                key={friend.id}
                className="sibling-chip tone-neutral"
                onClick={() => onOpenProfile(friend)}
              >
                <Avatar person={friend} size={30} shape="rounded" />
                <span className="sibling-chip-text">
                  <strong>{personName(friend, data.selfId)}</strong>
                  <em>{friend.relation || "朋友"}</em>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
