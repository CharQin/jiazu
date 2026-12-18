import { useEffect, useState, useSyncExternalStore } from "react";
import { automaticHouseholds } from "./households.ts";
import { completeFamilyRelations } from "./model.ts";
import type { FamilyData } from "./model.ts";
import * as disk from "./storage.ts";

type ArchiveAction = "replace" | "undo" | "forget";
interface View {
  data: FamilyData | null;
  loadError: string;
  status: "saving" | "saved" | "error";
  conflicted: boolean;
  hasPrevious: boolean;
  busy: boolean;
}

// One session per mounted workspace. Never adopt another tab's revision to
// retry a local full-snapshot write: that would silently discard its changes.
export function createWorkspaceSession(notify: (message: string) => void) {
  let view: View = {
    data: null,
    loadError: "",
    status: "saved",
    conflicted: false,
    hasPrevious: false,
    busy: false,
  };
  const listeners = new Set<() => void>();
  function update(patch: Partial<View>) {
    view = { ...view, ...patch };
    for (const listen of listeners) listen();
  }
  let revision = "",
    loadTicket = 0,
    editTicket = 0;
  let pending = Promise.resolve();
  async function load(signal?: AbortSignal) {
    if (view.data) return; // A read retry must never discard an exportable draft.
    const ticket = ++loadTicket;
    try {
      const saved = await disk.readWorkspace();
      if (ticket !== loadTicket || signal?.aborted) return;
      revision = saved.revision;
      update({
        data: saved.data,
        hasPrevious: saved.hasPrevious,
        loadError: "",
      });
    } catch (error) {
      if (ticket === loadTicket && !signal?.aborted)
        update({ loadError: disk.loadErrorMessage(error) });
    }
  }
  function conflict(error: disk.WorkspaceConflict) {
    update({ status: "error", conflicted: true });
    notify(error.message);
  }
  function enqueueSave() {
    const ticket = ++editTicket;
    pending = pending.then(async () => {
      // Coalesce superseded drafts without retaining each large snapshot in the queue.
      if (ticket !== editTicket || view.conflicted) return;
      const value = view.data!;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          revision = (await disk.writeData(value, revision)).revision;
          if (ticket === editTicket) update({ status: "saved" });
          return;
        } catch (error) {
          if (error instanceof disk.WorkspaceConflict) {
            conflict(error);
            return;
          }
          if (ticket !== editTicket) return;
          if (attempt === 1) {
            update({ status: "error" });
            notify("保存未成功，当前改动仍可导出。请先备份再离开。");
          }
        }
      }
    });
    return pending;
  }
  function retrySave() {
    if (view.busy || view.conflicted || !view.data || view.status !== "error")
      return pending;
    update({ status: "saving" });
    return enqueueSave();
  }
  async function resume() {
    if (!view.data || view.busy || view.conflicted) return;
    if (view.status === "error") return retrySave();
    if (view.status !== "saved") return;
    const snapshot = view;
    try {
      const current = await disk.readRevision();
      // Don't replace an open form/draft automatically, or let a late focus
      // check invalidate a newer local operation.
      if (view === snapshot && current !== revision)
        conflict(new disk.WorkspaceConflict());
    } catch {
      /* A failed probe says nothing about a previous successful commit. */
    }
  }
  function canChange(base: FamilyData | null) {
    if (!base || view.busy) return false;
    if (base === view.data) return true;
    notify("资料已变化，请重新核对后操作。");
    return false;
  }
  function edit(next: FamilyData, regroup = false, base = view.data) {
    if (!canChange(base)) return;
    const data = regroup
      ? automaticHouseholds(completeFamilyRelations(next))
      : next;
    update({ data, status: view.conflicted ? "error" : "saving" });
    if (!view.conflicted) return enqueueSave();
  }
  // Destructive to the local draft only. The UI must confirm this explicitly;
  // focus and retrySave must never take this path. Read first, then publish.
  async function reloadLatest(base = view.data): Promise<boolean> {
    if (!view.conflicted || !canChange(base)) return false;
    update({ busy: true });
    try {
      await pending;
      const saved = await disk.readWorkspace();
      revision = saved.revision;
      update({
        data: saved.data,
        hasPrevious: saved.hasPrevious,
        conflicted: false,
        status: "saved",
      });
      return true;
    } catch {
      notify("未能读取本机最新资料，本页草稿仍可导出。请稍后重试。");
      return false;
    } finally {
      update({ busy: false });
    }
  }
  async function changeArchive(
    action: ArchiveAction,
    next?: FamilyData,
    base = view.data,
  ) {
    if (!canChange(base)) return null;
    if (view.conflicted) {
      notify(new disk.WorkspaceConflict().message);
      return null;
    }
    // Never use a destructive action as an implicit retry of a failed draft,
    // especially undo, which intentionally consumes the only checkpoint.
    if (view.status === "error") {
      notify("本页改动尚未保存，未执行此操作。请先重试保存或导出草稿。");
      return null;
    }
    const saved = pending;
    update({ busy: true });
    try {
      await saved;
      if (view.status !== "saved") return null;
      let data = view.data!;
      if (action === "replace" && next) {
        revision = (await disk.replaceData(next, revision)).revision;
        data = next;
      } else if (action === "undo") {
        const restored = await disk.undoReplacement(revision);
        revision = restored.revision;
        data = restored.value;
      } else if (action === "forget")
        revision = (await disk.forgetPrevious(revision)).revision;
      else throw new Error();
      update({ data, hasPrevious: action === "replace" });
      return data;
    } catch (error) {
      if (error instanceof disk.WorkspaceConflict) conflict(error);
      else
        notify("操作未完成，当前资料和还原点均未更改。请检查本机存储后重试。");
      return null;
    } finally {
      update({ busy: false });
    }
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => view,
    load,
    edit,
    changeArchive,
    retrySave,
    reloadLatest,
    resume,
  };
}

export function useFamilyWorkspace(notify: (message: string) => void) {
  const [session] = useState(() => createWorkspaceSession(notify));
  const view = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useEffect(() => {
    const controller = new AbortController();
    void session.load(controller.signal);
    const resume = () => {
      if (!document.hidden) void session.resume();
    };
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort();
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [session]);
  return {
    ...view,
    load: session.load,
    retrySave: session.retrySave,
    reloadLatest: () => session.reloadLatest(view.data),
    // A delayed confirmation created by an older render must not act on a
    // different archive simply because this session now has a newer revision.
    edit: (next: FamilyData, regroup = false) =>
      session.edit(next, regroup, view.data),
    changeArchive: (action: ArchiveAction, next?: FamilyData) =>
      session.changeArchive(action, next, view.data),
  };
}
