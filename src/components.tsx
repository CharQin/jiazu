import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import {
  Cake,
  ChevronRight,
  Compass,
  Database,
  Heart,
  Home,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Trash2,
  UserRoundPlus,
  X,
} from "lucide-react";
import { Avatar } from "./Avatar";
import { Memorial } from "./Memorial";
import { generationName } from "./generations";
import { deriveBranches, parentRoles } from "./kinship";
import type { KinshipResolution } from "./kinshipTitle";
import {
  ageLabel,
  branchInfo,
  familyName,
  isFriend,
  maritalStatusInfo,
  personName,
  visibleFamilyMembers,
} from "./model";
import type { FamilyData, Person } from "./model";
import type { QuickAddKind } from "./FocusView";
import { useLunarBirthday } from "./useLunarBirthday";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? "brand-compact" : ""}`}>
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 36 36" fill="none">
          <rect
            width="36"
            height="36"
            rx="10"
            fill="currentColor"
            fillOpacity="0.1"
          />
          <circle cx="18" cy="11" r="3.5" fill="currentColor" />
          <circle
            cx="10.5"
            cy="24"
            r="3"
            fill="currentColor"
            fillOpacity="0.72"
          />
          <circle
            cx="25.5"
            cy="24"
            r="3"
            fill="currentColor"
            fillOpacity="0.72"
          />
          <path
            d="M18 14.5V19M18 19H10.5V21M18 19H25.5V21"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="brand-text">
        <strong>家族</strong>
        {!compact && <small>亲属称呼与关系速查</small>}
      </span>
    </div>
  );
}

/**
 * Native <dialog> modal sheet following Modern Web Guidance:
 * uses showModal(), native top-layer, Escape handling (delegated to onClose so
 * dirty-form guards work consistently), closedby with fallback, and
 * visualViewport IME scrolling for Android WebView.
 */
export function Sheet({
  title,
  onClose,
  children,
  wide = false,
  dismissOnBackdrop = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  dismissOnBackdrop?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }

    const handleClose = () => {
      // Ignore stale async `close` events queued by a prior effect cleanup (e.g. React StrictMode).
      if (dialog.open) return;
      closeRef.current();
    };
    const handleCancel = (e: Event) => {
      e.preventDefault();
      closeRef.current();
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);

    // Fallback light-dismiss when native `closedby` is unsupported.
    let cleanupLightDismiss: (() => void) | undefined;
    if (dismissOnBackdrop && !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) closeRef.current();
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
      cleanupLightDismiss = () => {
        dialog.removeEventListener("pointerdown", onDown);
        dialog.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      cleanupLightDismiss?.();
      if (dialog.open) dialog.close();
    };
  }, [dismissOnBackdrop]);

  // Keep focused form fields visible above Android IME keyboard
  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = bodyRef.current;
    if (!dialog || !scroller) return;
    const viewport = window.visualViewport;
    let frame = 0;

    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const height = viewport?.height ?? window.innerHeight;
        dialog!.style.setProperty("--sheet-viewport-height", `${height}px`);
        const active = document.activeElement;
        if (
          !(active instanceof HTMLElement) ||
          !scroller!.contains(active) ||
          !active.matches("input:not([type=file]), textarea, select")
        )
          return;
        active.scrollIntoView({ block: "center", behavior: "instant" });
      });
    }

    update();
    viewport?.addEventListener("resize", update);
    scroller.addEventListener("focusin", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", update);
      scroller.removeEventListener("focusin", update);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={`sheet-dialog ${wide ? "sheet-wide" : ""}`}
      aria-labelledby={titleId}
      {...({ closedby: dismissOnBackdrop ? "any" : "closerequest" } as Record<
        string,
        string
      >)}
    >
      <div className="sheet-surface">
        <header className="sheet-header">
          <h1 id={titleId} className="sheet-title">
            {title}
          </h1>
          <button
            type="button"
            className="icon-button"
            aria-label="关闭面板"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <div className="sheet-body" ref={bodyRef}>
          {children}
        </div>
      </div>
    </dialog>
  );
}

export function Empty({
  icon,
  title,
  text,
  action,
  actionLabel,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: () => void;
  actionLabel?: string;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action && actionLabel && (
        <button type="button" className="button primary" onClick={action}>
          <Plus size={16} />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Confirmation({
  text,
  label,
  danger,
  onCancel,
  onConfirm,
}: {
  text: string;
  label: string;
  danger: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="confirm-body">
      <span className={`confirm-icon ${danger ? "danger" : ""}`}>
        {danger ? <Trash2 size={24} /> : <Database size={24} />}
      </span>
      <p>{text}</p>
      <div className="form-actions">
        <button
          type="button"
          className="button secondary"
          autoFocus
          onClick={onCancel}
        >
          取消
        </button>
        <button
          type="button"
          className={`button ${danger ? "danger-button" : "primary"}`}
          onClick={onConfirm}
        >
          {label}
        </button>
      </div>
    </div>
  );
}

export function Profile({
  person,
  data,
  kinships,
  onEdit,
  onFocus,
  onSelect,
  onQuickAdd,
  onDelete,
  onFriend,
}: {
  person: Person;
  data: FamilyData;
  kinships: ReadonlyMap<string, KinshipResolution>;
  onEdit: () => void;
  onFocus: () => void;
  onSelect: (p: Person) => void;
  onQuickAdd: (kind: QuickAddKind, anchor: Person) => void;
  onDelete?: () => void;
  onFriend: () => void;
}) {
  const family = data.families.find((f) => f.id === person.familyId);
  const years = ageLabel(person);
  const kin = kinships.get(person.id);
  const host = data.people.find((p) => p.id === person.friendOfId);
  const birth = person.birthdayParts;
  const birthdayLabel = person.birthday
    ? person.birthday.replaceAll("-", ".")
    : birth
      ? `${birth.year ? `${birth.year}年` : ""}${birth.month ? `${birth.month}月` : ""}${birth.day ? `${birth.day}日` : ""}`
      : "";
  const lunarText = useLunarBirthday(person.birthday);
  const visible = visibleFamilyMembers(data);
  const relatives = visible.filter(
    (p) => p.familyId === person.familyId && !isFriend(p),
  );
  const roles = parentRoles(
    person,
    visible.filter((p) => !isFriend(p)),
  );
  const canAddFather = person.parentIds.length < 2 && !roles.father;
  const canAddMother = person.parentIds.length < 2 && !roles.mother;
  const hasPartner = Boolean(person.partnerId);
  const isSelf = person.id === data.selfId;

  const hasDetails = Boolean(
    person.maritalStatus ||
      birthdayLabel ||
      person.address ||
      person.phone ||
      person.occupation,
  );

  return (
    <div className="profile-content">
      {/* Identity Header */}
      <div className="profile-hero">
        <Avatar person={person} size={68} shape="rounded" />
        <div className="profile-hero-info">
          <div className="profile-name-line">
            <h2>{personName(person, data.selfId)}</h2>
            {person.gender === "male" && (
              <span className="gender-tag is-male" aria-label="男">
                男
              </span>
            )}
            {person.gender === "female" && (
              <span className="gender-tag is-female" aria-label="女">
                女
              </span>
            )}
          </div>
          {!isSelf && kin?.primaryCallout && (
            <div className="profile-callout-row">
              <span
                className={`callout-pill is-large ${kin.isInferred ? "is-inferred" : ""}`}
              >
                {kin.isInferred ? "推算：" : "叫 "}
                {kin.primaryCallout}
              </span>
            </div>
          )}
          <p className="profile-subline">
            {person.deceased ? <Memorial /> : years || "年龄未填"}
            {" · "}
            {isFriend(person) ? "朋友" : generationName(person.generation)}
            {family && !isFriend(person) && familyName(family, data.people)
              ? ` · ${familyName(family, data.people)}`
              : ""}
          </p>
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="profile-actions-bar">
        <button type="button" className="button primary" onClick={onFocus}>
          <Compass size={16} />
          以 TA 为中心看关系
        </button>
        <button type="button" className="button secondary" onClick={onEdit}>
          <Pencil size={15} />
          编辑资料
        </button>
      </div>

      {/* Kinship Path Explanation */}
      {!isSelf && (
        <section className="profile-block">
          <h3>怎么连上的</h3>
          {isFriend(person) ? (
            <p className="small-muted">
              {kin?.summary ||
                (host
                  ? `${personName(host, data.selfId)}的朋友`
                  : "暂未关联家人")}
            </p>
          ) : kin && kin.steps.length > 0 ? (
            <>
              {kin.summary && (
                <p className="profile-kin-summary">{kin.summary}</p>
              )}
              <div className="kinship-chain">
                <button
                  type="button"
                  className="chain-node is-self"
                  onClick={() => {
                    const self = data.people.find((p) => p.id === data.selfId);
                    if (self) onSelect(self);
                  }}
                >
                  我
                </button>
                {kin.steps.map((step) => (
                  <span className="chain-segment" key={step.person.id}>
                    <span className="chain-arrow">
                      <em>{step.edgeLabel}</em>
                      <ChevronRight size={12} />
                    </span>
                    <button
                      type="button"
                      className={`chain-node ${step.person.id === person.id ? "is-current" : ""}`}
                      onClick={() => onSelect(step.person)}
                    >
                      {personName(step.person, data.selfId)}
                    </button>
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="small-muted">
              暂未与「我」建立连线，点击上方“编辑资料”关联父母、伴侣或兄弟姐妹即可自动理清称呼。
            </p>
          )}
        </section>
      )}

      {/* Quick Add Relatives */}
      {!isFriend(person) && (
        <section className="profile-block">
          <h3>快捷添加亲属</h3>
          <div className="quick-add-strip is-left">
            {canAddFather && (
              <button
                type="button"
                className="quick-add-btn"
                onClick={() => onQuickAdd("father", person)}
              >
                <Plus size={13} />
                父亲
              </button>
            )}
            {canAddMother && (
              <button
                type="button"
                className="quick-add-btn"
                onClick={() => onQuickAdd("mother", person)}
              >
                <Plus size={13} />
                母亲
              </button>
            )}
            {!hasPartner && (
              <button
                type="button"
                className="quick-add-btn"
                onClick={() => onQuickAdd("partner", person)}
              >
                <Plus size={13} />
                伴侣
              </button>
            )}
            <button
              type="button"
              className="quick-add-btn"
              onClick={() => onQuickAdd("sibling", person)}
            >
              <Plus size={13} />
              兄弟姐妹
            </button>
            <button
              type="button"
              className="quick-add-btn"
              onClick={() => onQuickAdd("child", person)}
            >
              <Plus size={13} />
              子女
            </button>
            <button
              type="button"
              className="quick-add-btn"
              onClick={onFriend}
            >
              <UserRoundPlus size={13} />
              朋友
            </button>
          </div>
        </section>
      )}

      {/* Household Members */}
      {!isFriend(person) && family && relatives.length > 1 && (
        <section className="profile-block">
          <h3>
            <span>
              <Home size={14} />{" "}
              {familyName(family, data.people) || "同家庭成员"}
            </span>
            <small>
              {[...(deriveBranches(data).get(person.id) ?? [])]
                .map((b) => branchInfo[b].label)
                .join(" / ")}
            </small>
          </h3>
          <div className="sibling-chips">
            {relatives
              .filter((p) => p.id !== person.id)
              .map((member) => {
                const mKin = kinships.get(member.id);
                return (
                  <button
                    type="button"
                    key={member.id}
                    className="sibling-chip tone-neutral"
                    onClick={() => onSelect(member)}
                  >
                    <Avatar person={member} size={28} shape="rounded" />
                    <span className="sibling-chip-text">
                      <strong>{personName(member, data.selfId)}</strong>
                      {member.id === data.selfId ? (
                        <em>我</em>
                      ) : mKin?.primaryCallout ? (
                        <em>{mKin.primaryCallout}</em>
                      ) : null}
                    </span>
                  </button>
                );
              })}
          </div>
        </section>
      )}

      {/* Personal Details (only filled ones!) */}
      {hasDetails && (
        <section className="profile-block">
          <h3>基本资料</h3>
          <dl className="profile-dl">
            {person.phone && (
              <div>
                <dt>
                  <Phone size={14} />
                  电话
                </dt>
                <dd>
                  <a className="phone-link" href={`tel:${person.phone}`}>
                    {person.phone}
                  </a>
                </dd>
              </div>
            )}
            {person.address && (
              <div>
                <dt>
                  <MapPin size={14} />
                  住址
                </dt>
                <dd>{person.address}</dd>
              </div>
            )}
            {birthdayLabel && (
              <div>
                <dt>
                  <Cake size={14} />
                  生日
                </dt>
                <dd>
                  {birthdayLabel}
                  {person.birthday && lunarText && (
                    <small> · 农历 {lunarText}</small>
                  )}
                </dd>
              </div>
            )}
            {person.occupation && (
              <div>
                <dt>职业</dt>
                <dd>{person.occupation}</dd>
              </div>
            )}
            {person.maritalStatus && (
              <div>
                <dt>
                  <Heart size={14} />
                  婚姻
                </dt>
                <dd>{maritalStatusInfo[person.maritalStatus]}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {person.tags.length > 0 && (
        <section className="profile-block">
          <h3>特征标签</h3>
          <div className="tag-list">
            {person.tags.map((t) => (
              <span key={t} className="tag-chip">
                {t}
              </span>
            ))}
          </div>
        </section>
      )}

      {person.note && (
        <section className="profile-block">
          <h3>备注</h3>
          <p className="profile-note">{person.note}</p>
        </section>
      )}

      {onDelete && (
        <div className="profile-danger-zone">
          <button type="button" className="delete-link" onClick={onDelete}>
            <Trash2 size={14} />
            删除{isFriend(person) ? "朋友" : "这位家人"}
          </button>
        </div>
      )}
    </div>
  );
}
