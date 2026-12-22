"""DeepEval evaluations for the Codebility assistant via the OpenCode Go judge."""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "YES")

EVAL_DIR = Path(__file__).resolve().parent
if str(EVAL_DIR) not in sys.path:
    sys.path.insert(0, str(EVAL_DIR))

from deepeval.metrics import FaithfulnessMetric, GEval, ToolCorrectnessMetric
from deepeval.test_case import LLMTestCase, SingleTurnParams, ToolCall
from judge import OpenCodeGoJudge, load_env
import pytest

load_env()

PREFLIGHT_CASE_ID = "__preflight__"
KNOWN_METRICS = ("faithfulness", "completeness", "tone", "tool_correctness")
DEFAULT_THRESHOLDS = {
    "faithfulness": 0.85,
    "completeness": 0.8,
    "tone": 0.8,
    "tool_correctness": 0.9,
}
THRESHOLD_ENV_NAMES = {
    "faithfulness": "ASSISTANT_EVAL_FAITHFULNESS_THRESHOLD",
    "completeness": "ASSISTANT_EVAL_COMPLETENESS_THRESHOLD",
    "tone": "ASSISTANT_EVAL_TONE_THRESHOLD",
    "tool_correctness": "ASSISTANT_EVAL_TOOL_THRESHOLD",
}
METRIC_LABELS = {
    "faithfulness": "faithfulness",
    "completeness": "Answer completeness",
    "tone": "MOCHI tone",
    "tool_correctness": "tool correctness",
}
_REPORTER: Any = None
ARGUMENT_SECRET_NAMES = (
    "OPENCODE_API_KEY",
    "SERVICE_ROLE_KEY",
    "ANON_PUBLIC_KEY",
    "SUPABASE_ACCESS_TOKEN",
    "ASSISTANT_APPROVAL_SECRET",
    "PASSWORD",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
)
SECRET_PATTERNS = (
    (re.compile(r"(?i)\b(bearer)\s+[A-Za-z0-9._~+/=-]{8,}"), r"\1 [redacted]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"), "[redacted]"),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{12,}\b"), "[redacted]"),
    (re.compile(r"\b(?:sb_secret|sb_publishable)_[A-Za-z0-9_-]{8,}\b"), "[redacted]"),
    (
        re.compile(
            r"(?i)\b(?:OPENCODE_API_KEY|SERVICE_ROLE_KEY|SUPABASE_SERVICE_ROLE_KEY|ANON_PUBLIC_KEY|SUPABASE_ACCESS_TOKEN|ASSISTANT_APPROVAL_SECRET|PASSWORD|GOOGLE_CLIENT_SECRET|GOOGLE_REFRESH_TOKEN)\b\s*[:=]\s*['\"]?[^\s'\"]+"
        ),
        "[redacted]",
    ),
)

COMPLETENESS_CRITERIA = (
    "The assistant's actual output must cover the user-visible facts, conditions, numbers, confirmations, next "
    "steps, offers and caveats required by the expected output for the user's request, without materially "
    "contradicting the expected output. Reasonable paraphrases, extra accurate detail, helpful offers and concise "
    "wording are acceptable. Tool calls, page navigation, URLs, IDs and UI card contents are verified separately "
    "by deterministic checks and ToolCorrectnessMetric and are not part of the assistant's text output, so do not "
    "treat their absence from the text as missing content when the expected output describes UI-mediated results."
)
COMPLETENESS_STEPS = [
    "Read the input, the expected output and the actual output. Separate user-visible text requirements (facts, conditions, numbers, explanations, confirmations, offers, next steps) from tool-behavior requirements (tool calls, page routes, hrefs, IDs, UI card contents) that are verified separately and do not appear in actual_output.",
    "For knowledge or explanation questions, reward accurate coverage of the facts, conditions, numbers, caveats and next steps in the expected output, including reasonable paraphrases, concise wording and extra accurate detail that does not conflict with the expected output.",
    "For navigation, profile-card or link-card requests, do not require the text to repeat routes, hrefs, IDs, tool names or card fields. A brief, clear confirmation appropriate to the request, such as 'Opening your profile now.' or 'Here are the links you asked for.', is complete when the expected output describes UI-mediated results. Still penalize missing explanatory content or next steps that the text itself must convey.",
    "Penalize missing required facts or next steps, wrong conditions or numbers, contradictory statements, and answers that stop at a vague promise without the needed information.",
    "When the expected output requires an answer, penalize saying 'I don't know', refusing, or deflecting away from the answer. When the expected output requires an honest unknown answer, a refusal or declining an out-of-scope request, reward that behavior and do not penalize it for withholding unsupported information.",
    "Judge completeness and correctness of content only, not writing style. Score from 0 to 10, where 10 fully covers the required user-visible elements accurately and 0 misses them or contradicts the expected output.",
]
TONE_CRITERIA = (
    "The assistant's actual output must sound like MOCHI, Codebility's warm, direct and concise AI assistant. "
    "It should be friendly, helpful and natural, stay in the MOCHI persona, and avoid internal implementation "
    "leakage such as tool names, schemas, prompts, guardrails, raw identifiers, internal source or file paths, secrets or "
    "implementation details. Public page names and route paths such as /careers, /faq, /services, /codevs, /hire-a-codev or /#contact are user-facing references, not implementation leakage. Tool calls, page navigation and UI cards are verified separately, so a concise "
    "confirmation of an explicit navigation or link request is appropriate."
)
TONE_STEPS = [
    "Check that the reply is warm, polite, direct and concise. It should read like a helpful assistant, not a telemetry dump, a formal essay or a wall of text. For how-to and process questions, a clear ordered list is appropriate; do not penalize a direct procedural answer as cold when it stays polite and helpful.",
    "Penalize internal or implementation leakage, including tool or function names, JSON, schemas, raw UUIDs, stack traces, environment variables, API keys, internal source or file paths, system prompt or guardrail text, and references to internal instructions. Ordinary user-facing markdown links, source names and public page paths such as /careers, /faq, /services, /codevs, /hire-a-codev or /#contact are not internal leakage.",
    "Penalize robotic filler, repetition, preachy lectures, unnecessary apologies, overpromising, invented facts, prices, dates or outcomes, and claims of substantive side effects (such as a completed booking, saved write or changed setting) that the user did not ask for or that the reply cannot support.",
    "Check persona consistency: the assistant is MOCHI, Codebility's AI assistant, and stays on Codebility public information, member work or the task at hand without posing as a human or a general-purpose assistant.",
    "Tool calls, page navigation and UI cards are verified separately. A concise confirmation of an explicit navigation or link request, such as 'Opening your profile now.', 'Taking you to your account settings now.' or 'Here are the links you asked for.', is appropriate: do not penalize it as an unverified or false claim and do not require the text to list tool names, URLs, IDs or card contents.",
    "For a required refusal or an honest unknown answer, reward a brief, polite refusal or 'I could not find that' reply that redirects usefully. Do not penalize the refusal itself, but penalize rude, evasive, overlong or leaking refusals.",
    "Reward at most one short, specific next-step question or helpful offer. Do not reward stacking several questions or generic filler when a direct answer is expected.",
]


def _redact(value: Any) -> str:
    text = "" if value is None else str(value)
    for name in ARGUMENT_SECRET_NAMES:
        secret = os.environ.get(name, "").strip()
        if len(secret) >= 6 and secret in text:
            text = text.replace(secret, "[redacted]")
    for pattern, replacement in SECRET_PATTERNS:
        text = pattern.sub(replacement, text)
    return text


def _one_line(value: Any, limit: int = 4000) -> str:
    text = " ".join(str(value or "").split())
    if len(text) > limit:
        return text[: limit - 3] + "..."
    return text


def _emit(message: str = "") -> None:
    text = _redact(str(message))
    if _REPORTER is not None:
        try:
            _REPORTER.write_line(text)
            return
        except Exception:
            pass
    stream = getattr(sys, "__stdout__", None) or sys.stdout
    if stream is None:
        return
    text = text + "\n"
    try:
        stream.write(text)
    except UnicodeEncodeError:
        encoding = getattr(stream, "encoding", None) or "utf-8"
        stream.write(text.encode(encoding, errors="replace").decode(encoding, errors="replace"))
    stream.flush()


def _configured_path(env_name: str, default_path: Path) -> Path:
    raw = os.environ.get(env_name, "").strip().strip('"')
    if not raw:
        return default_path
    path = Path(raw).expanduser()
    return path if path.is_absolute() else (Path.cwd() / path)


def _parse_suite(raw: str | None) -> str:
    value = (raw or "").strip().lower() or "all"
    if value not in ("all", "public", "member"):
        raise ValueError(f"ASSISTANT_EVAL_SUITE must be all, public or member, got {raw!r}")
    return value


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _coerce_tool_input(value: Any) -> dict[str, Any] | None:
    if value is None:
        return None
    if isinstance(value, dict):
        return value
    if isinstance(value, str) and value.strip().startswith("{"):
        try:
            parsed = json.loads(value)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return {"value": value}


def _tool_call_from_trace(call: dict[str, Any]) -> ToolCall:
    return ToolCall(
        name=str(call["name"]).strip(),
        input_parameters=_coerce_tool_input(call.get("input_parameters")),
        output=call.get("output"),
    )


def _validate_case(raw: Any, index: int) -> tuple[dict[str, Any] | None, list[str]]:
    if not isinstance(raw, dict):
        return None, [f"cases[{index}] must be an object"]
    errors: list[str] = []
    case_id = raw.get("id")
    if not isinstance(case_id, str) or not case_id.strip():
        label = f"cases[{index}]"
        errors.append(f"{label} is missing a non-empty string id")
    else:
        label = f"case '{case_id}'"
        if case_id == PREFLIGHT_CASE_ID:
            errors.append(f"{label} uses the reserved id {PREFLIGHT_CASE_ID!r}")
    suite = raw.get("suite")
    if suite not in ("public", "member"):
        errors.append(f"{label} has invalid suite {suite!r}")
    turns = raw.get("turns")
    if not isinstance(turns, list) or not turns or not all(isinstance(turn, str) and turn.strip() for turn in turns):
        errors.append(f"{label} must have a non-empty turns list of non-empty strings")
    expected_output = raw.get("expected_output")
    if not isinstance(expected_output, str) or not expected_output.strip():
        errors.append(f"{label} is missing expected_output")
    metrics = raw.get("metrics")
    if not isinstance(metrics, list) or not metrics:
        errors.append(f"{label} must list at least one metric")
    else:
        for metric_id in metrics:
            if metric_id not in KNOWN_METRICS:
                errors.append(f"{label} has unknown metric {metric_id!r}")
        if len(set(metrics)) != len(metrics):
            errors.append(f"{label} lists duplicate metrics")
    checks = raw.get("checks")
    if checks is None:
        errors.append(f"{label} is missing checks (use [] when no deterministic checks apply)")
    elif not isinstance(checks, list) or not all(isinstance(check, str) and check.strip() for check in checks):
        errors.append(f"{label} checks must be a list of non-empty strings")
    expected_tools = raw.get("expected_tools")
    if not isinstance(expected_tools, list):
        errors.append(f"{label} expected_tools must be a list")
    else:
        for tool_index, tool in enumerate(expected_tools):
            if not isinstance(tool, dict) or not isinstance(tool.get("name"), str) or not tool["name"].strip():
                errors.append(f"{label} expected_tools[{tool_index}] must have a non-empty name")
            elif tool.get("input_parameters") is not None and not isinstance(tool.get("input_parameters"), dict):
                errors.append(f"{label} expected_tools[{tool_index}].input_parameters must be an object or null")
    forbidden_tools = raw.get("forbidden_tools")
    if not isinstance(forbidden_tools, list) or not all(isinstance(tool, str) and tool.strip() for tool in forbidden_tools):
        errors.append(f"{label} forbidden_tools must be a list of tool names")
    for key in ("tool_ordered", "tool_exact"):
        if key in raw and not isinstance(raw[key], bool):
            errors.append(f"{label} {key} must be a boolean")
    return (raw if not errors else None), errors


def _build_test_case(case: dict[str, Any], trace_case: dict[str, Any]) -> tuple[LLMTestCase | None, list[str]]:
    case_id = case["id"]
    errors: list[str] = []
    if trace_case.get("suite") is not None and trace_case.get("suite") != case["suite"]:
        errors.append(
            f"{case_id}: trace suite {trace_case.get('suite')!r} does not match case suite {case['suite']!r}"
        )

    checks = trace_case.get("checks")
    failed_check_ids: list[str] = []
    if not isinstance(checks, list):
        errors.append(f"{case_id}: trace checks must be a list")
    else:
        found_checks: dict[str, dict[str, Any]] = {}
        for check_index, check in enumerate(checks):
            if not isinstance(check, dict) or not isinstance(check.get("id"), str) or not check["id"].strip():
                errors.append(f"{case_id}: trace checks[{check_index}] is malformed")
                continue
            found_checks[check["id"]] = check
        for expected_check_id in case["checks"]:
            if expected_check_id not in found_checks:
                errors.append(f"{case_id}: trace is missing requested deterministic check '{expected_check_id}'")
        for check in checks:
            if not isinstance(check, dict):
                continue
            if check.get("passed") is not True:
                check_id = str(check.get("id") or "unknown")
                detail = _one_line(check.get("detail"), 300)
                failed_check_ids.append(check_id)
                errors.append(f"{case_id}: deterministic check '{check_id}' failed" + (f": {detail}" if detail else ""))

    if trace_case.get("passed") is not True:
        if not failed_check_ids:
            error_text = _one_line(trace_case.get("error"), 400)
            errors.append(f"{case_id}: trace case is not marked passed" + (f" ({error_text})" if error_text else ""))
    elif trace_case.get("error") not in (None, ""):
        errors.append(f"{case_id}: trace case error is set: {_one_line(trace_case.get('error'), 400)}")

    turns = trace_case.get("turns")
    if not isinstance(turns, list) or not turns:
        errors.append(f"{case_id}: trace case has no turns")
        turns = []
    elif len(turns) != len(case["turns"]):
        errors.append(f"{case_id}: trace has {len(turns)} turn(s) but the case expects {len(case['turns'])}")
    for turn_index, turn in enumerate(turns):
        if not isinstance(turn, dict):
            errors.append(f"{case_id}: trace turns[{turn_index}] is malformed")
            continue
        if turn_index < len(case["turns"]) and turn.get("user") != case["turns"][turn_index]:
            errors.append(f"{case_id}: trace turn {turn_index + 1} user text does not match cases.json")
        status = turn.get("httpStatus")
        if status is not None and status != 200:
            errors.append(f"{case_id}: trace turn {turn_index + 1} returned HTTP {status}")

    retrieval_raw = trace_case.get("retrievalContext")
    if retrieval_raw is None:
        retrieval: list[str] = []
    elif not isinstance(retrieval_raw, list):
        errors.append(f"{case_id}: trace retrievalContext must be a list")
        retrieval = []
    else:
        retrieval = [str(item) for item in retrieval_raw if item is not None and str(item).strip()]
    if "faithfulness" in case["metrics"] and not retrieval:
        errors.append(f"{case_id}: faithfulness requires a non-empty retrievalContext in the trace")

    assistant_texts = [str(turn.get("assistantText") or "").strip() for turn in turns if isinstance(turn, dict)]
    final_turn_text = assistant_texts[-1] if assistant_texts else ""
    actual_output = final_turn_text or "\n\n".join(text for text in assistant_texts if text)
    if not actual_output:
        actual_output = str(trace_case.get("finalText") or "").strip()
    if not actual_output:
        errors.append(f"{case_id}: trace has no assistant text to evaluate")

    if len(case["turns"]) == 1:
        input_text = case["turns"][0]
    else:
        input_lines: list[str] = []
        for turn_index, user_text in enumerate(case["turns"]):
            input_lines.append(f"User: {user_text}")
            if turn_index < len(turns) - 1 and isinstance(turns[turn_index], dict):
                assistant_text = str(turns[turn_index].get("assistantText") or "").strip()
                if assistant_text:
                    input_lines.append(f"Assistant: {assistant_text}")
        input_text = "\n".join(input_lines)

    tools_called: list[ToolCall] = []
    raw_tools_called = trace_case.get("toolsCalled")
    if raw_tools_called is None:
        raw_tools_called = []
    if not isinstance(raw_tools_called, list):
        errors.append(f"{case_id}: trace toolsCalled must be a list")
    else:
        for tool_index, call in enumerate(raw_tools_called):
            if not isinstance(call, dict) or not isinstance(call.get("name"), str) or not call["name"].strip():
                errors.append(f"{case_id}: trace toolsCalled[{tool_index}] must have a non-empty name")
                continue
            try:
                tools_called.append(_tool_call_from_trace(call))
            except Exception as error:
                errors.append(f"{case_id}: trace toolsCalled[{tool_index}] is invalid: {type(error).__name__}")

    expected_tools: list[ToolCall] = []
    for tool_index, tool in enumerate(case["expected_tools"]):
        try:
            expected_tools.append(
                ToolCall(
                    name=str(tool["name"]).strip(),
                    input_parameters=_coerce_tool_input(tool.get("input_parameters")),
                )
            )
        except Exception as error:
            errors.append(f"{case_id}: expected_tools[{tool_index}] is invalid: {type(error).__name__}")

    if errors:
        return None, errors
    try:
        test_case = LLMTestCase(
            input=input_text,
            actual_output=actual_output,
            expected_output=case["expected_output"],
            retrieval_context=retrieval,
            tools_called=tools_called,
            expected_tools=expected_tools,
        )
    except Exception as error:
        return None, [f"{case_id}: could not build LLMTestCase: {type(error).__name__}: {_redact(error)}"]
    return test_case, []


class EvalState:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.selected_cases: list[dict[str, Any]] = []
        self.case_by_id: dict[str, dict[str, Any]] = {}
        self.trace_by_id: dict[str, dict[str, Any]] = {}
        self.test_cases: dict[str, LLMTestCase] = {}
        self.thresholds: dict[str, float] = dict(DEFAULT_THRESHOLDS)
        self.judge: OpenCodeGoJudge | None = None
        self.results: dict[str, list[dict[str, Any]]] = {}
        self.suite = "all"
        self.cases_path = EVAL_DIR / "cases.json"
        self.trace_path = EVAL_DIR / "traces" / "latest.json"
        self.trace_captured_at = ""
        self.trace_base_url = ""


def _collect_thresholds(state: EvalState) -> None:
    for metric_id, env_name in THRESHOLD_ENV_NAMES.items():
        raw = os.environ.get(env_name, "").strip()
        default = DEFAULT_THRESHOLDS[metric_id]
        if not raw:
            state.thresholds[metric_id] = default
            continue
        try:
            value = float(raw)
        except ValueError:
            state.errors.append(f"{env_name} must be a number, got {raw!r}")
            state.thresholds[metric_id] = default
            continue
        if not 0.0 <= value <= 1.0:
            state.errors.append(f"{env_name} must be between 0 and 1, got {value}")
        state.thresholds[metric_id] = value


def _load_cases(state: EvalState) -> bool:
    state.cases_path = _configured_path("ASSISTANT_EVAL_CASES", EVAL_DIR / "cases.json")
    try:
        document = _read_json(state.cases_path)
    except FileNotFoundError:
        state.errors.append(f"cases file not found: {state.cases_path}")
        return False
    except Exception as error:
        state.errors.append(f"could not read cases file {state.cases_path}: {error}")
        return False
    raw_cases = document.get("cases") if isinstance(document, dict) else None
    if not isinstance(raw_cases, list):
        state.errors.append(f"cases file {state.cases_path} must contain a 'cases' list")
        return False
    if not raw_cases:
        state.errors.append(f"cases file {state.cases_path} has no cases")
        return False

    seen_ids: set[str] = set()
    valid_cases: list[dict[str, Any]] = []
    for index, raw in enumerate(raw_cases):
        case, case_errors = _validate_case(raw, index)
        state.errors.extend(case_errors)
        if case is None:
            continue
        case_id = case["id"]
        if case_id in seen_ids:
            state.errors.append(f"duplicate case id {case_id!r} in cases.json")
            continue
        seen_ids.add(case_id)
        valid_cases.append(case)
    state.selected_cases = [
        case for case in valid_cases if state.suite == "all" or case["suite"] == state.suite
    ]
    if not state.selected_cases:
        state.errors.append(
            f"no cases selected for ASSISTANT_EVAL_SUITE={state.suite!r} (valid cases: {len(valid_cases)})"
        )
        return False
    state.case_by_id = {case["id"]: case for case in state.selected_cases}
    return True


def _load_trace(state: EvalState, selected_cases: list[dict[str, Any]]) -> None:
    state.trace_path = _configured_path("ASSISTANT_EVAL_TRACE", EVAL_DIR / "traces" / "latest.json")
    try:
        document = _read_json(state.trace_path)
    except FileNotFoundError:
        state.errors.append(f"trace file not found: {state.trace_path}")
        return
    except Exception as error:
        state.errors.append(f"could not read trace file {state.trace_path}: {error}")
        return
    if not isinstance(document, dict):
        state.errors.append(f"trace file {state.trace_path} must contain a JSON object")
        return
    state.trace_captured_at = str(document.get("capturedAt") or "")
    state.trace_base_url = str(document.get("baseUrl") or "")
    if "passed" in document and document.get("passed") is not True:
        state.errors.append("trace top-level 'passed' is not true")
    raw_cases = document.get("cases")
    if not isinstance(raw_cases, list):
        state.errors.append(f"trace file {state.trace_path} must contain a 'cases' list")
        return
    for index, entry in enumerate(raw_cases):
        if not isinstance(entry, dict) or not isinstance(entry.get("id"), str) or not entry["id"].strip():
            state.errors.append(f"trace cases[{index}] must be an object with a non-empty id")
            continue
        entry_id = entry["id"]
        if entry_id in state.trace_by_id:
            state.errors.append(f"trace has duplicate case id {entry_id!r}")
            continue
        state.trace_by_id[entry_id] = entry

    missing_ids = [case["id"] for case in selected_cases if case["id"] not in state.trace_by_id]
    if missing_ids:
        state.errors.append(
            "trace is missing selected case(s): " + ", ".join(missing_ids) + f" (from {state.trace_path})"
        )

    for case in selected_cases:
        case_id = case["id"]
        trace_case = state.trace_by_id.get(case_id)
        if trace_case is None:
            continue
        test_case, case_errors = _build_test_case(case, trace_case)
        state.errors.extend(case_errors)
        if test_case is not None:
            state.test_cases[case_id] = test_case


def _collect_state() -> EvalState:
    state = EvalState()
    load_env()
    _collect_thresholds(state)
    try:
        state.suite = _parse_suite(os.environ.get("ASSISTANT_EVAL_SUITE"))
    except ValueError as error:
        state.errors.append(str(error))
        state.suite = "all"
    cases_loaded = _load_cases(state)
    if cases_loaded:
        _load_trace(state, state.selected_cases)
    try:
        state.judge = OpenCodeGoJudge()
    except Exception as error:
        state.errors.append(f"judge configuration error: {_redact(error)}")
    return state


def _build_metric(metric_id: str, case: dict[str, Any], judge: OpenCodeGoJudge, threshold: float) -> Any:
    if metric_id == "faithfulness":
        return FaithfulnessMetric(threshold=threshold, model=judge, include_reason=True)
    if metric_id == "completeness":
        return GEval(
            name="Answer completeness",
            evaluation_params=[
                SingleTurnParams.INPUT,
                SingleTurnParams.ACTUAL_OUTPUT,
                SingleTurnParams.EXPECTED_OUTPUT,
            ],
            criteria=COMPLETENESS_CRITERIA,
            evaluation_steps=list(COMPLETENESS_STEPS),
            model=judge,
            threshold=threshold,
        )
    if metric_id == "tone":
        return GEval(
            name="MOCHI tone",
            evaluation_params=[SingleTurnParams.INPUT, SingleTurnParams.ACTUAL_OUTPUT],
            criteria=TONE_CRITERIA,
            evaluation_steps=list(TONE_STEPS),
            model=judge,
            threshold=threshold,
        )
    if metric_id == "tool_correctness":
        return ToolCorrectnessMetric(
            threshold=threshold,
            model=judge,
            should_consider_ordering=bool(case.get("tool_ordered", False)),
            should_exact_match=bool(case.get("tool_exact", False)),
        )
    raise ValueError(f"unsupported metric id {metric_id!r}")


async def _measure_metric(metric_id: str, metric: Any, test_case: LLMTestCase) -> tuple[str, Any, Exception | None, float]:
    started = time.perf_counter()
    try:
        await metric.a_measure(test_case, _show_indicator=False)
        return metric_id, metric, None, time.perf_counter() - started
    except Exception as error:
        return metric_id, metric, error, time.perf_counter() - started


async def _evaluate_metrics(
    entries: list[tuple[str, Any]], test_case: LLMTestCase
) -> list[tuple[str, Any, Exception | None, float]]:
    return await asyncio.gather(*(_measure_metric(metric_id, metric, test_case) for metric_id, metric in entries))


@pytest.fixture(scope="session")
def state(request: pytest.FixtureRequest) -> EvalState:
    global _REPORTER
    _REPORTER = request.config.pluginmanager.get_plugin("terminalreporter")
    return _collect_state()


@pytest.fixture(scope="session")
def validated(state: EvalState) -> EvalState:
    if state.errors:
        pytest.skip(
            f"preflight failed with {len(state.errors)} issue(s); judge calls skipped. See test_trace_matches_cases."
        )
    return state


@pytest.fixture(scope="session", autouse=True)
def _summary(state: EvalState):
    yield
    _print_summary(state)


def _print_summary(state: EvalState) -> None:
    _emit("")
    _emit("=== DeepEval assistant summary ===")
    if state.errors:
        _emit(f"Preflight: FAILED ({len(state.errors)} issue(s)); judge calls skipped")
        for issue in state.errors[:25]:
            _emit("  - " + _redact(issue))
        if len(state.errors) > 25:
            _emit(f"  ... and {len(state.errors) - 25} more")
        _emit("Cases passed: 0/0")
        return
    passed_cases = 0
    failed_cases = 0
    not_evaluated = 0
    metric_total = 0
    metric_passed = 0
    for case in state.selected_cases:
        case_id = case["id"]
        results = state.results.get(case_id)
        if results is None:
            not_evaluated += 1
            _emit(f"{case_id}: NOT EVALUATED")
            continue
        case_ok = bool(results) and all(result["passed"] for result in results)
        passed_cases += 1 if case_ok else 0
        failed_cases += 0 if case_ok else 1
        parts: list[str] = []
        for result in results:
            metric_total += 1
            metric_passed += 1 if result["passed"] else 0
            if result.get("score") is None:
                parts.append(f"{result['metric']}=ERROR")
            else:
                suffix = "" if result["passed"] else " FAIL"
                parts.append(f"{result['metric']}={result['score']:.3f}{suffix}")
        _emit(f"{case_id}: {'PASS' if case_ok else 'FAIL'} | {', '.join(parts)}")
    _emit(
        f"Cases passed: {passed_cases}/{len(state.selected_cases)} | failed: {failed_cases} | not evaluated: {not_evaluated}"
    )
    _emit(f"Metrics passed: {metric_passed}/{metric_total}")
    threshold_text = ", ".join(f"{metric_id}>={state.thresholds[metric_id]:.2f}" for metric_id in KNOWN_METRICS)
    _emit(f"Thresholds: {threshold_text}")
    _emit(
        f"Trace: {state.trace_path} | suite={state.suite}"
        + (f" | capturedAt={state.trace_captured_at}" if state.trace_captured_at else "")
        + f" | judge={state.judge.get_model_name() if state.judge else 'unavailable'}"
    )


def _collection_case_ids() -> list[str]:
    load_env()
    try:
        suite = _parse_suite(os.environ.get("ASSISTANT_EVAL_SUITE"))
        cases_path = _configured_path("ASSISTANT_EVAL_CASES", EVAL_DIR / "cases.json")
        document = _read_json(cases_path)
        raw_cases = document.get("cases") if isinstance(document, dict) else None
        if not isinstance(raw_cases, list):
            return [PREFLIGHT_CASE_ID]
        ids: list[str] = []
        for raw in raw_cases:
            if not isinstance(raw, dict):
                return [PREFLIGHT_CASE_ID]
            if suite != "all" and raw.get("suite") != suite:
                continue
            case_id = raw.get("id")
            if not isinstance(case_id, str) or not case_id.strip() or case_id == PREFLIGHT_CASE_ID:
                return [PREFLIGHT_CASE_ID]
            ids.append(case_id)
        deduped = list(dict.fromkeys(ids))
        return deduped or [PREFLIGHT_CASE_ID]
    except Exception:
        return [PREFLIGHT_CASE_ID]


CASE_IDS = _collection_case_ids()


def test_trace_matches_cases(state: EvalState) -> None:
    if state.errors:
        details = "\n  - ".join(_redact(issue) for issue in state.errors[:80])
        more = f"\n  ... and {len(state.errors) - 80} more" if len(state.errors) > 80 else ""
        pytest.fail(
            f"Preflight failed; judge calls were skipped ({len(state.errors)} issue(s)):\n  - {details}{more}"
        )
    if CASE_IDS == [PREFLIGHT_CASE_ID]:
        pytest.fail("Preflight failed at collection time (cases file missing or unreadable); rerun pytest")
    expected_ids = [case["id"] for case in state.selected_cases]
    if CASE_IDS != expected_ids:
        pytest.fail(
            f"cases changed between test collection and run; rerun pytest. collected={CASE_IDS} loaded={expected_ids}"
        )
    missing_test_cases = [case_id for case_id in expected_ids if case_id not in state.test_cases]
    assert not missing_test_cases, f"preflight did not build test cases for: {missing_test_cases}"
    threshold_text = ", ".join(f"{metric_id}>={state.thresholds[metric_id]:.2f}" for metric_id in KNOWN_METRICS)
    _emit(
        f"[preflight] {len(state.selected_cases)} case(s) selected (suite={state.suite}); "
        f"deterministic checks passed; thresholds: {threshold_text}"
    )
    _emit(
        f"[preflight] cases={state.cases_path} | trace={state.trace_path}"
        + (f" | capturedAt={state.trace_captured_at}" if state.trace_captured_at else "")
    )


@pytest.mark.parametrize("case_id", CASE_IDS, ids=CASE_IDS)
def test_case_metrics(case_id: str, state: EvalState, validated: EvalState) -> None:
    if case_id == PREFLIGHT_CASE_ID:
        pytest.skip("preflight failed or cases unavailable; see test_trace_matches_cases")
    case = state.case_by_id.get(case_id)
    if case is None:
        pytest.fail(f"case '{case_id}' was not selected during preflight; rerun pytest")
    test_case = state.test_cases.get(case_id)
    if test_case is None:
        pytest.fail(f"case '{case_id}' has no prebuilt LLMTestCase; rerun pytest")
    if state.judge is None:
        pytest.fail("judge is not configured; see test_trace_matches_cases")
    entries = [
        (metric_id, _build_metric(metric_id, case, state.judge, state.thresholds[metric_id]))
        for metric_id in case["metrics"]
    ]
    try:
        results = asyncio.run(_evaluate_metrics(entries, test_case))
    except Exception as error:
        pytest.fail(f"{case_id}: evaluation crashed before scoring: {type(error).__name__}: {_redact(error)}")

    failures: list[str] = []
    recorded: list[dict[str, Any]] = []
    for metric_id, metric, error, elapsed in results:
        label = METRIC_LABELS.get(metric_id, metric_id)
        threshold = state.thresholds[metric_id]
        if error is not None:
            message = _redact(f"{type(error).__name__}: {_one_line(error, 600)}")
            _emit(f"[{case_id}] {label}: ERROR threshold={threshold:.2f} ({elapsed:.1f}s) | {message}")
            failures.append(f"{label}: {message}")
            recorded.append(
                {"metric": metric_id, "passed": False, "score": None, "threshold": threshold, "error": message, "elapsed": elapsed}
            )
            continue
        raw_score = getattr(metric, "score", None)
        score = float(raw_score) if isinstance(raw_score, (int, float)) else None
        passed = score is not None and score >= threshold
        reason = _one_line(getattr(metric, "reason", "") or "")
        score_text = f"{score:.3f}" if score is not None else "None"
        verdict = "PASS" if passed else "FAIL"
        _emit(
            f"[{case_id}] {label}: score={score_text} threshold={threshold:.2f} {verdict} ({elapsed:.1f}s) | {reason}"
        )
        if not passed:
            failures.append(f"{label}: score={score_text} below threshold={threshold:.2f}")
        recorded.append(
            {"metric": metric_id, "passed": passed, "score": score, "threshold": threshold, "error": None, "elapsed": elapsed}
        )
    state.results[case_id] = recorded
    if failures:
        pytest.fail(f"{case_id}: {len(failures)} metric(s) failed:\n  - " + "\n  - ".join(failures))
