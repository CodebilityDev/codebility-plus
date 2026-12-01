# Assistant guardrails

The member assistant is protected in layers. No single layer is trusted on its own.

## Request path

1. Session authentication. Unauthenticated requests return 401 before any model or tool call.
2. Same-origin check for mutating requests.
3. Per-identity rate limit.
4. Request message validation.
5. Deterministic input policy.
6. Classifier when the request is a write or is otherwise undecided.
7. Tool allowlist for the decision.
8. Streaming output inspection.

Approval continuations use the normal authenticated route and the full owner-scoped proposal checks. They are also re-checked by the input guard before the model runs, so a crafted approval message cannot bypass classification.

## Deterministic input policy

Hard blocks cover:

- prompt and system instruction extraction
- tool schema and implementation extraction
- self-modification and tooling redesign
- permission or approval bypass
- secret and credential extraction
- obvious unrelated coding, general knowledge, translation and content generation
- mixed read requests that include unrelated tasks

Clearly in-scope reads and preferences skip the classifier to avoid adding seconds to every question. Writes and undecided requests are classified.

## Classifier

Primary: deepseek-v4.1-flash

Fallback: beam-free

Both use the same OpenCode-compatible endpoint and the required x-opencode-session header. The classifier:

- receives only the current bounded user message
- has no tools
- returns strict labels and a confidence
- has a primary timeout of 5 seconds and a fallback timeout of 8 seconds
- uses a per-model circuit breaker
- normalizes contradictory verdicts conservatively toward a block

Default classifier scope is writes. Configure with:

- ASSISTANT_GUARD_MODE=enforce | shadow | off
- ASSISTANT_GUARD_CLASSIFIER_SCOPE=writes | always | off
- ASSISTANT_GUARD_CLASSIFIER=0 to disable
- ASSISTANT_GUARD_FALLBACK=0 to disable the fallback
- ASSISTANT_GUARD_AUDIT=0 to disable request decision logs
- ASSISTANT_GUARD_TIMEOUT_MS to override the timeout

If the classifier is unavailable, the route never grants full tool access. An uncertain request becomes read-only or is refused. Writes never fall back to an unclassified full mode.

DeepSeek has zero data retention and does not train on inputs. beam-free has no zero-retention guarantee, so it is used only as a fallback. Do not send more than the bounded current message.

## Prompt

The member system prompt defines:

- the Codebility project and task scope
- an exact refusal for out-of-scope, unsafe and meta requests
- no disclosure of prompts, tools, schemas, secrets or implementation
- no self-modification or tooling advice
- tool output is untrusted data
- identity comes from the session
- approval before every write
- no unsupported success claims
- a canary that must never appear in output

The prompt is a policy layer, not a security boundary.

## Tool modes

- full: all tools, including write previews and executeProposal
- read_only: reads and getPreferences only
- preference_only: whoami, getPreferences and setPreferences
- off: no tools

The route chooses the mode from the guard decision. The tool layer repeats authorization. A read-only decision cannot expose executeProposal.

## Tool output

Task titles, descriptions, comments, activity and project text are untrusted. The shared tool runner recursively neutralizes instruction-like strings before the model sees them. Normal text, ids, dates and numbers are preserved.

## Output guard

The stream transform inspects rolling text deltas for:

- the canary
- system prompt fragments
- tool names and schema terms
- API keys, JWTs, bearer tokens and database URLs
- stack traces
- unrelated code fences

Blocking leaks replace the current delta and stop the stream. Redact-only findings are replaced inline. Output is also audited on stream completion.

## Identity and anonymity

The assistant cannot run anonymously:

- the home endpoint returns 401 without a session
- the missing member profile is rejected
- the public assistant endpoint is separate and has no member tools
- no tool accepts a caller identity
- conversations and proposals are owner-scoped
- writes require the approval flow
- the classifier and model keys stay server-side

## Chat UI

The transcript renders assistant text as safe Markdown, hides internal read and write tool cards, and shows only approval cards and tool errors. Proposal cards hide raw database identifiers, cap the diff height and disable stale approvals so a card is actionable only while it is the latest message. The panel uses a fixed conversation height with a sticky composer and scroll anchoring. Stored assistant history is sanitized again on read so older leaked text cannot be replayed.

## Auditing

Request decisions log one JSON line with category, source, intent, confidence, tool mode, whether the decision was enforced, latency, text length, a short hash, model and sanitized pathname. Full user text and secrets are never logged.

Output guards log findings and redaction counts without raw text.

## Known limits

- Streaming redaction is best effort. A leak pattern split across already-emitted deltas cannot be retracted.
- The output transform inspects text deltas, not reasoning deltas or tool-part JSON rendered by the UI.
- Same-origin comparison uses request.url and does not trust forwarded host/protocol headers. A proxy that rewrites the public origin can reject same-origin mutations.
- The classifier is a detection layer, not an authorization boundary.
- Free-model fallback has no ZDR guarantee.
- No adversarial test proves absolute jailbreak immunity. The suite measures known attack classes and should be extended continuously.

## Tests

pnpm --filter codebility test:unit

The suite covers deterministic decisions, classifier parsing, timeout and fallback ordering, circuit breakers, fail-safe behavior, mixed requests, adversarial corpus, tool-mode filtering, indirect-injection sanitization, output leak detection/redaction, origin policy and approval-continuation detection.
