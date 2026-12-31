import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api } = vi.hoisted(() => ({
  api: {
    getState: vi.fn(),
    moveTask: vi.fn(),
  },
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStoreApi: () => api,
}));

import { useKanbanTaskMove } from "@/hooks/home/kanban/use-kanban-task-move";

interface MoveResult {
  ok: boolean;
  error?: string;
}

const task = { id: "task-1", columnId: "column-1" };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

describe("useKanbanTaskMove", () => {
  beforeEach(() => {
    api.getState.mockReset();
    api.getState.mockReturnValue({
      tasksById: { "task-1": { columnId: "column-1" } },
      taskIdsByColumn: { "column-2": ["task-9"], "column-3": [] },
    });
    api.moveTask.mockReset();
  });

  it("moves to the top of the target column with its existing first task anchor", async () => {
    const move = deferred<MoveResult>();
    const onSuccess = vi.fn();
    const onErrorChange = vi.fn();

    api.moveTask.mockReturnValue(move.promise);

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onSuccess, onErrorChange }),
    );

    let movePromise: Promise<void> | undefined;

    act(() => {
      movePromise = result.current.moveTask("column-2");
    });

    expect(result.current.pending).toBe(true);
    expect(onErrorChange).toHaveBeenCalledWith(null);
    expect(api.moveTask).toHaveBeenCalledWith({
      taskId: "task-1",
      toColumnId: "column-2",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: "task-9",
    });

    await act(async () => {
      move.resolve({ ok: true });
      await movePromise;
    });

    expect(result.current.pending).toBe(false);
    expect(onSuccess).toHaveBeenCalledWith("task-1");
  });

  it("moves into an empty target column without an after anchor", async () => {
    const onSuccess = vi.fn();

    api.moveTask.mockResolvedValue({ ok: true });

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onSuccess }),
    );

    await act(async () => {
      await result.current.moveTask("column-3");
    });

    expect(api.moveTask).toHaveBeenCalledWith({
      taskId: "task-1",
      toColumnId: "column-3",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: null,
    });
    expect(onSuccess).toHaveBeenCalledWith("task-1");
  });

  it("maps an error result to the error callback without calling success", async () => {
    const onSuccess = vi.fn();
    const onErrorChange = vi.fn();

    api.moveTask.mockResolvedValue({ ok: false, error: "Move rejected" });

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onSuccess, onErrorChange }),
    );

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    expect(onErrorChange).toHaveBeenNthCalledWith(1, null);
    expect(onErrorChange).toHaveBeenNthCalledWith(2, "Move rejected");
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
  });

  it("falls back to the default message when the error result has no message", async () => {
    const onErrorChange = vi.fn();

    api.moveTask.mockResolvedValue({ ok: false });

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onErrorChange }),
    );

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    expect(onErrorChange).toHaveBeenLastCalledWith(
      "Could not move the task. Try again.",
    );
  });

  it("maps a rejected move promise to the default error and clears pending", async () => {
    const onSuccess = vi.fn();
    const onErrorChange = vi.fn();

    api.moveTask.mockRejectedValue(new Error("network"));

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onSuccess, onErrorChange }),
    );

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    expect(onErrorChange).toHaveBeenLastCalledWith(
      "Could not move the task. Try again.",
    );
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
  });

  it("ignores moves without a task, permission, a different non-empty target", async () => {
    const onErrorChange = vi.fn();
    const initialProps: {
      canEdit: boolean;
      currentTask: typeof task | null;
    } = { canEdit: true, currentTask: null };

    const { result, rerender } = renderHook(
      ({
        canEdit,
        currentTask,
      }: {
        canEdit: boolean;
        currentTask: typeof task | null;
      }) =>
        useKanbanTaskMove({
          task: currentTask,
          canEdit,
          onErrorChange,
        }),
      { initialProps },
    );

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    rerender({ canEdit: false, currentTask: task });

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    rerender({ canEdit: true, currentTask: task });

    await act(async () => {
      await result.current.moveTask("column-1");
    });
    await act(async () => {
      await result.current.moveTask("");
    });

    expect(api.moveTask).not.toHaveBeenCalled();
    expect(onErrorChange).not.toHaveBeenCalled();
  });

  it("ignores moves while an external action is pending", async () => {
    const { result, rerender } = renderHook(
      ({ disabled }: { disabled: boolean }) =>
        useKanbanTaskMove({ task, canEdit: true, disabled }),
      { initialProps: { disabled: true } },
    );

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    expect(api.moveTask).not.toHaveBeenCalled();

    api.moveTask.mockResolvedValue({ ok: true });
    rerender({ disabled: false });

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    expect(api.moveTask).toHaveBeenCalledTimes(1);
  });

  it("allows a rapid second move while the first is pending and keeps pending until both settle", async () => {
    const first = deferred<MoveResult>();
    const second = deferred<MoveResult>();
    const onSuccess = vi.fn();
    const onErrorChange = vi.fn();
    let state = {
      tasksById: { "task-1": { columnId: "column-1" } },
      taskIdsByColumn: {
        "column-1": ["task-1"],
        "column-2": ["task-9"],
        "column-3": ["task-10"],
      },
    };

    api.getState.mockImplementation(() => state);
    api.moveTask
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onSuccess, onErrorChange }),
    );

    let firstMove: Promise<void> | undefined;
    let secondMove: Promise<void> | undefined;

    act(() => {
      firstMove = result.current.moveTask("column-2");
      state = {
        tasksById: { "task-1": { columnId: "column-2" } },
        taskIdsByColumn: {
          "column-1": [],
          "column-2": ["task-1", "task-9"],
          "column-3": ["task-10"],
        },
      };
      secondMove = result.current.moveTask("column-3");
    });

    expect(api.moveTask).toHaveBeenCalledTimes(2);
    expect(api.moveTask).toHaveBeenNthCalledWith(1, {
      taskId: "task-1",
      toColumnId: "column-2",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: "task-9",
    });
    expect(api.moveTask).toHaveBeenNthCalledWith(2, {
      taskId: "task-1",
      toColumnId: "column-3",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: "task-10",
    });
    expect(result.current.pending).toBe(true);

    await act(async () => {
      first.resolve({ ok: true });
      await firstMove;
    });

    expect(result.current.pending).toBe(true);
    expect(onSuccess).toHaveBeenCalledTimes(1);

    await act(async () => {
      second.resolve({ ok: true });
      await secondMove;
    });

    expect(result.current.pending).toBe(false);
    expect(onSuccess).toHaveBeenCalledTimes(2);
    expect(onErrorChange).toHaveBeenCalledWith(null);
  });

  it("ignores a move to the column the task optimistically reached", async () => {
    const onErrorChange = vi.fn();

    api.getState.mockReturnValue({
      tasksById: { "task-1": { columnId: "column-2" } },
      taskIdsByColumn: {
        "column-1": [],
        "column-2": ["task-1", "task-9"],
        "column-3": [],
      },
    });

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onErrorChange }),
    );

    await act(async () => {
      await result.current.moveTask("column-2");
    });

    expect(api.moveTask).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
    expect(onErrorChange).not.toHaveBeenCalled();
  });

  it("keeps pending true when a failing rapid move settles before the other", async () => {
    const first = deferred<MoveResult>();
    const second = deferred<MoveResult>();
    const onSuccess = vi.fn();
    const onErrorChange = vi.fn();
    let state = {
      tasksById: { "task-1": { columnId: "column-1" } },
      taskIdsByColumn: { "column-2": ["task-9"], "column-3": [] },
    };

    api.getState.mockImplementation(() => state);
    api.moveTask
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() =>
      useKanbanTaskMove({ task, canEdit: true, onSuccess, onErrorChange }),
    );

    let firstMove: Promise<void> | undefined;
    let secondMove: Promise<void> | undefined;

    act(() => {
      firstMove = result.current.moveTask("column-2");
      state = {
        tasksById: { "task-1": { columnId: "column-2" } },
        taskIdsByColumn: { "column-2": ["task-1", "task-9"], "column-3": [] },
      };
      secondMove = result.current.moveTask("column-3");
    });

    await act(async () => {
      first.resolve({ ok: false, error: "First rejected" });
      await firstMove;
    });

    expect(onErrorChange).toHaveBeenLastCalledWith("First rejected");
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(true);

    await act(async () => {
      second.resolve({ ok: true });
      await secondMove;
    });

    expect(result.current.pending).toBe(false);
    expect(onSuccess).toHaveBeenCalledWith("task-1");
    expect(onErrorChange).toHaveBeenLastCalledWith("First rejected");
  });
});
