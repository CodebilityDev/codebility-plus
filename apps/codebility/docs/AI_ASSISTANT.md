# AI Assistant

The Codebility assistant has a member endpoint and a public endpoint. Both stream from the OpenCode Go gateway with the Vercel AI SDK. This page covers environment configuration, the database objects the assistant needs, and the limits the server enforces.

## Environment variables

| Variable | Scope | Purpose |
|---|---|---|
| `OPENCODE_API_KEY` | server only | Authenticates requests to the OpenCode Go gateway |
| `ASSISTANT_APPROVAL_SECRET` | server only | Signs member tool approval requests; required only for the member assistant |
| `ASSISTANT_MODEL_ID` | server only, optional | Overrides the model id. Defaults to `hy4-flash`. |
| `ASSISTANT_EMBEDDING_MODEL_ID` | server only, optional | Overrides the knowledge embedding model. Defaults to `text-embedding-3-small`. |

None of these values belong in source control. Set `OPENCODE_API_KEY` for both assistants, `ASSISTANT_APPROVAL_SECRET` for the member assistant, and optionally `ASSISTANT_MODEL_ID` and `ASSISTANT_EMBEDDING_MODEL_ID` in `apps/codebility/.env.local` and the deployment environment. `turbo.json` lists them in `globalEnv`, so changes invalidate the task cache.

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

## Knowledge retrieval

The public knowledge layer uses pgvector with hybrid retrieval.

- Content lives in `docs/knowledge/public/` as Markdown with frontmatter. See `docs/knowledge/README.md` for authoring, chunking, and ingestion details.
- Migration `supabase/migrations/20261216_create_assistant_knowledge.sql` adds the `vector` extension, `knowledge_documents`, `knowledge_chunks`, RLS policies and the `match_knowledge_chunks` RPC.
- `scripts/ingest-knowledge.ts` parses, chunks and embeds documents through `text-embedding-3-small` at the OpenCode Go gateway, then replaces the document's chunks. Run `pnpm --filter codebility knowledge:ingest`. Use `--dry-run` to inspect chunks without API or database writes.
- `lib/global/assistant/knowledge/search.ts` embeds the query and calls `match_knowledge_chunks`. The SQL combines vector similarity with normalized Postgres full-text rank (vector similarity plus 0.25 times the keyword score), filters by audience, and returns the top passages with source pages. Defaults are five passages and a 0.4 similarity threshold.
- `searchCodebilityInfo` returns the passages in its tool result so the model answers from retrieved content in its own words. The visitor sees only the assistant reply, not a separate knowledge card, so the answer is not repeated. If retrieval returns nothing or fails, the tool returns the not-found answer; it does not fall back to a keyword index.
- The knowledge tables are read-only for `anon` and `authenticated` through RLS, limited to `audience = 'public'`. `service_role` writes during ingestion. The retrieval RPC runs as the caller, so RLS applies.
- Keep live or user-specific facts in assistant tools. Do not put member records, tasks, applicants, or project data into the knowledge base.

## Evaluations

A targeted DeepEval suite covers both the public and member assistants against the real HTTP endpoints and live tools.

- `evals/assistant/cases.json` holds the critical public and member scenarios, expected facts, expected tools and deterministic check settings.
- `scripts/eval-assistant.ts` runs each conversation through the real app, captures assistant text, tool calls and retrieved passages into `evals/assistant/traces/latest.json` (gitignored), and runs deterministic checks first. Public cases use a fresh forwarded caller per case. Member cases authenticate as the configured member account using a password or a service-role magic link.
- `evals/assistant/test_assistant.py` builds `LLMTestCase`s from cases and traces and runs four metrics: `FaithfulnessMetric` for hallucinations, `GEval` answer completeness for missed answers, `GEval` MOCHI tone for off-tone replies, and `ToolCorrectnessMetric` for bad tool decisions. Deterministic failures stop the suite before judge calls.
- The judge is `deepseek-v4.1-flash` through OpenCode Go with `OPENCODE_API_KEY`; `ASSISTANT_EVAL_JUDGE_MODEL` overrides it. Set `DEEPEVAL_TELEMETRY_OPT_OUT=YES`; no Confident AI login is used.
- Run `pnpm --filter codebility eval:assistant`, or split capture and test with `eval:assistant:capture` and `eval:assistant:test`. See `evals/assistant/README.md` for setup, environment variables, check ids and privacy notes.
- `.github/workflows/assistant-evals.yml` runs the suite nightly and on manual dispatch. It needs `OPENCODE_API_KEY`, `SERVICE_ROLE_KEY`, `ASSISTANT_APPROVAL_SECRET` and `ASSISTANT_EVAL_MEMBER_EMAIL` (or `EMAIL`) as repository secrets.

## Model

| Setting | Value |
|---|---|
| Model id | `hy4-flash` by default, or `ASSISTANT_MODEL_ID` |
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
| `lib/global/assistant/gateway.ts` | Shared gateway base URL and API key reader |
| `lib/global/assistant/contracts.ts` | Shared types between routes, tools and data code |
| `lib/global/assistant/conversations.ts` | Conversation and message persistence |
| `lib/global/assistant/rate-limit.ts` | Rate limit RPC wrapper |
| `lib/global/assistant/prompt.ts` | Member and public system prompts |
| `lib/global/assistant/knowledge/chunk-markdown.ts` | Frontmatter parser and heading-aware chunker |
| `lib/global/assistant/knowledge/embeddings.ts` | Gateway embedding client and batching |
| `lib/global/assistant/knowledge/search.ts` | Query embedding, RPC call, passage mapping and sources |
| `lib/global/assistant/public-knowledge.ts` | Founder detection and not-found fallback |
| `docs/knowledge/public/` | Curated public knowledge Markdown |
| `scripts/ingest-knowledge.ts` | Knowledge ingestion CLI |
| `scripts/search-knowledge.ts` | Retrieval CLI for testing and tuning |
| `scripts/eval-assistant.ts` | Capture runner for public and member assistant evaluations |
| `scripts/run-assistant-evals.mjs` | Capture plus DeepEval test runner |
| `evals/assistant/` | Cases, DeepEval judge, pytest suite and setup notes |
| `supabase/migrations/20261128_create_assistant_tables.sql` | Tables, policies, index and function |
| `supabase/migrations/20261216_create_assistant_knowledge.sql` | pgvector tables, RLS and hybrid retrieval RPC |
