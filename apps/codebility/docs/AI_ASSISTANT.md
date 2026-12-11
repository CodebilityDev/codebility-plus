# AI Assistant

The Codebility assistant has a member endpoint and a public endpoint. Both stream from the OpenCode Go gateway with the Vercel AI SDK. This page covers environment configuration, the database objects the assistant needs, and the limits the server enforces.

## Environment variables

| Variable | Scope | Purpose |
|---|---|---|
| `OPENCODE_API_KEY` | server only | Authenticates requests to the OpenCode Go gateway |
| `ASSISTANT_APPROVAL_SECRET` | server only | Signs member tool approval requests; required only for the member assistant |
| `ASSISTANT_MODEL_ID` | server only, optional | Overrides the model id. Defaults to `deepseek-v4.1-flash`. |

None of these values belong in source control. Set `OPENCODE_API_KEY` for both assistants, `ASSISTANT_APPROVAL_SECRET` for the member assistant, and optionally `ASSISTANT_MODEL_ID` in `apps/codebility/.env.local` and the deployment environment. `turbo.json` lists them in `globalEnv`, so changes invalidate the task cache.

`lib/global/assistant/config.ts` reads these values when a function is called. Importing the module does not require them, so builds and route bundles work without them. A request that needs the model without `OPENCODE_API_KEY` fails at that call.

## Applying the migration

The schema lives in `supabase/migrations/20261128_create_assistant_tables.sql`. Apply it the same way as any other migration:

```bash
cd apps/codebility
supabase db push
```

Or paste the file into the Supabase SQL editor. The migration creates:

- `assistant_conversations`, one row per member with a unique `codev_id`
- `assistant_messages`, keyed by the UI message id with `parts` as `jsonb`
- `assistant_rate_limits`, keyed by `(key, window_start)`
- RLS policies for the conversation and message tables
- `assistant_messages_conversation_created_at_idx`
- the `consume_assistant_rate_limit` function

After applying it, regenerate `types/global/supabase.ts` from the live schema. Until then the file carries the three tables and the function by hand, in the shape the generator produces.

## Model

| Setting | Value |
|---|---|
| Model id | `deepseek-v4.1-flash` by default, or `ASSISTANT_MODEL_ID` |
| Base URL | `https://opencode.ai/inference/go/openai/v1` |

`getAssistantModel(sessionId)` builds an OpenAI-compatible provider with the session id in the `x-opencode-session` header. Members pass their conversation id as the session id. Tool approvals use `ASSISTANT_APPROVAL_SECRET` in the route's `experimental_toolApprovalSecret` option, so a tampered approval fails verification.

## Rate limits

Both endpoints use the same fixed window of five minutes. The window is derived from `clock_timestamp()` inside the database, so app servers do not need synchronised clocks.

| Audience | Limit | Key |
|---|---|---|
| Member | 30 requests | `member:<codev id>` |
| Public | 12 requests | `public:<identifier>` |

`consume_assistant_rate_limit(p_key, p_limit, p_window_seconds)` increments the counter for the current window in one statement and returns `allowed`, `remaining` and `reset_at`. The counter keeps incrementing after the limit is reached, so `remaining` stays at zero and `reset_at` reports when the window ends.

`lib/global/assistant/rate-limit.ts` maps the result to `AssistantRateLimitResult`. A failed RPC returns `{ ok: false, reason: "unavailable" }`, and a route should surface that as a 503 instead of calling the model. The limiter fails closed.

## Retention

- `getConversationHistory` reads messages from the last 90 days, oldest first, capped at 200 messages.
- `getConversationHistory` deletes messages older than 90 days before loading the remaining history.
- `assistant_conversations.summary` and `summary_through` store a compacted summary and the timestamp it covers. `updateConversationSummary` is the only writer.

## Clearing a conversation

`DELETE /api/assistant/home` clears the member conversation and resets its summary. The assistant panel exposes this as a trash action once a conversation has messages. Public history is tab-scoped and is cleared with the same action.

## Security

- Conversations are owner only: the RLS policy checks `auth.uid() = codev_id` for select, insert and update. Messages are reachable only through a conversation owned by `auth.uid()`.
- `assistant_rate_limits` has RLS enabled with no policies, and `anon` and `authenticated` have no table privileges. Only the security definer function writes to it.
- `consume_assistant_rate_limit` runs as the definer with `search_path = ''`, validates its arguments and uses no dynamic SQL. Execute is revoked from `public` and granted to `anon` and `authenticated`.
- `lib/global/assistant/conversations.ts` always filters by `identity.userId`. It never reads or writes another member's rows, whatever the caller's role or `hasFullAccess` value.
- The public endpoint accepts a session id of 16 to 128 characters from `[A-Za-z0-9_-]` and rejects anything else before calling the model.
- The public assistant gets no member tools and no member data. Its prompt limits it to public information.

## Files

| File | Purpose |
|---|---|
| `lib/global/assistant/config.ts` | Model, base URL, env guards |
| `lib/global/assistant/contracts.ts` | Shared types between routes, tools and data code |
| `lib/global/assistant/conversations.ts` | Conversation and message persistence |
| `lib/global/assistant/rate-limit.ts` | Rate limit RPC wrapper |
| `lib/global/assistant/prompt.ts` | Member and public system prompts |
| `supabase/migrations/20261128_create_assistant_tables.sql` | Tables, policies, index and function |
