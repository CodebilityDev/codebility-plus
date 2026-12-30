import type {
  KanbanBoardSnapshot,
  KanbanColumn,
  KanbanColumnColor,
  KanbanTask,
  NewTaskChecklistInput,
  TaskCardColor,
  TaskVariant,
} from "./kanban";
import type { OptimisticActionResult } from "@/types/global/optimistic-sync";

export interface MoveTaskPayload {
  kind: "moveTask";
  sprintId: string;
  taskId: string;
  toColumnId: string;
  beforeTaskId: string | null;
  afterTaskId: string | null;
}

export interface TaskFields {
  title?: string;
  description?: string;
  priority?: string;
  difficulty?: string;
  points?: number;
  type?: string;
  skillCategoryId?: string;
  deadline?: string;
  codevId?: string;
  sidekickIds?: string[];
  taskVariant?: TaskVariant;
  cardColor?: TaskCardColor;
  prLink?: string | null;
}

export interface CreateTaskPayload extends Omit<TaskFields, "title"> {
  kind: "createTask";
  sprintId: string;
  taskId: string;
  columnId: string;
  title: string;
  checklistItems?: NewTaskChecklistInput[];
  attachmentIds?: string[];
}

export interface UpdateTaskPayload extends TaskFields {
  kind: "updateTask";
  sprintId: string;
  taskId: string;
}

export interface DeleteTaskPayload {
  kind: "deleteTask";
  sprintId: string;
  taskId: string;
}

export interface CreateColumnPayload {
  kind: "createColumn";
  sprintId: string;
  columnId: string;
  name: string;
  color?: KanbanColumnColor;
}

export interface UpdateColumnPayload {
  kind: "updateColumn";
  sprintId: string;
  columnId: string;
  name: string;
  color?: KanbanColumnColor;
}

export interface DeleteColumnPayload {
  kind: "deleteColumn";
  sprintId: string;
  columnId: string;
}

export type KanbanMutationPayload =
  | MoveTaskPayload
  | CreateTaskPayload
  | UpdateTaskPayload
  | DeleteTaskPayload
  | CreateColumnPayload
  | UpdateColumnPayload
  | DeleteColumnPayload;

export interface KanbanBoardPatch {
  tasks?: KanbanTask[];
  removedTaskIds?: string[];
  columns?: KanbanColumn[];
  removedColumnIds?: string[];
  allowNewTasks?: boolean;
}

export type KanbanActionData = KanbanBoardPatch | KanbanBoardSnapshot;

export interface KanbanMovePreview {
  taskId: string;
  toColumnId: string;
  targetIndex: number;
}

export interface KanbanMoveBroadcast {
  mutationId?: string;
  taskId: string;
  toColumnId: string;
  beforeTaskId: string | null;
  afterTaskId: string | null;
}

export type KanbanRemoteEvent =
  | {
      kind: "task";
      eventType: "INSERT" | "UPDATE";
      task: KanbanTask;
      mutationId?: string;
    }
  | {
      kind: "task";
      eventType: "DELETE";
      taskId: string;
      mutationId?: string;
    }
  | {
      kind: "column";
      eventType: "INSERT" | "UPDATE";
      column: KanbanColumn;
      mutationId?: string;
    }
  | {
      kind: "column";
      eventType: "DELETE";
      columnId: string;
      mutationId?: string;
    }
  | { kind: "move"; move: KanbanMoveBroadcast };

export type KanbanMutationResult = OptimisticActionResult<
  KanbanActionData,
  KanbanBoardSnapshot
>;
