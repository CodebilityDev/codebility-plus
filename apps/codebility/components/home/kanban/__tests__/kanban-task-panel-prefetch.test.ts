import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TaskPanelData } from "@/types/home/kanban/kanban";
import {
  clearTaskPanelCache,
  getCachedTaskPanel,
  getTaskPanelRequest,
  setCachedTaskPanel,
} from "@/utils/home/kanban/task-panel-cache";

const { getTaskPanelDataMock } = vi.hoisted(() => ({
  getTaskPanelDataMock: vi.fn(),
}));

vi.mock("@/actions/home/kanban/task-panel", () => ({
  getTaskPanelData: getTaskPanelDataMock,
}));

import { prefetchTaskPanelData } from "@/components/home/kanban/kanban-task-panel-prefetch";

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

describe("prefetchTaskPanelData", () => {
  beforeEach(() => {
    clearTaskPanelCache();
    getTaskPanelDataMock.mockReset();
  });

  it("fetches and caches panel data", async () => {
    const data = panel();
    getTaskPanelDataMock.mockResolvedValue(data);

    prefetchTaskPanelData("task-1", null);

    await vi.waitFor(() => {
      expect(getCachedTaskPanel("task-1")).toEqual(data);
    });
    expect(getTaskPanelDataMock).toHaveBeenCalledWith("task-1");
    expect(getTaskPanelRequest("task-1")).toBeNull();
  });

  it("dedupes requests while a prefetch is in flight", async () => {
    let resolveRequest: (value: TaskPanelData) => void = () => undefined;
    getTaskPanelDataMock.mockReturnValue(
      new Promise<TaskPanelData>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    prefetchTaskPanelData("task-1", null);
    prefetchTaskPanelData("task-1", null);

    expect(getTaskPanelDataMock).toHaveBeenCalledTimes(1);
    expect(getTaskPanelRequest("task-1")).not.toBeNull();

    resolveRequest(panel());

    await vi.waitFor(() => {
      expect(getTaskPanelRequest("task-1")).toBeNull();
    });
    expect(getCachedTaskPanel("task-1")).not.toBeNull();
  });

  it("uses a fresh cache entry and refetches when the stored task is newer", async () => {
    setCachedTaskPanel("task-1", panel("2026-12-29T10:00:00.000Z"));

    prefetchTaskPanelData("task-1", "2026-12-29T10:00:00.000Z");
    expect(getTaskPanelDataMock).not.toHaveBeenCalled();

    getTaskPanelDataMock.mockResolvedValue(panel("2026-12-29T10:05:00.000Z"));
    prefetchTaskPanelData("task-1", "2026-12-29T10:05:00.000Z");

    await vi.waitFor(() => {
      expect(getTaskPanelDataMock).toHaveBeenCalledTimes(1);
    });
  });

  it("clears a failed in-flight request and allows a retry", async () => {
    getTaskPanelDataMock.mockRejectedValueOnce(new Error("offline"));

    prefetchTaskPanelData("task-1", null);

    await vi.waitFor(() => {
      expect(getTaskPanelRequest("task-1")).toBeNull();
    });

    getTaskPanelDataMock.mockResolvedValue(panel());
    prefetchTaskPanelData("task-1", null);

    await vi.waitFor(() => {
      expect(getCachedTaskPanel("task-1")).not.toBeNull();
    });
    expect(getTaskPanelDataMock).toHaveBeenCalledTimes(2);
  });
});
