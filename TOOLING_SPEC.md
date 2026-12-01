# Assistant tooling build spec

Status: implemented for the signed-in member assistant. See `apps/codebility/docs/ASSISTANT_TOOLING.md` for the implementation map and known limits.

## Goal

Build a user-scoped tool API for the embedded Codebility assistant. The API is consumed by an LLM, so it must be deterministic, typed, bounded, cheap per call and authorized from the session.

## Non-negotiables

1. Identity comes from the session. No tool accepts a caller id.
2. A member sees only projects they belong to. Full-access admins see what the app already allows them to see.
3. No tool can read another member's assistant conversation. Conversation RLS is owner-only.
4. Filters and counts execute in SQL, not in the model context.
5. Every list is paginated with a default limit, hard max, cursor and `hasMore`.
6. Responses have a size ceiling and a truncation marker instead of failing.
7. `"me"` resolves server-side.
8. Compound reads replace N+1 project, sprint and board loops.
9. Writes use optimistic concurrency.
10. Writes are previewed and executed only after explicit approval.
11. Errors are stable machine-readable codes.
12. No secrets, raw SQL, filesystem or account-management tools.

## Tool surface

Read tools: `whoami`, `listProjects`, `getProjectContext`, `listSprints`, `getBoard`, `searchTasks`, `getMyWork`, `getTask`, `getActivity`.

Preview/write tools: `createTask`, `updateTask`, `moveTask`, `addComment`, `addChecklistItem`, `toggleChecklistItem`, `bulkApply`, `getPreferences`, `setPreferences`, `executeProposal`.

All preview tools return a stored proposal. `executeProposal` is the only mutating tool and is approval-gated.

## Envelope

```ts
{
  data,
  page?: { nextCursor, hasMore, totalCount? },
  meta: { tookMs, cached, version, truncated? }
}
```

Errors return `data: null`, a stable `error.code`, a message and optional details.

## Authorization

- One shared scope resolver.
- Project reads pass `assertProjectAccess`.
- Task writes pass `assertTaskManager` and project access.
- No client-supplied actor or identity.
- Conversation access remains owner-only through RLS.
- Admin access matches the normal UI and does not grant impersonation.

## Approval

A write is two steps:

1. Preview returns `{ proposalId, expiresAt, summary, diff, blastRadius, warnings }` and stores the proposal.
2. `executeProposal` is approval-gated in the assistant UI, verifies owner/status/expiry/version/drift, applies the stored operation, writes activity and stores the result for replay.

A denied approval is a cancelled action.

## Data layer

Migration `apps/codebility/supabase/migrations/20261201_create_assistant_tooling_schema.sql` adds task linkage, versioning, labels, soft-delete, search vector, indexes, proposals, idempotency, preferences, activity and checklist tables.

## Verification

```bash
pnpm --filter codebility test:unit
pnpm --filter codebility typecheck
pnpm --filter codebility lint
pnpm --filter codebility check:auth
pnpm codebility:build
```

Machine-readable input schemas: `apps/codebility/docs/assistant-tools.schema.json`.
