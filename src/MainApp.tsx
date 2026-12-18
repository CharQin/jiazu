import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Calculator as CalculatorIcon,
  CheckCheck,
  ChevronRight,
  Compass,
  Database,
  GitFork,
  ListTree,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sprout,
  Users,
  X,
} from "lucide-react";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { version } from "../package.json";
import { Avatar } from "./Avatar";
import { ClanTreeView } from "./ClanTreeView";
import { FocusView } from "./FocusView";
import type { QuickAddKind } from "./FocusView";
import { Memorial } from "./Memorial";
import { maxBackupBytes, readBackupFile } from "./backup";
import { Brand, Confirmation, Empty, Profile, Sheet } from "./components";
import { familyDirectory } from "./directory";
import { exportBackup } from "./exportBackup";
import {
  applyFamilyMemberOrder,
  clearCustomFamilyOrder,
} from "./familyOrder";
import { PersonForm, StartForm } from "./forms";
import type { PersonDefaults } from "./forms";
import { generationName } from "./generations";
import { automaticHouseholds, householdPairs } from "./households";
import {
  ageLabel,
  createEmpty,
  isBlankStarter,
  isFriend,
  personName,
  saveFamilyPerson,
} from "./model";
import type { Branch, FamilyData, Gender, Person } from "./model";
import { useFamilyWorkspace } from "./useFamilyWorkspace";
import "./App.css";

const Calculator = lazy(() => import("./Calculator"));

type Route = "relations" | "people" | "settings";
type RelationMode = "focus" | "tree";
type Modal = "person" | "calculator" | "start" | "confirm" | null;

const navItems = [
  { id: "relations" as const, label: "亲属关系", short: "关系", icon: GitFork },
  { id: "people" as const, label: "找人查称呼", short: "找人", icon: Users },
  { id: "settings" as const, label: "设置与备份", short: "设置", icon: Settings },
];

const directoryBranches: { id: Branch | "all"; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "father", label: "爸爸这边" },
  { id: "mother", label: "妈妈这边" },
  { id: "home", label: "我的小家" },
  { id: "other", label: "其他" },
];

export default function App() {
  const [toast, setToast] = useState("");
  const {
    data,
    loadError,
    load,
    conflicted,
    retrySave,
    reloadLatest,
    status: saveStatus,
    busy,
    hasPrevious,
    edit: setData,
    changeArchive,
  } = useFamilyWorkspace(setToast);

  const transferLock = useRef(false);
  const [transfer, setTransfer] = useState<"" | "read" | "write">("");
  const working = busy || Boolean(transfer);

  function startTransfer(mode: "read" | "write") {
    if (transferLock.current || busy) return false;
    transferLock.current = true;
    setTransfer(mode);
    return true;
  }
  function finishTransfer() {
    transferLock.current = false;
    setTransfer("");
  }

  const [route, setRoute] = useState<Route>("relations");
  const [relationMode, setRelationMode] = useState<RelationMode>("focus");
  const [treeFilter, setTreeFilter] = useState<Branch | "all">("all");
  const [peopleFilter, setPeopleFilter] = useState<Branch | "all">("all");
  const [genFilter, setGenFilter] = useState<number | "all">("all");
  const [quickQuery, setQuickQuery] = useState("");
  const [quickDropdownOpen, setQuickDropdownOpen] = useState(false);
  const [rosterQuery, setRosterQuery] = useState("");
  const [focusId, setFocusId] = useState("");
  const [focusHistory, setFocusHistory] = useState<string[]>([]);
  const [profilePersonId, setProfilePersonId] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [editingPerson, setEditingPerson] = useState<Person>();
  const [personDefaults, setPersonDefaults] = useState<PersonDefaults>({});
  const [personFormVersion, setPersonFormVersion] = useState(0);
  const [personDirty, setPersonDirty] = useState(false);
  const [personDiscardPrompt, setPersonDiscardPrompt] = useState(false);
  const [confirmation, setConfirmation] = useState({
    title: "",
    text: "",
    label: "确认",
    danger: false,
  });

  const confirmAction = useRef<() => void>(() => {});
  const importInput = useRef<HTMLInputElement>(null);
  const quickSearchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (modal !== "confirm") confirmAction.current = () => {};
  }, [modal]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Dismiss top quick-search dropdown when tapping/clicking outside or pressing Escape
  useEffect(() => {
    if (!quickDropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        quickSearchRef.current &&
        !quickSearchRef.current.contains(e.target as Node)
      ) {
        setQuickDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQuickDropdownOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [quickDropdownOpen]);

  // Android hardware back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = NativeApp.addListener("backButton", () => {
      if (busy || transferLock.current) return;
      if (!window.dispatchEvent(new Event("jiazu:back", { cancelable: true })))
        return;
      if (modal === "person" && personDirty && !personDiscardPrompt) {
        setPersonDiscardPrompt(true);
      } else if (modal) {
        setModal(null);
      } else if (profilePersonId) {
        setProfilePersonId("");
      } else if (quickDropdownOpen || quickQuery) {
        setQuickDropdownOpen(false);
        setQuickQuery("");
      } else if (route !== "relations") {
        setRoute("relations");
      } else if (relationMode === "tree") {
        setRelationMode("focus");
      } else if (focusHistory.length > 0) {
        const previous = focusHistory[focusHistory.length - 1];
        setFocusHistory((prev) => prev.slice(0, -1));
        setFocusId(previous);
      } else if (data && focusId && focusId !== data.selfId) {
        setFocusId(data.selfId);
      } else if (saveStatus === "saving") {
        setToast("资料正在保存，请稍后再退出。");
      } else if (saveStatus === "error") {
        setRoute("settings");
        setToast("仍有改动未保存，请先导出备份。");
      } else {
        void NativeApp.exitApp();
      }
    });
    return () => {
      void listener.then((l) => l.remove());
    };
  }, [
    modal,
    personDirty,
    personDiscardPrompt,
    profilePersonId,
    quickDropdownOpen,
    quickQuery,
    route,
    relationMode,
    focusHistory,
    focusId,
    data,
    busy,
    saveStatus,
  ]);

  const directory = useMemo(() => (data ? familyDirectory(data) : null), [data]);

  const quickResults = useMemo(() => {
    if (!directory || !quickQuery.trim()) return [];
    return directory.findPeople(quickQuery, "all").slice(0, 8);
  }, [directory, quickQuery]);

  const rosterPeople = useMemo(() => {
    if (!directory) return [];
    return directory.findPeople(rosterQuery, peopleFilter, genFilter);
  }, [directory, rosterQuery, peopleFilter, genFilter]);

  if (!data || !directory) {
    return (
      <div className="loading-screen">
        <Brand />
        {loadError ? (
          <>
            <p>{loadError}</p>
            <button
              type="button"
              className="button primary"
              onClick={() => void load()}
            >
              重新读取
            </button>
          </>
        ) : (
          <p className="small-muted">正在读取本机家族资料…</p>
        )}
      </div>
    );
  }

  const { members, byId, names, kinships, generations } = directory;
  const self = byId.get(data.selfId)!;
  const activeFocusId =
    focusId && members.some((p) => p.id === focusId)
      ? focusId
      : members.some((p) => p.id === data.selfId)
        ? data.selfId
        : (members[0]?.id ?? data.selfId);
  const validHistory = focusHistory.filter(
    (id) => id !== activeFocusId && members.some((p) => p.id === id),
  );
  const profilePerson = profilePersonId ? byId.get(profilePersonId) : undefined;
  const starterOnly = isBlankStarter(data) && members.length <= 1;

  function navigate(next: Route) {
    setRoute(next);
    setQuickQuery("");
    setQuickDropdownOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function focusOn(personId: string) {
    if (personId !== activeFocusId) {
      setFocusHistory((prev) => {
        const cleaned = prev.filter((id) => id !== personId);
        return [...cleaned, activeFocusId].slice(-20);
      });
    }
    setFocusId(personId);
    setProfilePersonId("");
    setQuickQuery("");
    setQuickDropdownOpen(false);
    setRoute("relations");
    setRelationMode("focus");
  }

  function goBackFocus() {
    if (!validHistory.length) return;
    const prevId = validHistory[validHistory.length - 1];
    setFocusHistory(validHistory.slice(0, -1));
    setFocusId(prevId);
  }

  function goHomeFocus() {
    setFocusHistory([]);
    setFocusId(data!.selfId);
  }

  function openProfile(person: Person) {
    setProfilePersonId(person.id);
  }

  function openEditPerson(person?: Person, defaults: PersonDefaults = {}) {
    setEditingPerson(person);
    setPersonDefaults(defaults);
    setPersonDirty(false);
    setPersonDiscardPrompt(false);
    setPersonFormVersion((v) => v + 1);
    setProfilePersonId("");
    setModal("person");
  }

  function attemptClosePersonModal() {
    if (personDirty && !personDiscardPrompt) {
      setPersonDiscardPrompt(true);
      return;
    }
    setPersonDirty(false);
    setPersonDiscardPrompt(false);
    setModal(null);
  }

  function handleQuickSetSelfGender(gender: Gender) {
    const next = saveFamilyPerson(data!, { ...self, gender });
    setData(next, true);
    setToast(`已设置我的性别为「${gender === "male" ? "男" : "女"}」`);
  }

  function handleQuickAdd(kind: QuickAddKind, anchor: Person) {
    const anchorLabel = personName(anchor, data!.selfId);
    const relatives = data!.people.filter((p) => !isFriend(p));
    const pairs = householdPairs(relatives);
    const partnerId = pairs.get(anchor.id);

    if (kind === "father" || kind === "mother") {
      const isFather = kind === "father";
      openEditPerson(undefined, {
        kind: "family",
        gender: isFather ? "male" : "female",
        familyId: anchor.familyId,
        childIds: [anchor.id],
        generation: anchor.generation - 1,
        contextHint: `正在为「${anchorLabel}」添加${isFather ? "父亲" : "母亲"}`,
      });
      return;
    }

    if (kind === "partner") {
      openEditPerson(undefined, {
        kind: "family",
        gender:
          anchor.gender === "male"
            ? "female"
            : anchor.gender === "female"
              ? "male"
              : "other",
        familyId: anchor.familyId,
        partnerId: anchor.id,
        generation: anchor.generation,
        contextHint: `正在为「${anchorLabel}」添加伴侣`,
      });
      return;
    }

    if (kind === "sibling") {
      openEditPerson(undefined, {
        kind: "family",
        familyId: anchor.familyId,
        parentIds: [...anchor.parentIds],
        parentRoles: anchor.parentRoles ? { ...anchor.parentRoles } : undefined,
        siblingIds: [anchor.id],
        generation: anchor.generation,
        contextHint: `正在为「${anchorLabel}」添加兄弟姐妹`,
      });
      return;
    }

    // child: automatically attach both anchor and anchor's partner if paired!
    const parentIds = partnerId ? [anchor.id, partnerId] : [anchor.id];
    const partner = partnerId ? byId.get(partnerId) : undefined;
    let father = "";
    let mother = "";
    if (anchor.gender === "male") father = anchor.id;
    else if (anchor.gender === "female") mother = anchor.id;
    if (partner) {
      if (!father && partner.gender === "male") father = partner.id;
      else if (!mother && partner.gender === "female") mother = partner.id;
    }
    openEditPerson(undefined, {
      kind: "family",
      familyId: anchor.familyId,
      parentIds,
      parentRoles: father || mother ? { father, mother } : undefined,
      generation: anchor.generation + 1,
      contextHint: partner
        ? `正在为「${anchorLabel}」与「${personName(partner, data!.selfId)}」添加子女`
        : `正在为「${anchorLabel}」添加子女`,
    });
  }

  function confirmDialog(
    title: string,
    text: string,
    action: () => void,
    label = "确认",
    danger = false,
  ) {
    setConfirmation({ title, text, label, danger });
    confirmAction.current = action;
    setModal("confirm");
  }

  function handleSavePerson(person: Person, childIds?: string[]) {
    const next = saveFamilyPerson(data!, person, undefined, childIds);
    setData(next, true);
    setPersonDirty(false);
    setPersonDiscardPrompt(false);
    setModal(null);
    setToast(editingPerson ? "资料已更新" : "已添加新成员");
    if (!editingPerson) {
      setFocusId(person.id);
      setRoute("relations");
      setRelationMode("focus");
    }
  }

  function handleDeletePerson(person: Person) {
    if (person.id === data!.selfId) return;
    const affectedCount = data!.people.filter(
      (p) =>
        p.id !== person.id &&
        (p.parentIds.includes(person.id) ||
          p.partnerId === person.id ||
          p.siblingIds?.includes(person.id) ||
          p.friendOfId === person.id),
    ).length;
    confirmDialog(
      `删除「${personName(person, data!.selfId)}」？`,
      affectedCount > 0
        ? `删除后将同时断开与 ${affectedCount} 位亲友的连接，此操作无法撤销。`
        : "删除后将移除该成员资料，此操作无法撤销。",
      () => {
        const people = data!.people
          .filter((p) => p.id !== person.id)
          .map((p) => ({
            ...p,
            parentIds: p.parentIds.filter((id) => id !== person.id),
            ...(p.parentRoles
              ? {
                  parentRoles: {
                    father:
                      p.parentRoles.father === person.id
                        ? ""
                        : p.parentRoles.father,
                    mother:
                      p.parentRoles.mother === person.id
                        ? ""
                        : p.parentRoles.mother,
                  },
                }
              : {}),
            ...(p.siblingIds
              ? {
                  siblingIds: p.siblingIds.filter((id) => id !== person.id),
                }
              : {}),
            ...(p.inferredParentIds
              ? {
                  inferredParentIds: p.inferredParentIds.filter(
                    (id) => id !== person.id,
                  ),
                }
              : {}),
            ...(p.inferredSiblingIds
              ? {
                  inferredSiblingIds: p.inferredSiblingIds.filter(
                    (id) => id !== person.id,
                  ),
                }
              : {}),
            ...(p.excludedParentIds
              ? {
                  excludedParentIds: p.excludedParentIds.filter(
                    (id) => id !== person.id,
                  ),
                }
              : {}),
            ...(p.excludedSiblingIds
              ? {
                  excludedSiblingIds: p.excludedSiblingIds.filter(
                    (id) => id !== person.id,
                  ),
                }
              : {}),
            partnerId: p.partnerId === person.id ? "" : p.partnerId,
            friendOfId: p.friendOfId === person.id ? "" : p.friendOfId,
          }));
        const usedFamilies = new Set(people.map((p) => p.familyId));
        const next: FamilyData = {
          ...data!,
          people,
          families: data!.families.filter((f) => usedFamilies.has(f.id)),
          memories: data!.memories.filter((m) => m.personId !== person.id),
        };
        setData(next, true);
        setProfilePersonId("");
        setFocusHistory((prev) => prev.filter((id) => id !== person.id));
        if (focusId === person.id) setFocusId(data!.selfId);
        setModal(null);
        setToast("已删除该成员");
      },
      "确认删除",
      true,
    );
  }

  async function replaceArchive(
    mode: "replace" | "undo",
    next?: FamilyData,
    message?: string,
  ) {
    const ok = await changeArchive(mode, next);
    if (!ok) return;
    setModal(null);
    setProfilePersonId("");
    setFocusHistory([]);
    setFocusId(next?.selfId ?? "");
    setRoute("relations");
    setRelationMode("focus");
    setToast(
      message ?? (mode === "undo" ? "已恢复到替换前资料" : "新家族已建立"),
    );
  }

  async function handleExport() {
    if (!startTransfer("write")) return;
    try {
      const saved = await exportBackup(data!);
      if (saved) setToast("家族备份已导出");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "导出失败，请重试");
    } finally {
      finishTransfer();
    }
  }

  async function handleImport(file?: File, allowLarge = false) {
    if (!file) return;
    if (!allowLarge && file.size > maxBackupBytes) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      confirmDialog(
        "导入较大备份文件？",
        `文件大小为 ${sizeMb} MB，读取可能稍慢。确认继续导入吗？`,
        () => {
          setModal(null);
          void handleImport(file, true);
        },
        "继续读取",
      );
      return;
    }
    if (!startTransfer("read")) return;
    try {
      const parsed = await readBackupFile(file, allowLarge);
      const memberCount = parsed.people.filter((p) => !isFriend(p)).length;
      confirmDialog(
        "确认从备份恢复？",
        `将载入 ${memberCount} 位家人资料并替换当前内容（本机将保留一个替换前还原点）。`,
        () => {
          void replaceArchive("replace", parsed, "已从备份恢复家族资料");
        },
        "恢复备份",
        true,
      );
    } catch (e) {
      setToast(e instanceof Error ? e.message : "无法读取该备份文件");
    } finally {
      finishTransfer();
    }
  }

  return (
    <div className="app-shell">
      {/* Desktop Left Sidebar */}
      <aside className="sidebar">
        <Brand />
        <div className="sidebar-summary">
          <strong>{data.title || "我的家族"}</strong>
          <small>
            {members.length} 位成员 · {generations.length} 代
          </small>
        </div>
        <nav className="sidebar-nav" aria-label="主导航">
          {navItems.map((item) => (
            <button
              type="button"
              key={item.id}
              className={route === item.id ? "active" : ""}
              onClick={() => navigate(item.id)}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button
            type="button"
            className="button primary full-width"
            onClick={() => openEditPerson(undefined, { kind: "family" })}
          >
            <Plus size={16} />
            添加亲属
          </button>
          <button
            type="button"
            className="button secondary full-width"
            onClick={() => setModal("calculator")}
          >
            <CalculatorIcon size={16} />
            称谓速查器
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <main className="main-area">
        {/* Compact Single-Row Top Bar */}
        <header className="top-bar">
          <div className="top-bar-inner">
            <div className="top-bar-mobile-brand">
              <Brand compact />
            </div>

            {route === "relations" && (
              <>
                <div className="quick-search-wrap" ref={quickSearchRef}>
                  <Search size={16} className="search-icon" />
                  <input
                    type="search"
                    className="quick-search-input"
                    value={quickQuery}
                    onFocus={() => {
                      if (quickQuery.trim()) setQuickDropdownOpen(true);
                    }}
                    onChange={(e) => {
                      setQuickQuery(e.target.value);
                      setQuickDropdownOpen(Boolean(e.target.value.trim()));
                    }}
                    placeholder="搜姓名、称呼、谁家…"
                    aria-label="快速搜索亲属"
                    aria-expanded={quickDropdownOpen && Boolean(quickQuery.trim())}
                  />
                  {quickQuery && (
                    <button
                      type="button"
                      className="search-clear"
                      aria-label="清空搜索"
                      onClick={() => {
                        setQuickQuery("");
                        setQuickDropdownOpen(false);
                      }}
                    >
                      <X size={15} />
                    </button>
                  )}
                  {quickDropdownOpen && quickQuery.trim() && (
                    <div
                      className="quick-search-dropdown"
                      role="listbox"
                      aria-label="搜索结果"
                    >
                      {quickResults.length > 0 ? (
                        <>
                          {quickResults.map((p) => {
                            const kin = kinships.get(p.id);
                            return (
                              <button
                                type="button"
                                role="option"
                                aria-selected={false}
                                key={p.id}
                                className="quick-result-item"
                                onClick={() => focusOn(p.id)}
                              >
                                <Avatar person={p} size={34} shape="rounded" />
                                <span className="quick-result-main">
                                  <strong>
                                    {personName(p, data.selfId)}
                                    {p.id === data.selfId ? (
                                      <em className="callout-pill is-self">
                                        我
                                      </em>
                                    ) : kin?.primaryCallout ? (
                                      <em
                                        className={`callout-pill ${kin.isInferred ? "is-inferred" : ""}`}
                                      >
                                        {kin.primaryCallout}
                                      </em>
                                    ) : null}
                                  </strong>
                                  <small>
                                    {kin?.summary ||
                                      names.get(p.familyId) ||
                                      generationName(p.generation)}
                                  </small>
                                </span>
                                <ChevronRight size={15} />
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            className="quick-result-more"
                            onClick={() => {
                              setRosterQuery(quickQuery);
                              setQuickQuery("");
                              setQuickDropdownOpen(false);
                              setRoute("people");
                            }}
                          >
                            在「找人」页查看全部匹配
                            <ArrowRight size={14} />
                          </button>
                        </>
                      ) : (
                        <p className="quick-result-empty">
                          没找到相关亲属，换个名字或称呼试试
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="top-bar-actions">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="称谓计算器"
                    title="称谓计算器"
                    onClick={() => setModal("calculator")}
                  >
                    <CalculatorIcon size={19} />
                  </button>
                </div>
              </>
            )}

            {route === "people" && (
              <div className="top-bar-title">
                <h1>找人查称呼</h1>
                <small>{members.length} 位</small>
              </div>
            )}

            {route === "settings" && (
              <div className="top-bar-title">
                <h1>设置与备份</h1>
              </div>
            )}
          </div>
        </header>

        {/* Save error alert banner (only if save fails) */}
        {saveStatus === "error" && (
          <div className="save-alert-bar" role="alert">
            <span>
              {conflicted
                ? "另一页面更新了资料，本页未覆盖。"
                : "本机保存失败，请先导出备份。"}
            </span>
            <button
              type="button"
              className="button secondary small-btn"
              onClick={() => setRoute("settings")}
            >
              前往处理
            </button>
          </div>
        )}

        {/* ROUTE 1: RELATIONS (Focus View + Collapsible Clan Tree) */}
        {route === "relations" && (
          <section className="page-section">
            <div className="mode-switch-bar">
              <div
                className="segmented-control"
                role="tablist"
                aria-label="视图切换"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={relationMode === "focus"}
                  className={relationMode === "focus" ? "active" : ""}
                  onClick={() => setRelationMode("focus")}
                >
                  <Compass size={15} />
                  焦点关系图
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={relationMode === "tree"}
                  className={relationMode === "tree" ? "active" : ""}
                  onClick={() => setRelationMode("tree")}
                >
                  <ListTree size={15} />
                  脉络家谱树
                </button>
              </div>
              <button
                type="button"
                className="add-inline-btn"
                onClick={() => openEditPerson(undefined, { kind: "family" })}
              >
                <Plus size={15} />
                添加亲属
              </button>
            </div>

            {starterOnly && (
              <div className="starter-tip">
                <div>
                  <strong>从「我」开始，3 步搭好亲戚圈</strong>
                  <p>
                    点下方「添加父亲 / 母亲 / 伴侣」，系统会自动连线并推算称呼，过年见人一搜就懂。
                  </p>
                </div>
                <button
                  type="button"
                  className="button secondary small-btn"
                  onClick={() => openEditPerson(self)}
                >
                  填写我的资料
                </button>
              </div>
            )}

            {relationMode === "focus" ? (
              <FocusView
                data={data}
                focusId={activeFocusId}
                kinships={kinships}
                familyNames={names}
                canGoBack={validHistory.length > 0}
                onGoBack={goBackFocus}
                onGoHome={goHomeFocus}
                onFocus={focusOn}
                onOpenProfile={openProfile}
                onQuickAdd={handleQuickAdd}
                onQuickSetSelfGender={handleQuickSetSelfGender}
              />
            ) : (
              <ClanTreeView
                data={data}
                filter={treeFilter}
                onFilterChange={setTreeFilter}
                kinships={kinships}
                focusId={activeFocusId}
                onFocus={focusOn}
                onOpenProfile={openProfile}
                onReorderFamily={(orderedPrimaryIds) => {
                  setData({
                    ...data,
                    people: applyFamilyMemberOrder(
                      data.people,
                      orderedPrimaryIds,
                    ),
                  });
                  setToast("家庭成员顺序已保存");
                }}
                onResetOrder={() => {
                  setData({
                    ...data,
                    people: clearCustomFamilyOrder(data.people),
                  });
                  setToast("已恢复按出生年龄默认排序");
                }}
              />
            )}
          </section>
        )}

        {/* ROUTE 2: PEOPLE (Pocket Kinship Lookup Directory) */}
        {route === "people" && (
          <section className="page-section">
            <div className="directory-controls">
              <div className="search-field">
                <Search size={17} />
                <input
                  type="search"
                  value={rosterQuery}
                  onChange={(e) => setRosterQuery(e.target.value)}
                  placeholder="搜名字、称呼（如 堂哥）、谁家、住址、备注…"
                  aria-label="搜索亲属名册"
                />
                {rosterQuery && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="清空搜索"
                    onClick={() => setRosterQuery("")}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <div
                className="filter-scroll-row"
                role="group"
                aria-label="按支系筛选"
              >
                {directoryBranches.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`branch-pill ${peopleFilter === tab.id ? "active" : ""} branch-${tab.id}`}
                    aria-pressed={peopleFilter === tab.id}
                    onClick={() => setPeopleFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {generations.length > 1 && (
                <div
                  className="filter-scroll-row"
                  role="group"
                  aria-label="按辈分筛选"
                >
                  <button
                    type="button"
                    className={`gen-pill ${genFilter === "all" ? "active" : ""}`}
                    onClick={() => setGenFilter("all")}
                  >
                    全部辈分
                  </button>
                  {generations.map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`gen-pill ${genFilter === g ? "active" : ""}`}
                      onClick={() => setGenFilter(g)}
                    >
                      {generationName(g)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="directory-count">
              共 {rosterPeople.length} 位亲属
            </div>

            {rosterPeople.length === 0 ? (
              <Empty
                icon={<Users size={28} />}
                title="没有找到匹配的亲属"
                text="试试其他名字、称呼或切换支系筛选，也可以直接新增一位。"
                action={() => openEditPerson(undefined, { kind: "family" })}
                actionLabel="添加亲属"
              />
            ) : (
              <div className="directory-list">
                {rosterPeople.map((p) => {
                  const kin = kinships.get(p.id);
                  const fam = names.get(p.familyId);
                  return (
                    <div
                      key={p.id}
                      className={`directory-card ${p.deceased ? "is-deceased" : ""}`}
                    >
                      <button
                        type="button"
                        className="directory-card-main"
                        onClick={() => openProfile(p)}
                      >
                        <Avatar person={p} size={46} shape="rounded" />
                        <div className="directory-card-body">
                          <div className="directory-card-head">
                            <strong>{personName(p, data.selfId)}</strong>
                            {p.id === data.selfId ? (
                              <span className="callout-pill is-self">我</span>
                            ) : kin?.primaryCallout ? (
                              <span
                                className={`callout-pill ${kin.isInferred ? "is-inferred" : ""}`}
                              >
                                {kin.primaryCallout}
                              </span>
                            ) : null}
                          </div>
                          <p className="directory-card-rel">
                            {kin?.summary ||
                              (p.id === data.selfId ? "我的资料" : "")}
                            {kin?.summary && fam ? " · " : ""}
                            {fam || ""}
                          </p>
                          <small className="directory-card-meta">
                            {p.deceased ? (
                              <Memorial />
                            ) : (
                              ageLabel(p) || generationName(p.generation)
                            )}
                            {p.address ? ` · ${p.address}` : ""}
                            {p.note ? ` · ${p.note.slice(0, 18)}` : ""}
                          </small>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="directory-focus-btn"
                        aria-label={`在关系图中查看${personName(p, data.selfId)}`}
                        title="在关系图中查看"
                        onClick={() => focusOn(p.id)}
                      >
                        <Compass size={17} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ROUTE 3: SETTINGS & BACKUP */}
        {route === "settings" && (
          <section className="page-section settings-section">
            <div className="settings-card">
              <h2>我的信息</h2>
              <button
                type="button"
                className="settings-row"
                onClick={() => openEditPerson(self)}
              >
                <Avatar person={self} size={42} shape="rounded" />
                <span className="settings-row-text">
                  <strong>{personName(self, data.selfId)}</strong>
                  <small>编辑我的姓名、性别与生日（用于准确推算称呼）</small>
                </span>
                <ChevronRight size={17} />
              </button>

              <form
                className="family-name-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const title = String(
                    new FormData(e.currentTarget).get("title") ?? "",
                  ).trim();
                  setData({ ...data, title });
                  setToast("家族名称已更新");
                }}
              >
                <label htmlFor="family-title">家族名称</label>
                <div className="inline-input-row">
                  <input
                    id="family-title"
                    name="title"
                    key={data.title}
                    defaultValue={data.title}
                    maxLength={24}
                    placeholder="例如：老张家"
                  />
                  <button type="submit" className="button secondary">
                    保存
                  </button>
                </div>
              </form>
            </div>

            <div className="settings-card">
              <h2>实用工具</h2>
              <button
                type="button"
                className="settings-row"
                onClick={() => setModal("calculator")}
              >
                <span className="settings-icon">
                  <CalculatorIcon size={19} />
                </span>
                <span className="settings-row-text">
                  <strong>称谓计算器</strong>
                  <small>
                    临时按关系链查询普通话称呼（如：表哥的老婆的弟弟）
                  </small>
                </span>
                <ChevronRight size={17} />
              </button>
            </div>

            <div className="settings-card">
              <h2>数据备份（离线存储）</h2>
              <div className="privacy-note">
                <ShieldCheck size={18} />
                <p>
                  所有亲属资料与头像均保存在本机，无需联网或账号。卸载或换手机前请先导出 JSON 备份。
                </p>
              </div>

              {saveStatus === "error" && (
                <div className="save-recovery" role="alert">
                  <strong>
                    {conflicted ? "另一页面已修改资料" : "本页改动尚未保存"}
                  </strong>
                  <p>
                    {conflicted
                      ? "请先导出本页草稿，再读取本机最新版。"
                      : "请检查设备空间后重试，或立即导出备份。"}
                  </p>
                  {conflicted ? (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() =>
                        confirmDialog(
                          "读取本机最新资料？",
                          "将放弃本页未保存的草稿，如需保留请先导出备份。",
                          async () => {
                            if (await reloadLatest()) {
                              setModal(null);
                              setProfilePersonId("");
                              setFocusHistory([]);
                              setFocusId("");
                              setToast("已读取本机最新资料");
                            }
                          },
                          "放弃草稿并读取",
                          true,
                        )
                      }
                    >
                      读取本机最新资料
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => void retrySave()}
                    >
                      重试保存
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                className="settings-row"
                onClick={() => void handleExport()}
              >
                <span className="settings-icon">
                  <ArrowDownToLine size={19} />
                </span>
                <span className="settings-row-text">
                  <strong>导出家族备份</strong>
                  <small>导出明文 JSON 文件，含全部成员和头像</small>
                </span>
                <ChevronRight size={17} />
              </button>

              <button
                type="button"
                className="settings-row"
                onClick={() => importInput.current?.click()}
              >
                <span className="settings-icon is-purple">
                  <ArrowUpFromLine size={19} />
                </span>
                <span className="settings-row-text">
                  <strong>从备份恢复</strong>
                  <small>导入此前导出的 JSON 文件（完全兼容旧版备份）</small>
                </span>
                <ChevronRight size={17} />
              </button>

              <input
                ref={importInput}
                className="visually-hidden"
                type="file"
                accept=".json,application/json"
                aria-label="导入家族备份"
                onChange={(e) => {
                  void handleImport(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />

              {hasPrevious && (
                <div className="restore-point">
                  <strong>本机还原点可用</strong>
                  <p>保留了最近一次恢复或新建前的资料副本。</p>
                  <div className="restore-actions">
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() =>
                        confirmDialog(
                          "撤销上次替换？",
                          "将恢复到替换前的资料，当前更改会被覆盖。",
                          () => void replaceArchive("undo"),
                          "恢复旧资料",
                          true,
                        )
                      }
                    >
                      撤销上次替换
                    </button>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() =>
                        confirmDialog(
                          "删除本机还原点？",
                          "仅清除旧副本，不影响当前家族资料。",
                          async () => {
                            if (await changeArchive("forget")) {
                              setModal(null);
                              setToast("还原点已删除");
                            }
                          },
                          "删除还原点",
                          true,
                        )
                      }
                    >
                      删除还原点
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="settings-card">
              <h2>重新开始</h2>
              <button
                type="button"
                className="settings-row"
                onClick={() => setModal("start")}
              >
                <span className="settings-icon is-warn">
                  <Sprout size={19} />
                </span>
                <span className="settings-row-text">
                  <strong>新建空白家族</strong>
                  <small>清空当前全部记录并重新开始</small>
                </span>
                <ChevronRight size={17} />
              </button>
              <div className="settings-meta-foot">
                <span>
                  <Database size={13} /> 共 {members.length} 位成员 ·{" "}
                  {names.size} 个家庭
                </span>
                <span className={`save-indicator ${saveStatus}`}>
                  <CheckCheck size={13} />{" "}
                  {saveStatus === "saved"
                    ? "已保存在本机"
                    : saveStatus === "saving"
                      ? "保存中…"
                      : "保存异常"}{" "}
                  · v{version}
                </span>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Compact Mobile Bottom Nav (3 tabs + center quick add) */}
      <nav className="bottom-nav" aria-label="底部导航">
        <button
          type="button"
          className={route === "relations" ? "active" : ""}
          onClick={() => navigate("relations")}
        >
          <GitFork size={20} />
          <span>关系</span>
        </button>
        <button
          type="button"
          className={route === "people" ? "active" : ""}
          onClick={() => navigate("people")}
        >
          <Users size={20} />
          <span>找人</span>
        </button>
        <button
          type="button"
          className="nav-add-fab"
          aria-label="添加亲属"
          onClick={() => openEditPerson(undefined, { kind: "family" })}
        >
          <Plus size={22} />
        </button>
        <button
          type="button"
          className={route === "settings" ? "active" : ""}
          onClick={() => navigate("settings")}
        >
          <Settings size={20} />
          <span>设置</span>
        </button>
      </nav>

      {/* Modals (Native <dialog> Sheets) */}
      {profilePerson && (
        <Sheet title="成员资料" onClose={() => setProfilePersonId("")}>
          <Profile
            person={profilePerson}
            data={data}
            kinships={kinships}
            onEdit={() => openEditPerson(profilePerson)}
            onFocus={() => focusOn(profilePerson.id)}
            onSelect={(next) => setProfilePersonId(next.id)}
            onQuickAdd={handleQuickAdd}
            onFriend={() =>
              openEditPerson(undefined, {
                kind: "friend",
                familyId: profilePerson.familyId,
                friendOfId: profilePerson.id,
                contextHint: `正在为「${personName(profilePerson, data.selfId)}」添加朋友`,
              })
            }
            onDelete={
              profilePerson.id !== data.selfId
                ? () => handleDeletePerson(profilePerson)
                : undefined
            }
          />
        </Sheet>
      )}

      {modal === "person" && (
        <Sheet
          wide
          dismissOnBackdrop={false}
          title={
            editingPerson
              ? editingPerson.id === data.selfId
                ? "编辑我的资料"
                : "编辑成员资料"
              : personDefaults.kind === "friend"
                ? "添加朋友"
                : "添加亲属"
          }
          onClose={attemptClosePersonModal}
        >
          <PersonForm
            key={personFormVersion}
            data={data}
            initial={editingPerson}
            defaults={personDefaults}
            discardPrompt={personDiscardPrompt}
            onDirtyChange={setPersonDirty}
            onKeepEditing={() => setPersonDiscardPrompt(false)}
            onDiscard={() => {
              setPersonDirty(false);
              setPersonDiscardPrompt(false);
              setModal(null);
            }}
            onDelete={
              editingPerson && editingPerson.id !== data.selfId
                ? () => {
                    setPersonDirty(false);
                    setPersonDiscardPrompt(false);
                    handleDeletePerson(editingPerson);
                  }
                : undefined
            }
            onSave={handleSavePerson}
            onCancel={attemptClosePersonModal}
          />
        </Sheet>
      )}

      {modal === "calculator" && (
        <Sheet title="称谓计算器" onClose={() => setModal(null)}>
          <Suspense fallback={<p role="status">正在加载称谓计算器…</p>}>
            <Calculator gender={self.gender} />
          </Suspense>
        </Sheet>
      )}

      {modal === "start" && (
        <Sheet title="新建空白家族" onClose={() => setModal(null)}>
          <StartForm
            demo={data.demo}
            onSave={(name, title) => {
              const next = automaticHouseholds(createEmpty(name, title));
              confirmDialog(
                "替换并建立新家族？",
                "当前资料将存为本机还原点，可随时在设置中撤销。",
                () => void replaceArchive("replace", next),
                "替换并建立",
                true,
              );
            }}
          />
        </Sheet>
      )}

      {modal === "confirm" && (
        <Sheet title={confirmation.title} onClose={() => setModal(null)}>
          <Confirmation
            {...confirmation}
            onCancel={() => setModal(null)}
            onConfirm={() => confirmAction.current()}
          />
        </Sheet>
      )}

      {/* Status Toast */}
      {working ? (
        <div className="toast" role="status">
          {transfer === "read"
            ? "正在读取并校验备份…"
            : transfer === "write"
              ? "正在导出备份…"
              : "正在保存…"}
        </div>
      ) : (
        toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )
      )}
    </div>
  );
}
