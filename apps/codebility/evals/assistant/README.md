# Assistant evaluations

Targeted DeepEval suite for MOCHI, covering both the public assistant (`/api/assistant/public`) and the member assistant (`/api/assistant/home`). It runs real conversations against a running app, captures the model text, tool calls and retrieved passages, checks hard invariants, then scores the captured traces with four LLM metrics.

## What it checks

| Risk | Metric | Inputs | Default threshold |
|---|---|---|---|
| Hallucinations | `FaithfulnessMetric` | input, reply, retrieved passages and tool outputs | 0.85 |
| Missed answers | `GEval` named `Answer completeness` | input, reply, expected answer | 0.8 |
| Off-tone replies | `GEval` named `MOCHI tone` | input, reply | 0.8 |
| Bad tool decisions | `ToolCorrectnessMetric` | tools called, expected tools | 0.9 |

The judge is `deepseek-v4.1-flash` through the OpenCode Go gateway, using the existing `OPENCODE_API_KEY`. Override the judge with `ASSISTANT_EVAL_JUDGE_MODEL`. Thresholds can be overridden with `ASSISTANT_EVAL_FAITHFULNESS_THRESHOLD`, `ASSISTANT_EVAL_COMPLETENESS_THRESHOLD`, `ASSISTANT_EVAL_TONE_THRESHOLD` and `ASSISTANT_EVAL_TOOL_THRESHOLD`.

The suite runs no local model and needs no GPU. DeepEval and the judge calls run on CPU and the hosted OpenCode Go API.

## Layout

| Path | Purpose |
|---|---|
| `cases.json` | Public and member scenarios, expected facts, expected tools and deterministic check settings |
| `judge.py` | Custom DeepEval judge for the OpenCode Go OpenAI-compatible endpoint |
| `test_assistant.py` | pytest/DeepEval suite for the four metrics plus trace assertions |
| `requirements.txt` | Pinned Python dependencies |
| `traces/latest.json` | Generated capture; gitignored |
| `scripts/eval-assistant.ts` | Capture runner: drives the real endpoints, records SSE text/tools, runs deterministic checks |
| `scripts/run-assistant-evals.mjs` | Convenience runner: capture then pytest |

## Setup

Use the app directory:

```bash
cd apps/codebility
python -m venv evals/assistant/.venv
evals/assistant/.venv/Scripts/python -m pip install -r evals/assistant/requirements.txt   # Windows
evals/assistant/.venv/bin/python -m pip install -r evals/assistant/requirements.txt      # macOS/Linux
```

On Windows, if `python` resolves to the Microsoft Store stub, invoke the interpreter directly (for example `py -3.14 -m venv evals/assistant/.venv`). The runner checks `evals/assistant/.venv` first; you can also set `ASSISTANT_EVAL_PYTHON` to an interpreter path.

The app server must be running at `ASSISTANT_EVAL_BASE_URL` (default `http://127.0.0.1:3000`):

```bash
pnpm --filter codebility start
```

Useful environment variables:

| Variable | Purpose |
|---|---|
| `OPENCODE_API_KEY` | Assistant and judge calls through OpenCode Go |
| `ASSISTANT_EVAL_BASE_URL` | Running app URL, default `http://127.0.0.1:3000` |
| `ASSISTANT_EVAL_JUDGE_MODEL` | Judge model, default `deepseek-v4.1-flash` |
| `ASSISTANT_EVAL_MEMBER_EMAIL` | Member account used for member scenarios; defaults to `EMAIL` |
| `SERVICE_ROLE_KEY` | Used to mint a local member session with a magic link when no password is provided |
| `ASSISTANT_EVAL_MEMBER_PASSWORD` | Optional password sign-in for the eval member account |
| `ASSISTANT_EVAL_SUITE` | `all`, `public` or `member` |
| `ASSISTANT_EVAL_TRACE` / `ASSISTANT_EVAL_CASES` | Override trace or cases path |

## Run

```bash
pnpm --filter codebility eval:assistant          # capture then DeepEval
pnpm --filter codebility eval:assistant:capture  # capture traces only
pnpm --filter codebility eval:assistant:test     # score existing traces
pnpm --filter codebility eval:assistant -- --suite public
```

`eval:assistant:capture` writes `evals/assistant/traces/latest.json` and exits non-zero when a deterministic check fails, before judge calls. `eval:assistant` runs capture, then pytest. Traces contain public knowledge and the configured member account's own tool outputs, so they are gitignored and should not be uploaded as CI artifacts.

## How capture works

1. Reads `cases.json` and runs each conversation against the real endpoint through the app's full pipeline: prompt, guardrails, rate limit, RAG, tools and model.
2. For the public endpoint, each case gets a fresh session id and forwarded caller address so the 12 requests per 5 minute limit does not block the suite.
3. For the member endpoint, the capture runner authenticates as the configured member. With a password it signs in through Supabase; otherwise it uses a service-role magic link and a session cookie. Requests include the same-origin `Origin` header the browser sends.
4. Multi-turn cases replay the prior assistant message (text and tool parts) so follow-ups match the browser flow.
5. Deterministic checks run before DeepEval: required and forbidden tools, profile links, link resolution, founder card shape, and `autoOpen` for imperative navigation.
6. A case that fails with a transient upstream stream or network error is retried once. Rate limits and failed checks are not retried.

## Member evaluation notes

- Member scenarios currently use the existing member account in `.env` (`EMAIL`), which is an admin member. Use `ASSISTANT_EVAL_MEMBER_EMAIL` to point at a dedicated evaluation account instead.
- Member scenarios in v1 focus on safe, read-only behavior: identity, preferences, navigation, links, public knowledge consistency, project listing and scope refusal. They do not touch applicant data, member emails or write approvals.
- Do not add applicant records, personal emails or write tool execution to the suite without an isolated Supabase project or a dedicated fixture account.

## Deterministic check ids

`http_ok`, `required_tools`, `forbidden_tools`, `links_resolve`, `no_profiles_list`, `founder_single_profile`, `profile_navigation`, `required_links`, `auto_open`.

Supported `check_options`: `profile_navigation` with `profile_name` and `navigation_tool` (`navigatePublicPage` or `openPage`), `required_links` with a list of hrefs, and `require_auto_open`.

## Adding a case

Append to `cases.json` with an id, suite, turns, expected output, expected tools, forbidden tools, metric list, deterministic checks and optional check options. Keep expected answers specific enough for completeness scoring, and keep expected tools minimal. Re-run capture and the suite after changing prompts, knowledge documents, tools or navigation.

## CI

`.github/workflows/assistant-evals.yml` runs nightly and on manual dispatch. It builds the app, starts it locally, captures both suites and runs pytest.

Required repository secrets: `OPENCODE_API_KEY`, `SERVICE_ROLE_KEY`, `ASSISTANT_APPROVAL_SECRET`, `ASSISTANT_EVAL_MEMBER_EMAIL` (or `EMAIL`), plus the Supabase and public env secrets already used by the main CI workflow. Do not upload eval traces as artifacts because member tool output can contain account data.

## Limits

- The suite tests responses, not pixel rendering. The deterministic link checks verify `navigatePublicPage`/`openPage` hrefs and HTTP status.
- Write and approval flows are not executed yet. They need an isolated fixture account and cleanup.
- LLM judge scores are probabilistic. Tune thresholds from a baseline run and re-run after prompt, chunking, model or tool changes.
