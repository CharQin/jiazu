import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Compass,
  GripVertical,
  Heart,
  RotateCcw,
} from "lucide-react";
import { Avatar } from "./Avatar";
import { Memorial } from "./Memorial";
import { buildClanOutline } from "./clanOutline";
import type { ClanTreeNode } from "./clanOutline";
import { hasCustomFamilyOrder } from "./familyOrder";
import type { KinshipResolution } from "./kinshipTitle";
import { ageLabel, branchInfo, personName } from "./model";
import type { Branch, FamilyData, Person } from "./model";

const branchTabs: { id: Branch | "all"; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "father", label: "爸爸这边" },
  { id: "mother", label: "妈妈这边" },
  { id: "home", label: "我的小家" },
];

const LONG_PRESS_MS = 380;
const MOVE_CANCEL_PX = 8;

interface ActiveDrag {
  groupKey: string;
  draggedPrimaryId: string;
  orderedPrimaryIds: string[];
  initialPrimaryIds: string[];
  pointerId: number;
  startY: number;
  offsetY: number;
}

function collectExpandableIds(nodes: readonly ClanTreeNode[]): string[] {
  const ids: string[] = [];
  for (const node of nodes) {
    if (node.children.length > 0 || node.linkedChildren.length > 0) {
      ids.push(node.id);
      ids.push(...collectExpandableIds(node.children));
    }
  }
  return ids;
}

function collectDefaultCollapsedIds(
  nodes: readonly ClanTreeNode[],
  depth = 0,
): string[] {
  const ids: string[] = [];
  for (const node of nodes) {
    if (node.children.length > 0 || node.linkedChildren.length > 0) {
      if (depth >= 2) ids.push(node.id);
      ids.push(...collectDefaultCollapsedIds(node.children, depth + 1));
    }
  }
  return ids;
}

function findAncestorNodeIds(
  nodes: readonly ClanTreeNode[],
  targetPersonId: string,
  ancestors: string[] = [],
): string[] | null {
  for (const node of nodes) {
    if (
      node.primary.id === targetPersonId ||
      node.partner?.id === targetPersonId
    ) {
      return ancestors;
    }
    const found = findAncestorNodeIds(node.children, targetPersonId, [
      ...ancestors,
      node.id,
    ]);
    if (found) return found;
  }
  return null;
}

function orderNodesByDrag(
  nodes: readonly ClanTreeNode[],
  groupKey: string,
  drag: ActiveDrag | null,
): readonly ClanTreeNode[] {
  if (!drag || drag.groupKey !== groupKey) return nodes;
  const byPrimary = new Map(nodes.map((n) => [n.primary.id, n]));
  const ordered = drag.orderedPrimaryIds
    .map((id) => byPrimary.get(id))
    .filter((n): n is ClanTreeNode => Boolean(n));
  return ordered.length === nodes.length ? ordered : nodes;
}

function TreeRow({
  node,
  groupKey,
  siblingPrimaryIds,
  data,
  kinships,
  focusId,
  collapsed,
  drag,
  clickSuppressedRef,
  onRowPointerDown,
  onRowPointerMove,
  onRowPointerUp,
  onToggle,
  onFocus,
  onOpenProfile,
}: {
  node: ClanTreeNode;
  groupKey: string;
  siblingPrimaryIds: readonly string[];
  data: FamilyData;
  kinships: ReadonlyMap<string, KinshipResolution>;
  focusId: string;
  collapsed: ReadonlySet<string>;
  drag: ActiveDrag | null;
  clickSuppressedRef: React.RefObject<number>;
  onRowPointerDown: (
    e: ReactPointerEvent<HTMLLIElement>,
    groupKey: string,
    primaryId: string,
    siblingPrimaryIds: readonly string[],
  ) => void;
  onRowPointerMove: (e: ReactPointerEvent<HTMLLIElement>) => void;
  onRowPointerUp: (e: ReactPointerEvent<HTMLLIElement>) => void;
  onToggle: (id: string) => void;
  onFocus: (personId: string) => void;
  onOpenProfile: (person: Person) => void;
}) {
  const hasChildren =
    node.children.length > 0 || node.linkedChildren.length > 0;
  const isCollapsed = collapsed.has(node.id);
  const pKin = kinships.get(node.primary.id);
  const sKin = node.partner ? kinships.get(node.partner.id) : undefined;
  const isFocused =
    node.primary.id === focusId || node.partner?.id === focusId;
  const descendantCount = node.totalPeople - (node.partner ? 2 : 1);
  const canDrag = siblingPrimaryIds.length >= 2;
  const isDragged =
    drag?.groupKey === groupKey && drag.draggedPrimaryId === node.primary.id;
  const isSameDragGroup = drag?.groupKey === groupKey;

  const childGroupKey = `children:${node.id}`;
  const orderedChildren = orderNodesByDrag(node.children, childGroupKey, drag);
  const childPrimaryIds = orderedChildren.map((c) => c.primary.id);

  function guarded(action: () => void) {
    if (Date.now() < clickSuppressedRef.current) return;
    action();
  }

  return (
    <li
      className={`clan-node ${isDragged ? "is-dragging" : ""} ${isSameDragGroup && !isDragged ? "is-drag-peer" : ""}`}
      data-drag-group={groupKey}
      data-primary-id={node.primary.id}
      style={
        isDragged
          ? { transform: `translateY(${Math.max(-28, Math.min(28, drag.offsetY))}px)` }
          : undefined
      }
      onPointerDown={(e) => {
        if (canDrag)
          onRowPointerDown(e, groupKey, node.primary.id, siblingPrimaryIds);
      }}
      onPointerMove={onRowPointerMove}
      onPointerUp={onRowPointerUp}
      onPointerCancel={onRowPointerUp}
    >
      <div
        className={`clan-row ${isFocused ? "is-focused" : ""} ${isDragged ? "is-dragging-row" : ""}`}
      >
        {hasChildren ? (
          <button
            type="button"
            className="clan-toggle"
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? "展开后代" : "折叠后代"}
            onClick={() => guarded(() => onToggle(node.id))}
          >
            {isCollapsed ? (
              <ChevronRight size={15} />
            ) : (
              <ChevronDown size={15} />
            )}
          </button>
        ) : (
          <span className="clan-leaf-dot" aria-hidden="true" />
        )}

        <div className="clan-members">
          <button
            type="button"
            className={`clan-person ${node.primary.deceased ? "is-deceased" : ""}`}
            onClick={() => guarded(() => onOpenProfile(node.primary))}
          >
            <Avatar person={node.primary} size={34} shape="rounded" />
            <span className="clan-person-text">
              <strong>{personName(node.primary, data.selfId)}</strong>
              {node.primary.id === data.selfId ? (
                <em className="callout-pill is-self">我</em>
              ) : pKin?.primaryCallout ? (
                <em
                  className={`callout-pill ${pKin.isInferred ? "is-inferred" : ""}`}
                >
                  {pKin.primaryCallout}
                </em>
              ) : null}
              {node.primary.deceased ? (
                <small>
                  <Memorial />
                </small>
              ) : ageLabel(node.primary) ? (
                <small>{ageLabel(node.primary)}</small>
              ) : null}
            </span>
          </button>

          {node.partner && (
            <>
              <span className="clan-couple-heart" aria-hidden="true">
                <Heart
                  size={12}
                  fill={node.isExplicitPartner ? "currentColor" : "none"}
                />
              </span>
              <button
                type="button"
                className={`clan-person ${node.partner.deceased ? "is-deceased" : ""}`}
                onClick={() => guarded(() => onOpenProfile(node.partner!))}
              >
                <Avatar person={node.partner} size={34} shape="rounded" />
                <span className="clan-person-text">
                  <strong>{personName(node.partner, data.selfId)}</strong>
                  {node.partner.id === data.selfId ? (
                    <em className="callout-pill is-self">我</em>
                  ) : sKin?.primaryCallout ? (
                    <em
                      className={`callout-pill ${sKin.isInferred ? "is-inferred" : ""}`}
                    >
                      {sKin.primaryCallout}
                    </em>
                  ) : null}
                </span>
              </button>
            </>
          )}
        </div>

        <div className="clan-row-end">
          {isCollapsed && descendantCount > 0 && (
            <button
              type="button"
              className="clan-count-pill"
              onClick={() => guarded(() => onToggle(node.id))}
            >
              +{descendantCount}人
            </button>
          )}
          {canDrag && (
            <span
              className="clan-drag-grip"
              title="长按上下拖动调整同家庭顺序"
              aria-hidden="true"
            >
              <GripVertical size={14} />
            </span>
          )}
          <button
            type="button"
            className="clan-focus-btn"
            aria-label={`以${personName(node.primary, data.selfId)}为中心查看`}
            title="以 TA 为中心查看"
            onClick={() => guarded(() => onFocus(node.primary.id))}
          >
            <Compass size={15} />
          </button>
        </div>
      </div>

      {hasChildren && !isCollapsed && (
        <ul
          className={`clan-children ${drag?.groupKey === childGroupKey ? "is-drag-active-list" : ""}`}
        >
          {orderedChildren.map((child) => (
            <TreeRow
              key={child.id}
              node={child}
              groupKey={childGroupKey}
              siblingPrimaryIds={childPrimaryIds}
              data={data}
              kinships={kinships}
              focusId={focusId}
              collapsed={collapsed}
              drag={drag}
              clickSuppressedRef={clickSuppressedRef}
              onRowPointerDown={onRowPointerDown}
              onRowPointerMove={onRowPointerMove}
              onRowPointerUp={onRowPointerUp}
              onToggle={onToggle}
              onFocus={onFocus}
              onOpenProfile={onOpenProfile}
            />
          ))}
          {node.linkedChildren.map((linked) => {
            const lKin = kinships.get(linked.id);
            return (
              <li className="clan-node" key={`ref-${linked.id}`}>
                <button
                  type="button"
                  className="clan-cross-ref"
                  onClick={() => guarded(() => onFocus(linked.id))}
                >
                  <ArrowUpRight size={13} />
                  <span>
                    {personName(linked, data.selfId)}
                    {lKin?.primaryCallout ? `（${lKin.primaryCallout}）` : ""}
                  </span>
                  <small>已在另一支展示 · 点击聚焦</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export function ClanTreeView({
  data,
  filter,
  onFilterChange,
  kinships,
  focusId,
  onFocus,
  onOpenProfile,
  onReorderFamily,
  onResetOrder,
}: {
  data: FamilyData;
  filter: Branch | "all";
  onFilterChange: (branch: Branch | "all") => void;
  kinships: ReadonlyMap<string, KinshipResolution>;
  focusId: string;
  onFocus: (personId: string) => void;
  onOpenProfile: (person: Person) => void;
  onReorderFamily: (orderedPrimaryIds: string[]) => void;
  onResetOrder: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const outline = useMemo(
    () => buildClanOutline(data, filter),
    [data, filter],
  );
  const expandableIds = useMemo(
    () => collectExpandableIds(outline.roots),
    [outline.roots],
  );
  const customOrderActive = useMemo(
    () => hasCustomFamilyOrder(data.people),
    [data.people],
  );

  // For large clans (> 40 relatives), fold deeper descendant branches (>= depth 2)
  // initially while keeping the path to the currently focused person expanded.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    if (outline.totalRelatives <= 40) return new Set();
    const initial = new Set(collectDefaultCollapsedIds(outline.roots));
    const ancestors = findAncestorNodeIds(outline.roots, focusId) ?? [];
    for (const id of ancestors) initial.delete(id);
    return initial;
  });

  // Scroll the focused member row into view gently when opening/switching focus
  useEffect(() => {
    if (!focusId) return;
    const frame = requestAnimationFrame(() => {
      const target = containerRef.current?.querySelector(".clan-row.is-focused");
      if (target instanceof HTMLElement) {
        target.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusId, outline.roots]);

  // Long-press vertical drag-to-reorder within a family
  const [drag, setDrag] = useState<ActiveDrag | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const clickSuppressedRef = useRef(0);
  const pressTimerRef = useRef<number | null>(null);
  const pendingPressRef = useRef<{
    groupKey: string;
    primaryId: string;
    siblingPrimaryIds: string[];
    pointerId: number;
    startX: number;
    startY: number;
    targetEl: HTMLLIElement;
  } | null>(null);

  function clearPendingPress() {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pendingPressRef.current = null;
  }

  useEffect(() => clearPendingPress, []);

  function handleRowPointerDown(
    e: ReactPointerEvent<HTMLLIElement>,
    groupKey: string,
    primaryId: string,
    siblingPrimaryIds: readonly string[],
  ) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Let inner nested child <li> handle its own long-press without bubbling to parent!
    e.stopPropagation();
    clearPendingPress();
    const targetEl = e.currentTarget;
    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    pendingPressRef.current = {
      groupKey,
      primaryId,
      siblingPrimaryIds: [...siblingPrimaryIds],
      pointerId,
      startX,
      startY,
      targetEl,
    };
    pressTimerRef.current = window.setTimeout(() => {
      const pending = pendingPressRef.current;
      if (!pending) return;
      pressTimerRef.current = null;
      pendingPressRef.current = null;
      try {
        pending.targetEl.setPointerCapture(pending.pointerId);
      } catch {
        /* Ignore if pointer already released. */
      }
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(18);
        } catch {
          /* Ignore unsupported vibrate calls. */
        }
      }
      const nextDrag: ActiveDrag = {
        groupKey: pending.groupKey,
        draggedPrimaryId: pending.primaryId,
        orderedPrimaryIds: [...pending.siblingPrimaryIds],
        initialPrimaryIds: [...pending.siblingPrimaryIds],
        pointerId: pending.pointerId,
        startY: pending.startY,
        offsetY: 0,
      };
      dragRef.current = nextDrag;
      setDrag(nextDrag);
    }, LONG_PRESS_MS);
  }

  function handleRowPointerMove(e: ReactPointerEvent<HTMLLIElement>) {
    const pending = pendingPressRef.current;
    if (pending && pending.pointerId === e.pointerId) {
      const dist = Math.hypot(
        e.clientX - pending.startX,
        e.clientY - pending.startY,
      );
      if (dist > MOVE_CANCEL_PX) {
        clearPendingPress();
      }
      return;
    }

    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    const listEl = e.currentTarget.parentElement;
    if (!listEl) return;

    const peerItems = [
      ...listEl.querySelectorAll<HTMLLIElement>(
        `:scope > li[data-drag-group="${CSS.escape(active.groupKey)}"]`,
      ),
    ];
    const currentIndex = active.orderedPrimaryIds.indexOf(
      active.draggedPrimaryId,
    );
    let targetIndex = currentIndex;

    for (let i = 0; i < peerItems.length; i++) {
      const el = peerItems[i];
      const pid = el.dataset.primaryId;
      if (!pid || pid === active.draggedPrimaryId) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (i < currentIndex && e.clientY < midY) {
        targetIndex = i;
        break;
      }
      if (i > currentIndex && e.clientY > midY) {
        targetIndex = i;
      }
    }

    let nextOrder = active.orderedPrimaryIds;
    let nextStartY = active.startY;
    if (targetIndex !== currentIndex && targetIndex >= 0) {
      nextOrder = [...active.orderedPrimaryIds];
      const [moved] = nextOrder.splice(currentIndex, 1);
      nextOrder.splice(targetIndex, 0, moved);
      nextStartY = e.clientY;
    }

    const updated: ActiveDrag = {
      ...active,
      orderedPrimaryIds: nextOrder,
      startY: nextStartY,
      offsetY: e.clientY - nextStartY,
    };
    dragRef.current = updated;
    setDrag(updated);
  }

  function handleRowPointerUp(e: ReactPointerEvent<HTMLLIElement>) {
    if (pendingPressRef.current?.pointerId === e.pointerId) {
      clearPendingPress();
    }
    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* Ignore */
      }
    }
    clickSuppressedRef.current = Date.now() + 300;
    const changed =
      active.orderedPrimaryIds.join("|") !== active.initialPrimaryIds.join("|");
    const finalOrder = active.orderedPrimaryIds;
    dragRef.current = null;
    setDrag(null);
    if (changed) {
      onReorderFamily(finalOrder);
    }
  }

  const allCollapsed =
    expandableIds.length > 0 &&
    expandableIds.every((id) => collapsed.has(id));

  function toggleNode(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allCollapsed) setCollapsed(new Set());
    else setCollapsed(new Set(expandableIds));
  }

  const groupedRoots = useMemo(() => {
    if (filter !== "all") return [{ branch: filter, roots: outline.roots }];
    const map = new Map<Branch, ClanTreeNode[]>();
    for (const root of outline.roots) {
      const list = map.get(root.branch);
      if (list) list.push(root);
      else map.set(root.branch, [root]);
    }
    return (["father", "mother", "home", "other"] as Branch[])
      .filter((b) => map.has(b))
      .map((branch) => ({ branch, roots: map.get(branch)! }));
  }, [filter, outline.roots]);

  return (
    <div className="clan-view" ref={containerRef}>
      <div className="clan-toolbar">
        <div className="branch-pills" role="group" aria-label="按支系筛选">
          {branchTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`branch-pill ${filter === tab.id ? "active" : ""} branch-${tab.id}`}
              aria-pressed={filter === tab.id}
              onClick={() => onFilterChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="clan-toolbar-actions">
          {customOrderActive && (
            <button
              type="button"
              className="collapse-all-btn"
              onClick={onResetOrder}
              title="恢复按出生年龄自动排序"
            >
              <RotateCcw size={13} />
              默认排序
            </button>
          )}
          {expandableIds.length > 0 && (
            <button
              type="button"
              className="collapse-all-btn"
              onClick={toggleAll}
            >
              {allCollapsed ? (
                <>
                  <ChevronsUpDown size={14} />
                  展开全部
                </>
              ) : (
                <>
                  <ChevronsDownUp size={14} />
                  全部折叠
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {drag ? (
        <div className="clan-drag-banner" role="status">
          <GripVertical size={15} />
          正在调整顺序：上下拖动到目标位置后松手保存
        </div>
      ) : (
        outline.totalRelatives > 1 && (
          <p className="clan-drag-hint">
            长按成员行约半秒后上下拖动，可调整同一家庭内的排列顺序
          </p>
        )
      )}

      {outline.roots.length === 0 ? (
        <div className="clan-empty">
          <p>当前支系还没有记录家人。</p>
        </div>
      ) : (
        <div className="clan-groups">
          {groupedRoots.map(({ branch, roots }) => {
            const rootGroupKey = `roots:${branch}`;
            const orderedRoots = orderNodesByDrag(roots, rootGroupKey, drag);
            const rootPrimaryIds = orderedRoots.map((r) => r.primary.id);
            return (
              <section
                key={branch}
                className={`clan-group clan-branch-${branch}`}
              >
                <header className="clan-group-header">
                  <span className={`branch-dot dot-${branch}`} />
                  <h3>{branchInfo[branch].label}</h3>
                  <small>
                    {roots.reduce((sum, r) => sum + r.totalPeople, 0)} 人
                  </small>
                </header>
                <ul
                  className={`clan-tree ${drag?.groupKey === rootGroupKey ? "is-drag-active-list" : ""}`}
                >
                  {orderedRoots.map((root) => (
                    <TreeRow
                      key={root.id}
                      node={root}
                      groupKey={rootGroupKey}
                      siblingPrimaryIds={rootPrimaryIds}
                      data={data}
                      kinships={kinships}
                      focusId={focusId}
                      collapsed={collapsed}
                      drag={drag}
                      clickSuppressedRef={clickSuppressedRef}
                      onRowPointerDown={handleRowPointerDown}
                      onRowPointerMove={handleRowPointerMove}
                      onRowPointerUp={handleRowPointerUp}
                      onToggle={toggleNode}
                      onFocus={onFocus}
                      onOpenProfile={onOpenProfile}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {outline.friends.length > 0 && (
        <section className="clan-group clan-branch-other">
          <header className="clan-group-header">
            <span className="branch-dot dot-other" />
            <h3>朋友</h3>
            <small>{outline.friends.length} 人</small>
          </header>
          <div className="sibling-chips">
            {outline.friends.map((friend) => (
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
