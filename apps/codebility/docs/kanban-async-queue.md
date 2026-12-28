# Kanban async command queue

The Kanban board writes through a durable pgmq command queue that is processed inside Supabase by a `pg_cron` job. The client applies optimistic updates, `POST /api/kanban/commands` returns `202` after enqueueing, the scheduled database function commits each command in board order, and Supabase Realtime delivers committed board events back to every open board.

## Flow

```text
Client action
  -> optimistic Zustand update + pending command
  -> POST /api/kanban/commands
  -> Supabase RPC kanban_enqueue_command  ->  pgmq kanban_commands
  -> pg_cron job kanban-commands-processor (every second)
       select public.kanban_process_queue(10, 60, 5)
       lock board row
       apply command intent
       increment kanban_boards.revision
       insert kanban_board_events + kanban_command_results
       delete the queue message
  -> Realtime INSERT on kanban_board_events
  -> clients ack pending command, then fetch GET /api/kanban/boards/:boardId/snapshot
  -> reconnect / revision gap / missed ack: snapshot resync
```

Every processed command gets a board revision and exactly one event row, including failed commands. The client treats the snapshot as authoritative and uses events as the realtime wake-up. No Node worker or Postgres connection string is required.

## Components

| File | Role |
| --- | --- |
| `supabase/migrations/20261228_kanban_async_queue.sql` | Enables pgmq, creates `kanban_commands`, adds `kanban_boards.revision`, creates events/results tables, RLS, Realtime publication |
| `supabase/migrations/20261229_kanban_sql_processor.sql` | Adds the enqueue and process RPCs, command validation, atomic board updates, outcome handling, and internal grants |
| `supabase/migrations/20261230_kanban_pg_cron_scheduler.sql` | Enables pg_cron, adds the batched queue processor, and schedules the once-per-second job |
| `lib/global/kanban/service-client.ts` | Service-role Supabase client from `NEXT_PUBLIC_SUPABASE_URL` and `DB_SERVICE_ROLE` or `SERVICE_ROLE_KEY` |
| `lib/global/kanban/commands.ts` | Zod command/event schemas, queue name, API path constants |
| `app/api/kanban/commands/route.ts` | Authenticated, same-origin command enqueue endpoint |
| `app/api/kanban/boards/[boardId]/snapshot/route.ts` | Authenticated fresh snapshot endpoint with revision |
| `lib/global/kanban/board-snapshot.ts` | Fresh board snapshot reader |
| `hooks/home/kanban/use-kanban-realtime.ts` | Event subscription, command acknowledgement, snapshot resync |
| `hooks/home/kanban/use-kanban-actions.ts` | Optimistic move queue sending `moveTasks` commands |
| `components/home/kanban/TaskCreateDrawer.tsx` | Optimistic task create/update/delete commands |
| `hooks/home/kanban/use-column-actions.ts` | Optimistic column rename/delete and create commands |
| `store/home/kanban/kanban-store.ts` | Revision, pending command tracking, snapshot application |

## Setup

1. Apply the migrations in order: `20261228_kanban_async_queue.sql`, `20261229_kanban_sql_processor.sql`, then `20261230_kanban_pg_cron_scheduler.sql`. They are idempotent. The scheduler migration enables the `pg_cron` extension, grants the `postgres` role access to the `cron` schema, and schedules the job. If extension creation is not permitted from your SQL session, enable `pg_cron` from the Supabase Dashboard under Integrations, Cron (or Database, Extensions), then rerun that migration.
2. Make `NEXT_PUBLIC_SUPABASE_URL` and a service role key available to the Next.js server. The code accepts `DB_SERVICE_ROLE` first, then `SERVICE_ROLE_KEY`. Keep the service role key server-side only. No Postgres connection string is needed.
3. Ensure Supabase Realtime is enabled for the project. The first migration adds `kanban_board_events` to the `supabase_realtime` publication and gives authenticated project members `SELECT` through RLS.
4. Restart the Next.js app after applying the migrations and setting env vars.
5. Confirm the scheduled job is active by checking `cron.job` for `kanban-commands-processor`, or by opening Integrations, Cron in the Supabase Dashboard.

The scheduled job must be active for queued moves and edits to persist. If pg_cron is disabled or the job is removed, commands remain in `kanban_commands` and clients revert to the last persisted snapshot after a resync.

## Scheduled processor

`20261230_kanban_pg_cron_scheduler.sql` schedules:

```sql
select cron.schedule(
  'kanban-commands-processor',
  '1 second',
  'select public.kanban_process_queue(10, 60, 5)'
);
```

`kanban_process_queue` processes up to 10 messages per run, calling `kanban_process_next_command(60, 5)` for each until the queue is empty. pg_cron runs at most one instance of this job at a time. If a run takes longer than a second, pg_cron queues the next run rather than overlapping it.

The migration also schedules an hourly `kanban-cron-history-cleanup` job at minute 15 to delete `cron.job_run_details` rows older than 3 days.

Useful checks:

```sql
select jobid, jobname, schedule, active from cron.job where jobname = 'kanban-commands-processor';
select jobid, status, return_message, start_time, end_time from cron.job_run_details order by start_time desc limit 10;
```

## Commands

`POST /api/kanban/commands` accepts `{ commandId, boardId, type, payload }` and returns `202 { commandId }` after the `kanban_enqueue_command` RPC queues it.

- `moveTasks`: `{ moves: [{ taskId, toColumnId, beforeTaskId, afterTaskId }] }`
- `createTask`: client-generated `taskId`, `columnId`, `title`, optional task fields
- `updateTask`: `taskId`, optional task fields
- `deleteTask`: `taskId`
- `createColumn`: `name` (id generated by the database)
- `updateColumn`: `columnId`, `name`
- `deleteColumn`: `columnId`

The endpoint requires the `kanban` permission, a task-manager role, board project access, and same-origin browser requests. `kanban_process_next_command` locks the board row, validates and applies the command in a subtransaction, enforces idempotency through `kanban_command_results.command_id`, and returns the outcome to the scheduler.

## Failure and retry behavior

- Expected command errors (missing task, out-of-board entity, invalid target) roll back the command changes, increment the board revision, write a `failed` event and result, remove the message, and produce a toast on subscribed clients.
- Unexpected database errors roll back the command changes and leave the message queued with an incremented `read_ct` and a new visibility timeout. The next cron runs skip it until the timeout expires. Once read attempts reach the maximum (`p_max_reads`, default 5), the RPC records a failed event/result and removes the message when it can.
- If recording the outcome or deleting the message fails, the RPC returns `retrying` without deleting the message. Outcomes already committed are handled as duplicates on the next read.
- Invalid queue messages are removed without emitting an event.
- The client resyncs a fresh snapshot after the last pending command is acknowledged, on every Realtime resubscribe, after a revision gap, and through a 4.5 second fallback timer if pending acknowledgements go missing.
- `getSprintSummary` and the project page sprint labels are computed fresh rather than cached so queue writes do not leave derived metrics stale. The board page snapshot is also fresh; the hours-long board cache was removed.

## Limitations and follow-up

- **Direct writers bypass the queue.** Legacy Server Actions in `actions/home/kanban/` and assistant write tools in `lib/global/assistant/tooling/write-tools.ts` write tasks or columns directly. Those writes do not bump revision or emit board events, so open boards will not see them through Realtime until a resync or reload. Route future writers through the command API.
- **Scheduler dependency.** Processing depends on pg_cron being enabled and the `kanban-commands-processor` job being active. If the job is missing or failing, writes stay queued and optimistic UI reverts when a snapshot resync arrives. Monitor `cron.job_run_details`.
- **Scheduling granularity.** The scheduler runs once per second and processes up to 10 commands per run. Heavy bursts or slow database operations can add latency. The 4.5 second client fallback can briefly roll optimistic state back if a command has not yet committed; the next event or 30 second health resync corrects it.
- **Event retention.** `kanban_board_events` grows with every processed command. The scheduler prunes `cron.job_run_details` after 3 days, but board events have no retention job yet. Add one (for example, keep 7 days of events). The snapshot fetch is authoritative, so pruning old events is safe.
- **Clearing optional task fields.** The edit form sends omitted values for cleared optional fields (`description`, `deadline`, assignee, sidekicks), which the command schema treats as unchanged. Clearing these fields is not supported yet.
- **No actor re-check.** Authorization is enforced when enqueuing; the processor stores `actorId` in the message but does not re-query role or project membership before applying. Re-check in the SQL function if permissions can be revoked inside the queue window.
- **Verification before enabling.** Apply the migrations and verify the pg_cron job runs a test command successfully before relying on the queue in production.