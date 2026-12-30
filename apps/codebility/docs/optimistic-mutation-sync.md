# Optimistic mutations and realtime sync

This document covers the client-side mutation layer used by Kanban: the generic FIFO/coalescing queue, `useOptimisticSync`, the versioned Server Action contract, and the Kanban adapter. It does not use a queue library or a background worker.

## Generic layer

### Action contract

`types/global/optimistic-sync.ts` defines the shared shape:

- `OptimisticActionInput<TPayload>`: `{ mutationId, baseVersion, payload }`.
- `OptimisticActionResult<TData, TConflict>`: `{ ok: true, data? }` or `{ ok: false, conflictData?, error? }`.
- `createMutationQueue` input/output types and the `useOptimisticSync` config/result types.

### Queue and coalescing

`lib/optimistic-queue.ts` exports `createMutationQueue`. Every enqueue carries a `scopeKey` and an `entityKey`.

- Scopes run FIFO one entry at a time through a promise chain. Different scopes run independently, so a slow board never blocks another board.
- Entries with the same scope and entity wait for `debounceMs` before dispatch. A newer intent replaces the pending payload and joins the same waiter group; intermediate payloads are discarded. Once an entry starts it is never coalesced, so the next intent queues behind it.
- Rapid moves of one task are one entity key. Moves of different tasks keep their own entries and timers, so coalescing one card does not delay another card.
- A rejected `execute` settles only its own entry. Later entries in the scope still run.
- `onQueueChange(snapshot)`, `onIdle()`, `pendingCount`, `isIdle()`, `subscribe`, `flush`, and `dispose` provide UI and revalidation hooks. `pendingEntityKeys` and `activeScopeKeys` are exposed on the snapshot.

### `useOptimisticSync`

`hooks/use-optimistic-sync.ts` wraps React 19 `useOptimistic` around an authoritative state value.

- `enqueue(payload)` creates the mutation id, records a pending mutation and its rollback snapshot, and runs `addOptimistic` plus the queue wait inside `startTransition`, so optimistic state stays visible while queued and in flight.
- `execute` computes `baseVersion` from the latest authoritative state at dispatch. Success and conflict snapshot merges happen inside the queue execution step, before the queue starts the next entry. This matters when one task is moved and then updated: the follow-up mutation sees the version returned by the move instead of the pre-move version.
- `pendingMutations`, `pendingMutationIds`, `pendingCount`, and `pendingEntityKeys` are exposed for pending styling. `isIdle` combines the queue snapshot and local pending records.
- `onIdle` schedules one deferred `revalidate()` at a timeout of zero. Revalidation is skipped if the queue is busy, pending records exist, or a newer mutation epoch started. This prevents a late read from overwriting a newer local action or realtime event.
- `reconcileRemoteEvent` runs against the latest authoritative state and pending map. Events can return `null` or the same state reference to be ignored.
- New `config.state` values (for example after an RSC refresh or sprint navigation) are committed through an effect, so the hook does not stay pinned to the first server snapshot. Server action results merged by the hook do not change the `config.state` reference, so refreshed props do not overwrite local success state.
- `onError` is guarded and de-duplicated per entity/message for 500 ms, so one coalesced drag burst produces one toast.

## Versioned Server Actions

`actions/home/kanban/tasks.ts` exposes `moveTask`, `createTask`, `updateTask`, and `deleteTask`. `actions/home/kanban/columns.ts` exposes `createColumn`, `updateColumn`, and `deleteColumn`. Each is a thin `"use server"` function that accepts `OptimisticActionInput` and returns `OptimisticActionResult<KanbanActionData, KanbanBoardSnapshot>`.

- Zod validates the input, including `mutationId` and `baseVersion`.
- Existing authorization helpers run before every write: `authorize("kanban")`, `requireTaskManager()`, and project access checks.
- Board and column ownership are resolved from the sprint, board, and `sprintId` in the payload. A task or column from another board is rejected.
- Task updates and moves compare `tasks.version`. Task updates use `.eq("version", baseVersion)` in the update and treat zero affected rows as a conflict. Column rename and delete compare `updated_at`. A mismatch returns `{ ok: false, conflictData: freshSnapshot }`.
- Creates accept client-generated UUIDs. A retry of an existing task or column on the same board is idempotent and returns the current snapshot; an id collision with another board is rejected.
- Deletes are idempotent: an already missing task or column returns the current snapshot.
- A successful write invalidates the board and Kanban project cache tags with `revalidateTag(tag, "max")`. Unlike `updateTag`, this does not make Next re-render the current route inside the action response, so the round trip stays small. The action returns a `KanbanBoardPatch` containing only the affected tasks or columns, including server versions, timestamps, and positions. The client applies that patch immediately through `applyKanbanBoardPatch`.
- Full board snapshots are still returned for conflicts, failures with canonical state, and idempotent retries, where the client must reconcile against the complete board.
- Independent Supabase queries run in parallel where possible: authorization and sprint resolution overlap, move task lookup overlaps with them, destination column checks and column task ordering run together, and `loadBoardSnapshot` fetches board, project, columns, and tasks in one parallel wave after the sprint lookup.
- Moves resolve position from `beforeTaskId` and `afterTaskId` against the current server ordering, not from a stale client index. Renumbering uses `POSITION_GAP` and `assignPositions`; renumbered row updates run in parallel and their updated rows are returned in the patch.
- `getKanbanSnapshot(sprintId)` in `actions/home/kanban/board.ts` is the read used by deferred revalidation.

Shared action helpers live in `lib/home/kanban/mutation-context.ts`: board resolution, idempotent snapshot results, conflict/failure snapshots, and cache invalidation.

## Kanban adapter

`utils/home/kanban/optimistic.ts` contains the pure helpers:

- `normalizeKanbanSnapshot` converts a snapshot into indexed records and sorted column/task lists.
- `applyKanbanBoardPatch` applies returned task rows, removed task ids, returned column rows, and removed column ids (including their tasks). It also accepts a full snapshot and normalizes it, which keeps conflict and idempotent responses on the same merge path.
- `applyKanbanOptimisticUpdate` and `applyKanbanPreviewMove` are pure reducers for all seven mutation kinds. They recompute positions and ordering locally, including renumbering when a gap is exhausted.
- `getKanbanEntityKey` uses operation-scoped keys (`task-move:<id>`, `task-update:<id>`, `task-create:<id>`, and so on). A move followed by an edit for the same task is therefore not merged into one payload, while repeated moves of that task do coalesce. Column operations use the same pattern.
- `getKanbanScopeKey` returns `board:<boardId>`, serializing all writes for the board while leaving other boards independent.
- `getKanbanBaseVersion` reads task `version`, column `updatedAt`, or `null` for creates. Task actions accept a nullable base version and turn an absent task into a failure or conflict snapshot instead of a validation-only error.
- `reconcileKanbanRemoteEvent` drops events for pending task/column ids, drops events whose `mutationId` matches a pending mutation, and compares task versions and column timestamps. Move broadcasts are applied by anchors against current state.
- `getPendingTaskIds` and `getPendingColumnIds` drive pending styling.

`providers/home/kanban/KanbanStoreProvider.tsx` replaces the old Zustand store. It exposes `useKanbanStore(selector)`, `useKanbanStoreApi()`, and the stable `KanbanStoreApi` used by the board, drawers, column menu, and realtime bridge. Ephemeral UI state (`activeTaskId`, connection) stays in React state; board data goes through `useOptimisticSync`.

Dragging uses `@dnd-kit`. Cards use `useDraggable` and `useDroppable` directly instead of `useSortable`/`SortableContext`, so no sortable measuring or derived-transform effect runs while the board re-renders. The `DragOverlay` follows the pointer and the hovered column is highlighted during the drag. Card order changes only when the drop handler enqueues the optimistic move, which derives before/after anchors from the current order. The board measures droppables with `MeasuringStrategy.BeforeDragging`; no droppable rectangles need to move mid-drag because card order is applied on drop. `KanbanMovePreview` and `applyKanbanPreviewMove` remain pure helpers for a future drag-over preview, but the current board does not mutate card order during drag-over.

### Database triggers

Task `version` is incremented by the `tasks_maintain_location` trigger on every update; move and edit actions rely on that value for conflict detection. Moving a task with an assignee, points, and a non-null `sidekick_ids` array into Done runs `award_task_points`. That function previously applied a regex directly to the `uuid` array elements, which raised PostgreSQL error `42883 operator does not exist: uuid ~* unknown`; migration `20261229_fix_award_task_points_sidekick_regex.sql` casts each element to text before the regex check and keeps the rest of the award logic unchanged.

## Rendering, caching, and loading

- The sprint page remains a Server Component and reads the board with `getBoard` from `lib/home/kanban/kanban-cached.ts`. The loader keeps the existing cache tags and now returns full task detail rows with `version` and column `updatedAt`.
- The route keeps its server `Suspense` boundary and page skeleton while the board loads.
- `KanbanBoardStage` is a small client boundary that lazy-loads the heavy `KanbanBoard` with `next/dynamic` (`ssr: false`). It wraps the board in the shared `ErrorBoundary` and a `Suspense` skeleton; errors are reported through `reportError`.
- `KanbanOverlays` lazy-loads the sprint, task, and column drawers. Each open drawer gets its own `ErrorBoundary` with a `SectionError` fallback and a `Suspense` boundary. Closing the modal unmounts the boundary so reopening retries.
- The provider, realtime bridge, breadcrumb, connection badge, and overlays remain in the page shell. Only the board and drawer internals are split out.

## Edge cases and limits

### Tab close, reload, and offline durability

The board uses IndexedDB as a local cache and outbox. `hooks/home/kanban/use-kanban-persistence.ts` stores a record in the `codebility-kanban` database, `boards` store, keyed by `${userId}:${sprintId}`. Each record holds the last server-confirmed `KanbanBoardState` plus the pending mutation payloads and their mutation ids. Cache writes are debounced by 250ms and failures are ignored so storage problems never break the board. `utils/home/kanban/kanban-cache.ts` builds and validates records.

When the browser goes offline, mutations wait for the `online` event instead of calling their Server Action. The optimistic overlay remains visible, the badge reads `Offline · queued`, and the pending payloads are written to IndexedDB. On reconnect the queue dispatches in order. If the page closes or reloads before then, the provider restores pending payloads from IndexedDB on mount, re-applies them optimistically, and replays them with their original mutation ids. Tests cover the offline queue, queued move persistence, reload replay, and reconnect reconciliation.

A mutation that already reached the server before the tab closed can still commit. Create is idempotent by task or column id; moves, updates, and deletes are version-checked and return a canonical conflict snapshot when another client changed the row first. A cold page load while the browser has no network still requires an app shell from a service worker or browser cache, which is not part of this layer. IndexedDB keeps an already-loaded board consistent and restores queued edits once the page and network are available.

### Partial rollback

Optimistic overlays are scoped to the queued payload, so a failed mutation rolls back only its own entity and leaves other pending entities visible. A canonical conflict snapshot replaces authoritative state and clears that mutation's overlay; other pending overlays are applied on top of the new base. Errors are isolated inside the queue, so later entries still run. A coalesced drag burst that fails settles every attached waiter and shows one de-duplicated error toast.

### Cross-column ordering

All mutations on a board share one scope, so a cross-column move, a task edit, and a column rename never overlap on the server. Per-entity coalescing keeps the latest intent for the dragged task while other tasks keep their own queue entries. Positions are derived on the server from anchors, and the server version check rejects a stale move instead of applying it out of order. The move renumber loop is a sequence of SQL statements rather than a single stored-procedure transaction; a database failure mid-renumber can leave some positions updated until a refresh or retry.

### Multi-tab and multi-user

The queue mutex is per browser tab and per board. Two tabs or two users can still submit concurrently; task version and column timestamp checks turn the loser into a conflict snapshot. Broadcast moves are optimistic, so if the origin tab's move fails after broadcasting, other tabs may keep the visual move until the next realtime event, revalidation, or refresh. A failed move does not broadcast a rollback. Cross-tab locking would need `BroadcastChannel` or `navigator.locks`, and server-side row locking would need a database function; neither is required for this layer.

### Realtime and revalidation

Supabase Realtime sends task changes, column changes filtered by `board_id`, and move broadcasts. Before subscribing, the realtime bridge awaits `supabase.auth.getSession()` and calls `supabase.realtime.setAuth(session.access_token)`. Without that step the channel can subscribe with the anon token: broadcasts still work, but RLS filters out every `postgres_changes` event. The channel is rebuilt on browser `online` and `offline` events and retried after channel errors while the browser is online, with generation guards so stale channel callbacks are ignored. Pending entities ignore incoming task/column events, which avoids echo loops and local flicker. The provider tracks when an incoming event was suppressed because its entity was pending, or when the socket is not live. It also marks missed events when the browser or socket disconnects. On queue idle, `getKanbanSnapshot` runs in those cases, or when a success returns no data; ordinary local mutations are already committed from their returned patch or conflict snapshot. When the channel returns to live after a disconnect, the provider also schedules a snapshot refresh, so changes broadcast while disconnected are merged. Snapshot results clear the missed-event flags because they are a fresh full board baseline. Unrelated task events are filtered by the column lookup so tasks from other boards do not enter the state.

## Checks

- Queue unit tests: `apps/codebility/lib/__tests__/optimistic-queue.test.ts`.
- Kanban reducer, version, and reconciliation tests: `apps/codebility/utils/home/kanban/__tests__/optimistic.test.ts`.
- Kanban cache record helpers: `apps/codebility/utils/home/kanban/__tests__/kanban-cache.test.ts`.
- `pnpm --filter codebility typecheck`.
- `pnpm --filter codebility lint`.
- `pnpm codebility:build` (Kanban routes remain Partial Prerender).
