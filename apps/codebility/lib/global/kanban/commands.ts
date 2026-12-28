import { z } from "zod";

export const KANBAN_COMMAND_QUEUE = "kanban_commands";
export const KANBAN_COMMANDS_API = "/api/kanban/commands";

export const kanbanSnapshotApi = (boardId: string) =>
  `/api/kanban/boards/${boardId}/snapshot`;

const uuidSchema = z.string().uuid();

export const moveTaskIntentSchema = z.object({
  taskId: uuidSchema,
  toColumnId: uuidSchema,
  beforeTaskId: uuidSchema.nullable(),
  afterTaskId: uuidSchema.nullable(),
});

const taskFieldsSchema = {
  description: z.string().optional(),
  priority: z.string().optional(),
  difficulty: z.string().optional(),
  points: z.number().int().min(0).optional(),
  type: z.string().optional(),
  skillCategoryId: z.string().min(1).optional(),
  deadline: z.string().min(1).optional(),
  codevId: z.string().min(1).optional(),
  sidekickIds: z.array(z.string().min(1)).optional(),
};

const commandBase = {
  commandId: uuidSchema,
  boardId: uuidSchema,
};

export const kanbanCommandSchema = z.discriminatedUnion("type", [
  z.object({
    ...commandBase,
    type: z.literal("moveTasks"),
    payload: z.object({
      moves: z.array(moveTaskIntentSchema).min(1).max(100),
    }),
  }),
  z.object({
    ...commandBase,
    type: z.literal("createTask"),
    payload: z.object({
      taskId: uuidSchema,
      columnId: uuidSchema,
      title: z.string().trim().min(1),
      ...taskFieldsSchema,
    }),
  }),
  z.object({
    ...commandBase,
    type: z.literal("updateTask"),
    payload: z.object({
      taskId: uuidSchema,
      title: z.string().trim().min(1).optional(),
      ...taskFieldsSchema,
    }),
  }),
  z.object({
    ...commandBase,
    type: z.literal("deleteTask"),
    payload: z.object({ taskId: uuidSchema }),
  }),
  z.object({
    ...commandBase,
    type: z.literal("createColumn"),
    payload: z.object({ name: z.string().trim().min(1).max(60) }),
  }),
  z.object({
    ...commandBase,
    type: z.literal("updateColumn"),
    payload: z.object({
      columnId: uuidSchema,
      name: z.string().trim().min(1).max(60),
    }),
  }),
  z.object({
    ...commandBase,
    type: z.literal("deleteColumn"),
    payload: z.object({ columnId: uuidSchema }),
  }),
]);

export const kanbanCommandMessageSchema = kanbanCommandSchema.and(
  z.object({ actorId: z.string().min(1) }),
);

export const kanbanBoardEventRowSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  board_id: uuidSchema,
  revision: z.number().int().nonnegative(),
  command_id: uuidSchema,
  type: z.string(),
  status: z.enum(["applied", "failed"]),
  error: z.string().nullable().optional(),
  created_at: z.string().optional(),
});

export type KanbanCommand = z.infer<typeof kanbanCommandSchema>;
export type KanbanCommandMessage = z.infer<typeof kanbanCommandMessageSchema>;
export type KanbanBoardEventRow = z.infer<typeof kanbanBoardEventRowSchema>;
export type KanbanCommandType = KanbanCommand["type"];
