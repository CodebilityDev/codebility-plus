"""Custom DeepEval judge for the OpenCode Go OpenAI-compatible gateway."""

from __future__ import annotations

import asyncio
import json
import os
import re
import uuid
from pathlib import Path
from typing import Any, List, Union, get_args, get_origin

os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "YES")

from deepeval.models import DeepEvalBaseLLM
from dotenv import load_dotenv
from openai import OpenAI
from pydantic import BaseModel, ValidationError

APP_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BASE_URL = "https://opencode.ai/inference/go/openai/v1"
DEFAULT_MODEL = "deepseek-v4.1-flash"
DEFAULT_TIMEOUT_SECONDS = 180.0
DEFAULT_MAX_RETRIES = 2
DEFAULT_TEMPERATURE = 0.0

JUDGE_SYSTEM_PROMPT = (
    "You are a strict, careful evaluator for an AI assistant evaluation. "
    "Follow the user's evaluation instructions exactly. When JSON is requested, "
    "reply with only one valid JSON value: no markdown fences, no commentary and no extra keys."
)

_VERDICT_ALIASES = {
    "true": "yes",
    "supported": "yes",
    "agree": "yes",
    "false": "no",
    "unsupported": "no",
    "contradicts": "no",
    "disagree": "no",
    "partial": "borderline",
    "partially": "borderline",
    "uncertain": "borderline",
    "unknown": "borderline",
    "unclear": "borderline",
}


def load_env() -> None:
    for name in (".env.local", ".env"):
        path = APP_ROOT / name
        if path.is_file():
            load_dotenv(path, override=False)


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return float(raw)
    except ValueError as error:
        raise RuntimeError(f"{name} must be a number, got {raw!r}") from error


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError as error:
        raise RuntimeError(f"{name} must be an integer, got {raw!r}") from error


def _list_element_type(field: Any) -> Any:
    annotation = field.annotation
    origin = get_origin(annotation)
    if origin in (list, List):
        args = get_args(annotation)
        return args[0] if args else None
    if origin is Union:
        for arg in get_args(annotation):
            if get_origin(arg) in (list, List):
                args = get_args(arg)
                return args[0] if args else None
    return None


def _is_list_field(field: Any) -> bool:
    annotation = field.annotation
    return annotation is list or get_origin(annotation) in (list, List)


def _load_json(text: str) -> Any:
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("judge returned an empty response")
    candidates = []
    fence = re.search(r"```(?:json)?\s*(.*?)```", cleaned, re.DOTALL | re.IGNORECASE)
    if fence:
        candidates.append(fence.group(1).strip())
    candidates.append(cleaned)
    decoder = json.JSONDecoder()
    for candidate in candidates:
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            pass
        for index, char in enumerate(candidate):
            if char in "{[":
                try:
                    value, _ = decoder.raw_decode(candidate[index:])
                    return value
                except json.JSONDecodeError:
                    continue
    raise ValueError("judge response did not contain valid JSON")


def _normalize_verdicts(data: Any) -> Any:
    if isinstance(data, list):
        raw = data
    elif isinstance(data, dict):
        if isinstance(data.get("verdicts"), list):
            raw = data["verdicts"]
        elif "verdict" in data:
            raw = [data]
        else:
            return data
    else:
        return data
    items = []
    for item in raw:
        if isinstance(item, str):
            items.append({"verdict": item})
            continue
        if not isinstance(item, dict):
            items.append(item)
            continue
        normalized = dict(item)
        verdict = normalized.get("verdict")
        if isinstance(verdict, str):
            key = verdict.strip().lower()
            normalized["verdict"] = _VERDICT_ALIASES.get(key, key)
        if normalized.get("reason") is None:
            normalized.pop("reason", None)
        items.append(normalized)
    return {"verdicts": items}


def _parse_score(value: Any) -> Any:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        match = re.search(r"-?\d+(?:\.\d+)?", value)
        if match:
            number = match.group(0)
            return float(number) if "." in number else int(number)
    return value


def _coerce_schema(schema: type[BaseModel], data: Any) -> BaseModel:
    fields = schema.model_fields
    list_fields = [name for name, field in fields.items() if _is_list_field(field)]
    first_error: Exception | None = None

    if "verdicts" in fields:
        try:
            return schema.model_validate(_normalize_verdicts(data))
        except ValidationError as error:
            first_error = error

    try:
        return schema.model_validate(data)
    except ValidationError as error:
        first_error = error

    if isinstance(data, list):
        for name in list_fields:
            try:
                return schema.model_validate({name: data})
            except ValidationError:
                pass
        if len(fields) == 1:
            name = next(iter(fields))
            try:
                return schema.model_validate({name: data})
            except ValidationError:
                pass

    if isinstance(data, str):
        for name in list_fields:
            element = _list_element_type(fields[name])
            if element is str:
                try:
                    return schema.model_validate({name: [data]})
                except ValidationError:
                    pass
        if len(fields) == 1:
            name = next(iter(fields))
            try:
                return schema.model_validate({name: data})
            except ValidationError:
                pass

    if isinstance(data, dict):
        for name in list_fields:
            if name in data:
                continue
            list_values = [value for value in data.values() if isinstance(value, list)]
            if len(list_values) == 1:
                try:
                    return schema.model_validate({name: list_values[0]})
                except ValidationError:
                    pass
        for name in list_fields:
            if name in data:
                continue
            try:
                return schema.model_validate({name: [data]})
            except ValidationError:
                pass
        lowered = {str(key).strip().lower(): value for key, value in data.items()}
        renamed = {}
        for name in fields:
            if name in data:
                renamed[name] = data[name]
            elif name.lower() in lowered:
                renamed[name] = lowered[name.lower()]
            elif name == "reason" and "explanation" in lowered:
                renamed[name] = lowered["explanation"]
        if renamed:
            if "score" in renamed:
                renamed["score"] = _parse_score(renamed["score"])
            if "score" in fields and "reason" in fields and "reason" not in renamed:
                renamed["reason"] = ""
            try:
                return schema.model_validate(renamed)
            except ValidationError:
                pass
        if "score" in fields:
            score = _parse_score(lowered.get("score", data.get("score")))
            if score is not None:
                reason = lowered.get("reason", lowered.get("explanation", ""))
                try:
                    return schema.model_validate({"score": score, "reason": "" if reason is None else str(reason)})
                except ValidationError:
                    pass

    if first_error is not None:
        raise first_error
    raise ValueError(f"judge response did not match {schema.__name__}")


def _schema_instruction(schema: type[BaseModel]) -> str:
    try:
        spec = schema.model_json_schema()
        spec.pop("title", None)
        for definition in spec.get("$defs", {}).values():
            definition.pop("title", None)
        compact = json.dumps(spec, separators=(",", ":"), ensure_ascii=True)
        return (
            "\n\nFor this call, respond with ONLY one valid JSON object matching this JSON schema: "
            + compact
        )
    except Exception:
        return "\n\nFor this call, respond with ONLY one valid JSON object and no extra text."


def _repair_prompt(schema: type[BaseModel], previous: str) -> str:
    return (
        "Your previous reply could not be parsed as the required JSON.\n"
        f"Previous reply:\n{previous[:2000]}\n\n"
        "Return ONLY one valid JSON object and nothing else."
        + _schema_instruction(schema)
    )


class OpenCodeGoJudge(DeepEvalBaseLLM):
    def __init__(
        self,
        model: str | None = None,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        temperature: float | None = None,
        timeout: float | None = None,
        max_retries: int | None = None,
        session: str | None = None,
    ):
        load_env()
        self._model_name = (
            model or os.environ.get("ASSISTANT_EVAL_JUDGE_MODEL", "").strip() or DEFAULT_MODEL
        )
        self._base_url = (
            base_url or os.environ.get("ASSISTANT_EVAL_JUDGE_BASE_URL", "").strip() or DEFAULT_BASE_URL
        ).rstrip("/")
        self._temperature = (
            _env_float("ASSISTANT_EVAL_JUDGE_TEMPERATURE", DEFAULT_TEMPERATURE)
            if temperature is None
            else float(temperature)
        )
        self._timeout = (
            _env_float("ASSISTANT_EVAL_JUDGE_TIMEOUT", DEFAULT_TIMEOUT_SECONDS)
            if timeout is None
            else float(timeout)
        )
        self._max_retries = (
            _env_int("ASSISTANT_EVAL_JUDGE_RETRIES", DEFAULT_MAX_RETRIES)
            if max_retries is None
            else int(max_retries)
        )
        self._session = (
            session
            or os.environ.get("ASSISTANT_EVAL_JUDGE_SESSION", "").strip()
            or f"assistant-evals-{uuid.uuid4().hex[:12]}"
        )
        resolved_key = (api_key or os.environ.get("OPENCODE_API_KEY", "")).strip()
        if not resolved_key:
            raise RuntimeError(
                "OPENCODE_API_KEY is not configured; set it in apps/codebility/.env or the environment"
            )
        self._api_key = resolved_key
        super().__init__(model=self._model_name)

    @property
    def base_url(self) -> str:
        return self._base_url

    def load_model(self) -> OpenAI:
        return OpenAI(
            api_key=self._api_key,
            base_url=self._base_url,
            timeout=self._timeout,
            max_retries=self._max_retries,
            default_headers={"x-opencode-session": self._session},
        )

    def get_model_name(self, *args: Any, **kwargs: Any) -> str:
        return self._model_name

    def supports_log_probs(self) -> bool:
        return False

    def supports_temperature(self) -> bool:
        return True

    def supports_structured_outputs(self) -> bool:
        return False

    def _messages(self, prompt: str, schema: type[BaseModel] | None) -> list[dict[str, str]]:
        system = JUDGE_SYSTEM_PROMPT
        if schema is not None:
            system += _schema_instruction(schema)
        return [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ]

    def _complete(self, messages: list[dict[str, str]]) -> str:
        response = self.model.chat.completions.create(
            model=self._model_name,
            messages=messages,
            temperature=self._temperature,
        )
        choices = getattr(response, "choices", None) or []
        if not choices:
            raise RuntimeError(f"Judge model {self._model_name} returned no choices")
        content = (getattr(choices[0].message, "content", None) or "").strip()
        if not content:
            raise RuntimeError(f"Judge model {self._model_name} returned an empty response")
        return content

    def _parse_schema(self, text: str, schema: type[BaseModel]) -> BaseModel:
        return _coerce_schema(schema, _load_json(text))

    def generate(
        self,
        prompt: str,
        schema: type[BaseModel] | None = None,
        **kwargs: Any,
    ) -> str | BaseModel:
        messages = self._messages(prompt, schema)
        text = self._complete(messages)
        if schema is None:
            return text
        try:
            return self._parse_schema(text, schema)
        except Exception as first_error:
            repair_messages = messages + [
                {"role": "assistant", "content": text},
                {"role": "user", "content": _repair_prompt(schema, text)},
            ]
            try:
                repaired = self._complete(repair_messages)
                return self._parse_schema(repaired, schema)
            except Exception:
                if os.environ.get("ASSISTANT_EVAL_DEBUG", "").strip() not in ("", "0", "false", "no"):
                    import sys

                    print(
                        f"[judge] schema parse fallback for {schema.__name__}: {type(first_error).__name__}: {str(first_error)[:200]}",
                        file=sys.stderr,
                    )
                return text

    async def a_generate(
        self,
        prompt: str,
        schema: type[BaseModel] | None = None,
        **kwargs: Any,
    ) -> str | BaseModel:
        return await asyncio.to_thread(self.generate, prompt, schema=schema)


_JUDGE: OpenCodeGoJudge | None = None


def get_judge() -> OpenCodeGoJudge:
    global _JUDGE
    if _JUDGE is None:
        _JUDGE = OpenCodeGoJudge()
    return _JUDGE


def reset_judge() -> None:
    global _JUDGE
    _JUDGE = None


class _SelfCheckSchema(BaseModel):
    score: int
    reason: str


def _self_check() -> None:
    load_env()
    judge = OpenCodeGoJudge()
    print(f"judge model: {judge.get_model_name()}")
    print(f"gateway: {judge.base_url}")
    raw = judge.generate("Reply with exactly one word: ready")
    print(f"raw response: {raw.strip()[:80]!r}")
    parsed = judge.generate(
        'Return ONLY JSON with keys "score" (integer 0-10) and "reason". '
        "Question: Is the CoDev program free? Answer: Yes, it is free.",
        schema=_SelfCheckSchema,
    )
    print(
        f"schema response: {type(parsed).__name__} "
        f"score={getattr(parsed, 'score', None)!r} reason={str(getattr(parsed, 'reason', ''))[:120]!r}"
    )


if __name__ == "__main__":
    _self_check()
