/* eslint-disable codebility/route-scope */
import { beforeEach, describe, expect, it } from "vitest";

import type { TaskPanelData } from "@/types/home/kanban/kanban";
import {
  clearTaskPanelCache,
  clearTaskPanelRequest,
  getCachedTaskPanel,
  getTaskPanelRequest,
  invalidateTaskPanel,
  setCachedTaskPanel,
  setTaskPanelRequest,
  TASK_PANEL_CACHE_TTL_MS,
  TASK_PANEL_CREATE_KEY,
  updateCachedTaskPanel,
} from "@/utils/home/kanban/task-panel-cache";

function panel(updatedAt = "2026-12-29T10:00:00.000Z"): TaskPanelData {
  return {
    task: {
      id: "task-1",
      title: "Task one",
      description: "",
      columnId: "column-1",
      position: 0,
      priority: "high",
      codevId: null,
      dueDate: null,
      updatedAt,
      version: 1,
      difficulty: "medium",
      points: 20,
      type: "BUG",
      skillCategoryId: null,
      deadline: null,
      sidekickIds: [],
      prLink: null,
      taskVariant: "regular",
      labels: [],
      ticketCode: null,
      assignee: null,
    },
    checklist: [],
    attachments: [],
    assignees: [],
    skillCategories: [],
  };
}

describe("task panel cache", () => {
  beforeEach(() => clearTaskPanelCache());

  it("returns null for a missing entry", () => {
    expect(getCachedTaskPanel("task-1")).toBeNull();
  });

  it("returns a cached panel until the TTL expires", () => {
    setCachedTaskPanel("task-1", panel(), 1_000);

    expect(getCachedTaskPanel("task-1", null, 1_000 + TASK_PANEL_CACHE_TTL_MS - 1)).not.toBeNull();
    expect(getCachedTaskPanel("task-1", null, 1_000 + TASK_PANEL_CACHE_TTL_MS)).toBeNull();
    expect(getCachedTaskPanel("task-1", null, 1_000 + TASK_PANEL_CACHE_TTL_MS + 1)).toBeNull();
  });

  it("invalidates when the board task is newer than the cached task", () => {
    setCachedTaskPanel("task-1", panel("2026-12-29T10:00:00.000Z"));

    expect(getCachedTaskPanel("task-1", "2026-12-29T10:00:00.000Z")).not.toBeNull();
    expect(getCachedTaskPanel("task-1", "2026-12-29T10:05:00.000Z")).toBeNull();
    expect(getCachedTaskPanel("task-1", "2026-12-29T10:05:00.000Z")).toBeNull();
  });

  it("patches checklist, attachments, and assignees in place", () => {
    setCachedTaskPanel("task-1", panel());
    updateCachedTaskPanel("task-1", {
      checklist: [{ id: "item-1", taskId: "task-1", label: "Subtask", done: false, commitHash: null, position: 0 }],
      attachments: [],
      assignees: [],
    });

    expect(getCachedTaskPanel("task-1")?.checklist).toHaveLength(1);
    expect(getCachedTaskPanel("task-1")?.task?.title).toBe("Task one");
  });

  it("caches create-mode skill categories under the create key", () => {
    const data = panel();
    data.task = null;
    data.skillCategories = [{ id: "skill-1", name: "Frontend" }];
    setCachedTaskPanel(TASK_PANEL_CREATE_KEY, data);

    expect(getCachedTaskPanel(TASK_PANEL_CREATE_KEY)?.skillCategories).toEqual([
      { id: "skill-1", name: "Frontend" },
    ]);
  });

  it("dedupes in-flight requests per key and clears only the matching request", () => {
    const first = Promise.resolve(panel());
    const second = Promise.resolve(panel());
    setTaskPanelRequest("task-1", first);
    expect(getTaskPanelRequest("task-1")).toBe(first);

    setTaskPanelRequest("task-1", second);
    clearTaskPanelRequest("task-1", first);
    expect(getTaskPanelRequest("task-1")).toBe(second);

    clearTaskPanelRequest("task-1", second);
    expect(getTaskPanelRequest("task-1")).toBeNull();
  });

  it("invalidate clears both cache and in-flight request", () => {
    setCachedTaskPanel("task-1", panel());
    setTaskPanelRequest("task-1", Promise.resolve(panel()));
    invalidateTaskPanel("task-1");

    expect(getCachedTaskPanel("task-1")).toBeNull();
    expect(getTaskPanelRequest("task-1")).toBeNull();
  });
});
