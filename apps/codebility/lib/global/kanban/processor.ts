import type { Pool, PoolClient } from "pg";
import type { KanbanCommand, KanbanCommandMessage } from "./commands";
import { KanbanCommandError, planTaskMoves } from "./plan";
import { POSITION_GAP, resolvePosition } from "../../../utils/global/kanban/position";

type CommandOf<T extends KanbanCommand["type"]> = Extract<
  KanbanCommand,
  { type: T }
>;

type MoveTasksPayload = CommandOf<"moveTasks">["payload"];
type CreateTaskPayload = CommandOf<"createTask">["payload"];
type UpdateTaskPayload = CommandOf<"updateTask">["payload"];
type DeleteTaskPayload = CommandOf<"deleteTask">["payload"];
type CreateColumnPayload = CommandOf<"createColumn">["payload"];
type UpdateColumnPayload = CommandOf<"updateColumn">["payload"];
type DeleteColumnPayload = CommandOf<"deleteColumn">["payload"];

interface TaskFieldInput {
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
}

const TASK_FIELD_COLUMNS: Record<keyof TaskFieldInput, string> = {
  title: "title",
  description: "description",
  priority: "priority",
  difficulty: "difficulty",
  points: "points",
  type: "type",
  skillCategoryId: "skill_category_id",
  deadline: "deadline",
  codevId: "codev_id",
  sidekickIds: "sidekick_ids",
};

export type KanbanCommandOutcome =
  | {
      status: "applied";
      commandId: string;
      boardId: string;
      revision: number;
    }
  | {
      status: "failed";
      commandId: string;
      boardId: string;
      revision: number;
      error: string;
    }
  | { status: "duplicate"; commandId: string }
  | { status: "board_missing"; commandId: string; boardId: string };

function collectTaskFields(payload: TaskFieldInput) {
  const columns: string[] = [];
  const values: unknown[] = [];

  for (const key of Object.keys(TASK_FIELD_COLUMNS) as (keyof TaskFieldInput)[]) {
    const value = payload[key];

    if (value === undefined) continue;

    columns.push(TASK_FIELD_COLUMNS[key]);
    values.push(value);
  }

  return { columns, values };
}

async function requireTaskOnBoard(
  client: PoolClient,
  taskId: string,
  boardId: string,
): Promise<void> {
  const result = await client.query(
    `select t.id
       from tasks t
       join kanban_columns c on c.id = t.kanban_column_id
      where t.id = $1
        and c.board_id = $2`,
    [taskId, boardId],
  );

  if (!result.rowCount) {
    throw new KanbanCommandError(
      `Task ${taskId} was not found on this board.`,
    );
  }
}

async function requireColumnOnBoard(
  client: PoolClient,
  columnId: string,
  boardId: string,
): Promise<void> {
  const result = await client.query(
    "select id from kanban_columns where id = $1 and board_id = $2",
    [columnId, boardId],
  );

  if (!result.rowCount) {
    throw new KanbanCommandError(
      `Column ${columnId} was not found on this board.`,
    );
  }
}

async function applyMoveTasks(
  client: PoolClient,
  boardId: string,
  payload: MoveTasksPayload,
): Promise<void> {
  const columnResult = await client.query<{ id: string }>(
    "select id from kanban_columns where board_id = $1",
    [boardId],
  );
  const boardColumnIds = columnResult.rows.map((row) => row.id);
  const moveTaskIds = [...new Set(payload.moves.map((move) => move.taskId))];
  const locatedResult = await client.query<{
    id: string;
    kanban_column_id: string;
    position: number | string;
  }>(
    `select t.id, t.kanban_column_id, t.position
       from tasks t
       join kanban_columns c on c.id = t.kanban_column_id
      where t.id = any($1::uuid[])
        and c.board_id = $2
        and t.is_archive = false`,
    [moveTaskIds, boardId],
  );
  const affectedColumnIds = [
    ...new Set([
      ...payload.moves.map((move) => move.toColumnId),
      ...locatedResult.rows.map((row) => row.kanban_column_id),
    ]),
  ];
  const columnTasks = await client.query<{
    id: string;
    kanban_column_id: string;
    position: number | string;
  }>(
    `select id, kanban_column_id, position
       from tasks
      where kanban_column_id = any($1::uuid[])
        and is_archive = false
      order by position asc, id asc`,
    [affectedColumnIds],
  );
  const changes = planTaskMoves({
    columnIds: boardColumnIds,
    tasks: columnTasks.rows.map((row) => ({
      id: row.id,
      columnId: row.kanban_column_id,
      position: Number(row.position),
    })),
    moves: payload.moves,
  });
  const updatedAt = new Date().toISOString();

  for (const change of changes) {
    const result = await client.query(
      `update tasks
          set kanban_column_id = $1,
              position = $2,
              updated_at = $3
        where id = $4
          and exists (
            select 1
              from kanban_columns c
             where c.id = tasks.kanban_column_id
               and c.board_id = $5
          )
        returning id`,
      [change.columnId, change.position, updatedAt, change.id, boardId],
    );

    if (!result.rowCount) {
      throw new KanbanCommandError(
        `Task ${change.id} was not found on this board.`,
      );
    }
  }
}

export function buildCreateTaskInsert(
  payload: CreateTaskPayload,
  position: number,
) {
  const fields = collectTaskFields({ ...payload, title: undefined });
  const columns = [
    "id",
    "kanban_column_id",
    "title",
    "position",
    ...fields.columns,
  ];
  const values = [
    payload.taskId,
    payload.columnId,
    payload.title,
    position,
    ...fields.values,
  ];
  const placeholders = values.map((_, index) => `$${index + 1}`);

  return {
    text: `insert into tasks (${columns.join(", ")}) values (${placeholders.join(", ")})`,
    values,
  };
}

async function applyCreateTask(
  client: PoolClient,
  boardId: string,
  payload: CreateTaskPayload,
): Promise<void> {
  await requireColumnOnBoard(client, payload.columnId, boardId);

  const existing = await client.query(
    "select 1 from tasks where id = $1",
    [payload.taskId],
  );

  if (existing.rowCount) {
    throw new KanbanCommandError(`Task ${payload.taskId} already exists.`);
  }

  const lastTask = await client.query<{ position: number | string }>(
    `select position
       from tasks
      where kanban_column_id = $1
      order by position desc
      limit 1`,
    [payload.columnId],
  );
  const lastPosition = lastTask.rows[0]
    ? Number(lastTask.rows[0].position)
    : null;
  const plan = resolvePosition(lastPosition, null);
  const insert = buildCreateTaskInsert(payload, plan.position);

  await client.query(insert.text, insert.values);
}

async function applyUpdateTask(
  client: PoolClient,
  boardId: string,
  payload: UpdateTaskPayload,
): Promise<void> {
  await requireTaskOnBoard(client, payload.taskId, boardId);

  const fields = collectTaskFields(payload);

  if (fields.columns.length === 0) return;

  const updatedAt = new Date().toISOString();
  const assignments = fields.columns.map(
    (column, index) => `${column} = $${index + 1}`,
  );
  assignments.push(`updated_at = $${fields.values.length + 1}`);
  const taskPlaceholder = `$${fields.values.length + 2}`;
  const boardPlaceholder = `$${fields.values.length + 3}`;
  const result = await client.query(
    `update tasks
        set ${assignments.join(", ")}
      where id = ${taskPlaceholder}
        and exists (
          select 1
            from kanban_columns c
           where c.id = tasks.kanban_column_id
             and c.board_id = ${boardPlaceholder}
        )
      returning id`,
    [...fields.values, updatedAt, payload.taskId, boardId],
  );

  if (!result.rowCount) {
    throw new KanbanCommandError(
      `Task ${payload.taskId} was not found on this board.`,
    );
  }
}

async function applyDeleteTask(
  client: PoolClient,
  boardId: string,
  payload: DeleteTaskPayload,
): Promise<void> {
  const result = await client.query(
    `delete from tasks t
           using kanban_columns c
     where t.id = $1
       and c.id = t.kanban_column_id
       and c.board_id = $2
     returning t.id`,
    [payload.taskId, boardId],
  );

  if (!result.rowCount) {
    throw new KanbanCommandError(
      `Task ${payload.taskId} was not found on this board.`,
    );
  }
}

async function applyCreateColumn(
  client: PoolClient,
  boardId: string,
  payload: CreateColumnPayload,
): Promise<void> {
  await client.query(
    `insert into kanban_columns (board_id, name, position)
     values (
       $1,
       $2,
       coalesce(
         (select max(position) from kanban_columns where board_id = $1),
         0
       ) + $3
     )`,
    [boardId, payload.name, POSITION_GAP],
  );
}

async function applyUpdateColumn(
  client: PoolClient,
  boardId: string,
  payload: UpdateColumnPayload,
): Promise<void> {
  const result = await client.query(
    `update kanban_columns
        set name = $1
      where id = $2
        and board_id = $3
      returning id`,
    [payload.name, payload.columnId, boardId],
  );

  if (!result.rowCount) {
    throw new KanbanCommandError(
      `Column ${payload.columnId} was not found on this board.`,
    );
  }
}

async function applyDeleteColumn(
  client: PoolClient,
  boardId: string,
  payload: DeleteColumnPayload,
): Promise<void> {
  await requireColumnOnBoard(client, payload.columnId, boardId);

  await client.query(
    "delete from tasks where kanban_column_id = $1",
    [payload.columnId],
  );

  const result = await client.query(
    "delete from kanban_columns where id = $1 and board_id = $2",
    [payload.columnId, boardId],
  );

  if (!result.rowCount) {
    throw new KanbanCommandError(
      `Column ${payload.columnId} was not found on this board.`,
    );
  }
}

async function applyKanbanCommand(
  client: PoolClient,
  message: KanbanCommandMessage,
): Promise<void> {
  switch (message.type) {
    case "moveTasks":
      return applyMoveTasks(client, message.boardId, message.payload);
    case "createTask":
      return applyCreateTask(client, message.boardId, message.payload);
    case "updateTask":
      return applyUpdateTask(client, message.boardId, message.payload);
    case "deleteTask":
      return applyDeleteTask(client, message.boardId, message.payload);
    case "createColumn":
      return applyCreateColumn(client, message.boardId, message.payload);
    case "updateColumn":
      return applyUpdateColumn(client, message.boardId, message.payload);
    case "deleteColumn":
      return applyDeleteColumn(client, message.boardId, message.payload);
  }
}

async function runCommandTransaction(
  pool: Pool,
  message: KanbanCommandMessage,
  apply: (client: PoolClient) => Promise<void>,
): Promise<KanbanCommandOutcome> {
  const client = await pool.connect();

  try {
    await client.query("begin");
    const boardResult = await client.query<{ revision: number }>(
      "select revision from kanban_boards where id = $1 for update",
      [message.boardId],
    );
    const board = boardResult.rows[0];

    if (!board) {
      await client.query("commit");
      return {
        status: "board_missing",
        commandId: message.commandId,
        boardId: message.boardId,
      };
    }

    const existing = await client.query(
      "select 1 from kanban_command_results where command_id = $1",
      [message.commandId],
    );

    if (existing.rowCount) {
      await client.query("commit");
      return { status: "duplicate", commandId: message.commandId };
    }

    let status: "applied" | "failed" = "applied";
    let failure: string | null = null;

    await client.query("savepoint kanban_apply");

    try {
      await apply(client);
      await client.query("release savepoint kanban_apply");
    } catch (error) {
      if (!(error instanceof KanbanCommandError)) throw error;

      await client.query("rollback to savepoint kanban_apply");
      status = "failed";
      failure = error.message;
    }

    const revision = Number(board.revision) + 1;

    await client.query(
      "update kanban_boards set revision = $1 where id = $2",
      [revision, message.boardId],
    );
    await client.query(
      `insert into kanban_board_events
         (board_id, revision, command_id, type, status, error)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        message.boardId,
        revision,
        message.commandId,
        message.type,
        status,
        failure,
      ],
    );
    await client.query(
      `insert into kanban_command_results
         (command_id, board_id, status, error, revision)
       values ($1, $2, $3, $4, $5)`,
      [
        message.commandId,
        message.boardId,
        status,
        failure,
        revision,
      ],
    );
    await client.query("commit");

    if (status === "failed") {
      return {
        status,
        commandId: message.commandId,
        boardId: message.boardId,
        revision,
        error: failure ?? "Command failed.",
      };
    }

    return {
      status,
      commandId: message.commandId,
      boardId: message.boardId,
      revision,
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export function processKanbanCommand(
  pool: Pool,
  message: KanbanCommandMessage,
): Promise<KanbanCommandOutcome> {
  return runCommandTransaction(pool, message, (client) =>
    applyKanbanCommand(client, message),
  );
}

export function recordKanbanCommandFailure(
  pool: Pool,
  message: KanbanCommandMessage,
  error: string,
): Promise<KanbanCommandOutcome> {
  return runCommandTransaction(pool, message, () => {
    throw new KanbanCommandError(error);
  });
}
