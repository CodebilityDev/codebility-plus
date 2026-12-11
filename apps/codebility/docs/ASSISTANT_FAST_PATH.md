# Assistant fast path

Deterministic commands are answered without a model call. The fast path runs inside `POST /api/assistant/home` before guard evaluation and before the model configuration check.

Code lives in `lib/global/assistant/fast-path/`:

- `commands.ts` parses read commands.
- `execute.ts` runs read commands.
- `write.ts` parses and resolves the create task command.
- `config.ts` reads the mode and exposes the gating helpers.
- `telemetry.ts` writes the structured event lines.

## Read commands

The message must match the whole command. Matching is case-insensitive, repeated whitespace is collapsed, and trailing `.`, `!` or `?` are ignored.

| Message | Result | Tool |
|---|---|---|
| `My tasks` | Open task counts, top tasks and suggestions | `getMyWork` |
| `Due today` or `My tasks due today` | Tasks assigned to the member with a due date of today | `searchTasks` |
| `Overdue`, `Overdue tasks` or `My overdue tasks` | Tasks assigned to the member past their due date | `searchTasks` |
| `My projects` or `List projects` | Accessible projects with status and counts | `listProjects` |
| `Recent activity` | Recent task activity | `getActivity` |
| `My access` or `Whoami` | Name, role, permissions and project access | `whoami` |
| `Search tasks <term>` or `Find task <term>` | Task search | `searchTasks` |

Search terms are 1 to 80 characters from lowercase letters, digits, spaces, `.`, `_` and `-` after normalization.

## Create task

The supported write command is:

```text
create a task titled "Fix login" in the Alpha project in the To do column
```

`create task titled` is also accepted, and the title quotes are optional. The title is limited to 200 characters. The project name and the column name must match an accessible project and a column on the active sprint board, case-insensitively and as a unique whole name.

A valid command returns a proposal card. Approving the card calls `POST /api/assistant/home/proposal` and executes the stored proposal. Declining the card is local to the widget.

An incomplete command, or a project, sprint or column that does not resolve uniquely, returns a clarification message instead of a proposal. A clarification is still a fast response and does not call the model.

## Mode

`ASSISTANT_FAST_PATH` controls what the route parses:

| Value | Read commands | Create task |
|---|---|---|
| `off` | disabled | disabled |
| `read` | enabled | disabled |
| `read_write` | enabled | enabled |

The default is `read_write`. Unset or any other value also resolves to `read_write`. The mode is read once per request.

The fast path does not need `OPENCODE_API_KEY` or `ASSISTANT_APPROVAL_SECRET`. Those are checked after the fast path attempts, so a request answered by the fast path works without model configuration. A request that falls through to the model without that configuration still returns 503.

## Response headers

| Header | Value |
|---|---|
| `x-assistant-fast-path` | `read` or `write` |
| `x-assistant-fast-path-tool` | Tool name. Absent on clarifications. |
| `server-timing` | `fastpath;dur=<ms>` |
| `x-assistant-conversation-id` | Conversation id, unchanged from the model path |
| `cache-control` | `no-store` |

`server-timing` uses the measured fast-path executor latency, not total request time. Authentication, rate limiting, conversation loading and message persistence are excluded. A clarification from the create task resolution carries the measured resolution latency. An incomplete create command parsed before execution has no executor latency and omits the header.

## Telemetry

Each event is one JSON line under the `[codebility:fast-path]` prefix:

```text
[codebility:fast-path] {"event":"hit","mode":"read_write","kind":"read","tool":"getMyWork","latencyMs":42,"textLength":8}
```

| Field | Meaning |
|---|---|
| `event` | `hit`, `miss` or `fallback` |
| `mode` | The active `ASSISTANT_FAST_PATH` mode |
| `kind` | `read` or `write`. Absent on a miss. |
| `tool` | Executed tool name. Absent on clarifications and misses. |
| `latencyMs` | Measured executor time, rounded to an integer |
| `textLength` | Length of the last user message. Never the text. |
| `errorCode` | Short code on fallback only |

A `hit` is a fast response. A `miss` is logged when the fast path is enabled, the last message is a normal user message with non-empty text, and neither enabled parser matched. Approval continuations and empty messages do not produce a miss. Mode `off` produces no fast-path events at all.

A `fallback` is logged when a parser matched but execution threw. The route reports the error, logs the short code, and continues to the guard and model path.

User text, message ids, conversation ids and identities are never logged. `textLength` is a length only. Tool executors also emit their own `assistant.fast_path` and `assistant.fast_proposal` lines under the same prefix with tool name, latency and success, and those lines never include user text either.

## Fallback

When a matched read or write command throws, for example because a tool is unavailable or returns an error envelope, the route:

1. Logs the fallback event with a short error code.
2. Reports the error through the normal error reporting path.
3. Continues to guard evaluation and the model path.

The model path may answer normally or refuse. If model configuration is missing, that request returns 503. The write fast path never partially applies a change: it only creates a proposal, and execution happens through the separate proposal endpoint.

## Latency expectations

A read command executes one read-only tool. A create task command resolves the project, sprint and board and previews the task, up to four tool calls. Both skip the model, so latency is dominated by database work. Expect tens to a few hundred milliseconds on warm data, against seconds for the model path. Because `server-timing` reports only the executor, compare it with the full request time separately.

## Limitations

- Exact grammar only. There is no free-form conversion and no paraphrase support.
- Due today and overdue use the current UTC day.
- No follow-up context. Every message is parsed on its own, so "do the same for Beta" is not a command.
- Project and column names must match exactly, ignoring case, and must resolve to one item. There is no fuzzy matching.
- The project needs an active sprint with a board, otherwise the route returns a clarification.
- Create task is the only write command. Updates, moves and deletes stay on the model path.
- Titles are limited to 200 characters.
- Search terms are limited to 80 characters from lowercase letters, digits, spaces, `.`, `_` and `-`.
- Declining a proposal is local to the widget and is not persisted. The stored proposal stays pending until it expires after five minutes.
- In `read` mode, create task commands fall through to the model path and count as a miss in telemetry.
- Fast-path telemetry is silent when the mode is `off`.
