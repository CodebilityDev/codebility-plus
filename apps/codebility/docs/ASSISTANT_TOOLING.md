# Assistant tooling

This document maps the user-scoped assistant tool API to the implementation and records the deliberate limits.

## Tool surface

Input schemas are in [assistant-tools.schema.json](assistant-tools.schema.json). The model-facing tools are built in:

- `lib/global/assistant/tooling/read-tools.ts`
- `lib/global/assistant/tooling/write-tools.ts`
- `lib/global/assistant/tooling/member-tools.ts`

Every tool resolves identity from the session. No tool accepts a caller id. Every response uses the shared envelope in `tooling/response.ts` with `data`, optional `page`, and `meta`, or a typed error envelope.

## The 11 original limitations

| Limitation | Fixed by |
|---|---|
| 1. No user identity | `whoami` returns codev id, name, email, role, permissions, full-access flag, team ids, accessible project ids, task-management capability and timezone. |
| 2. No cross-project task query | `searchTasks` filters server-side across projects and supports aggregates. `getMyWork` answers "my tasks" in one call. |
| 3. Unbounded board responses | `getBoard` supports `include: "none" | "counts" | "compact"`, filters, fields, cursor and limit. Counts mode returns only column counts and a total. |
| 4. Writes cannot clear fields | `updateTask` patch fields are explicitly nullable. `null` clears, omitted leaves unchanged. |
| 5. No due date, title, description, labels | `createTask` and `updateTask` accept all of them. |
| 6. No create, comments, checklist | `createTask`, `addComment`, `addChecklistItem`, `toggleChecklistItem`. |
| 7. No cross-sprint move or reorder | `moveTask` accepts `toColumnId`, `toSprintId` and `position` (`start`, `end` or an integer). |
| 8. No bulk preview | `bulkApply` accepts up to 50 mixed operations and returns one aggregate proposal. |
| 9. No activity read | `getActivity` reads `task_activity` by project, task, actor, time and type. |
| 10. No project permission detail | `getProjectContext` returns `myRole` and `myPermissions` for up to 25 projects. |
| 11. No preferences | `getPreferences` and `setPreferences` use `assistant_preferences`. |

## Approval and idempotency

All write tools are previews. They validate the operation, resolve the task's current version, and store an `assistant_proposals` row. They do not mutate task data.

`executeProposal` is the only mutating tool. It:

- loads the proposal by id, scoped to the signed-in codev;
- rejects expired, cancelled, or missing proposals;
- ignores client-supplied summary, diff, blast radius, warnings and expiry;
- re-checks task version and target state;
- writes `task_activity`;
- stores the result so retries return the original response.

The approval card renders the summary, field diff, blast radius, warnings and expiry. A denial is reported as a cancelled action.

Proposals expire after five minutes.

## Authorization

- All tools run with `context.scope`, created from the session identity.
- Project reads call `assertProjectAccess`.
- Task writes require the kanban permission and a task-manager role through `assertTaskManager`.
- Full-access admins retain the same all-project visibility they have in the UI. They cannot act as another member or read another member's assistant conversation.
- Conversation storage is owner-only through RLS. No tool exposes conversation rows.
- No tool accepts raw SQL, shell commands, filesystem paths, account-management operations or another member's identity.
- Writes require the approval flow, even for admins.

## Data layer

Migration: `supabase/migrations/20261201_create_assistant_tooling_schema.sql`.

It adds:

- task linkage columns: `project_id`, `board_id`, `sprint_id`;
- `version` for optimistic concurrency;
- `labels`, `deleted_at` and a generated `search_vector`;
- indexes for assignee/due date, project/sprint/column/position, project updated-at, labels and text search;
- `assistant_proposals`, `assistant_idempotency`, `assistant_preferences`, `task_activity`, `task_checklist_items`;
- `member_open_tasks` as an ordinary security-invoker view.

The task trigger derives board, project and sprint from `kanban_column_id` and increments `version` on every update. That keeps existing UI writes compatible.

## Tests

```bash
pnpm --filter codebility test:unit
pnpm --filter codebility typecheck
pnpm --filter codebility lint
pnpm codebility:build
```

Vitest covers response envelopes, limits, cursor handling, truncation, scope authorization, tool contract snapshots, identity-free input schemas and bounded limit schemas.

## Column moves and sprints

A column-only move is constrained to the task's current board. Crossing boards or sprints requires `moveTask` with an explicit `toSprintId`. The planner now rejects a column-only move to a different board instead of silently re-deriving a sprint from the destination board.

A second migration, `20261202_preserve_task_sprint_on_column_move.sql`, hardens the database trigger so a same-board column move preserves a null sprint instead of deriving one. It was applied to the live database through the Supabase Management API. It is not recorded in the CLI migration history, so record it through your normal migration process when reconciling history.

## Task ticket codes

Creating a task also inserts a ticket code row. `20261203_task_ticket_codes_rls.sql` adds the matching RLS policy so authenticated task creators and admins can insert ticket codes. It was applied to the live database after the approval flow exposed a `42501` policy error.

## Known limits

- Attachments are not implemented because the live schema has no task attachment table. `getTask` returns an empty attachments list rather than inventing data.
- `member_open_tasks` is an ordinary view, not a materialized view. A per-row task trigger cannot safely refresh a materialized view; the view is backed by the new task indexes.
- Pagination cursors are opaque offset cursors, not keyset cursors. This is bounded but is the next performance upgrade for very large datasets.
- `bulkApply` preflights every operation before applying any change, but Supabase client calls are not a single database transaction. A server-side RPC is the next step for strict all-or-nothing semantics.
- Proposal execution is not protected by a database row lock, so two simultaneous approvals could both attempt execution. The version check prevents conflicting task writes, but a future RPC should claim the proposal atomically.
- The 50-project by 300-task benchmark is not run in CI because the repository has no test database fixture yet.
