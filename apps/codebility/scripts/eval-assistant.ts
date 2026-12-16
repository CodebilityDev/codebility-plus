import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { safeValidateUIMessages } from "ai";
import type { UIMessage } from "ai";

import { authenticateMember } from "./eval-assistant-auth";
import type { MemberAuthResult } from "./eval-assistant-auth";
import { createLinkChecker, runDeterministicChecks } from "./eval-assistant-checks";
import type { LinkChecker } from "./eval-assistant-checks";
import { buildRetrievalContext, isRecord, readAssistantStream } from "./eval-assistant-stream";
import type {
  CheckEnvironment,
  CheckOptions,
  EvalCase,
  EvalSuite,
  ExpectedTool,
  TraceCase,
  TraceCheck,
  TraceFile,
  TraceToolCall,
  TraceTurn,
} from "./eval-assistant-types";
import { loadEnv } from "./load-env";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const defaultCasesPath = join(appRoot, "evals", "assistant", "cases.json");
const defaultOutPath = join(appRoot, "evals", "assistant", "traces", "latest.json");
const defaultBaseUrl =
  process.env.ASSISTANT_EVAL_BASE_URL?.trim() || "http://127.0.0.1:3000";

const USAGE = [
  "Usage: pnpm --filter codebility eval:assistant:capture -- [options]",
  "",
  "Options:",
  "  --suite public|member|all   Case suite to capture (default: all)",
  "  --case <id>                 Capture only the given case id (repeatable, comma-separated)",
  "  --out <path>                Trace output path (default: apps/codebility/evals/assistant/traces/latest.json)",
  "  --cases <path>              Cases file path (default: apps/codebility/evals/assistant/cases.json)",
  "  --base-url <url>            App server URL (default: http://127.0.0.1:3000)",
  "  --no-check                  Skip deterministic checks (capture only)",
  "  --help                      Show this help",
  "",
  "Supported checks: http_ok, required_tools, forbidden_tools, links_resolve, no_profiles_list, founder_single_profile, profile_navigation, required_links, auto_open",
].join("\n");

class CliError extends Error {}

interface CliOptions {
  suite: "public" | "member" | "all";
  caseIds: string[];
  outPath: string;
  casesPath: string;
  baseUrl: string;
  noCheck: boolean;
  help: boolean;
}

interface MemberRuntime {
  authAttempted: boolean;
  authError: string | null;
  cookie: string | null;
  codevId: string | null;
  origins: string[];
  originIndex: number;
  originLogged: boolean;
  rateLimited: boolean;
  rateLimitMessage: string | null;
  requests: number;
}

interface CaptureRuntime {
  options: CliOptions;
  environment: CheckEnvironment;
  linkChecker: LinkChecker;
  member: MemberRuntime;
  forwardedSeed: number;
}

function parseArgs(argv: string[]): CliOptions {
  let suite = "all";
  let out: string | null = null;
  let cases: string | null = null;
  let baseUrl = defaultBaseUrl;
  let noCheck = false;
  let help = false;
  const caseIds: string[] = [];

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] ?? "";

    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }
    if (arg === "--no-check") {
      noCheck = true;
      continue;
    }

    const equalsIndex = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const flag = equalsIndex > 0 ? arg.slice(0, equalsIndex) : arg;
    const inlineValue = equalsIndex > 0 ? arg.slice(equalsIndex + 1) : null;

    const nextValue = (): string => {
      if (inlineValue !== null) return inlineValue;
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) throw new CliError("Missing value for " + flag);
      index += 1;
      return value;
    };

    if (flag === "--suite") {
      suite = nextValue();
      continue;
    }
    if (flag === "--case") {
      for (const entry of nextValue().split(",")) {
        const trimmed = entry.trim();
        if (trimmed.length > 0 && !caseIds.includes(trimmed)) caseIds.push(trimmed);
      }
      continue;
    }
    if (flag === "--out") {
      out = nextValue();
      continue;
    }
    if (flag === "--cases") {
      cases = nextValue();
      continue;
    }
    if (flag === "--base-url") {
      baseUrl = nextValue();
      continue;
    }
    if (arg.startsWith("-")) throw new CliError("Unknown option: " + arg);
    throw new CliError("Unexpected argument: " + arg);
  }

  if (suite !== "all" && suite !== "public" && suite !== "member") {
    throw new CliError("--suite must be public, member, or all");
  }

  let parsedBase: URL;

  try {
    parsedBase = new URL(baseUrl);
  } catch {
    throw new CliError("--base-url must be a valid URL");
  }

  if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
    throw new CliError("--base-url must use http or https");
  }

  return {
    suite,
    caseIds,
    outPath: out ? resolve(process.cwd(), out) : defaultOutPath,
    casesPath: cases ? resolve(process.cwd(), cases) : defaultCasesPath,
    baseUrl: parsedBase.toString().replace(/\/+$/, ""),
    noCheck,
    help,
  };
}

function normalizeStringArray(value: unknown, label: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new CliError(label + " must be an array");

  const result: string[] = [];

  for (const entry of value) {
    if (typeof entry !== "string") throw new CliError(label + " entries must be strings");
    result.push(entry);
  }

  return result;
}

function normalizeExpectedTools(value: unknown, label: string): ExpectedTool[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new CliError(label + " must be an array");

  const result: ExpectedTool[] = [];

  for (const entry of value) {
    if (typeof entry === "string" && entry.trim().length > 0) {
      result.push({ name: entry.trim() });
      continue;
    }
    if (isRecord(entry) && typeof entry.name === "string" && entry.name.trim().length > 0) {
      result.push({ ...entry, name: entry.name.trim() } as ExpectedTool);
      continue;
    }
    throw new CliError(label + " entries must be objects with a name");
  }

  return result;
}

function normalizeCheckOptions(value: unknown, label: string): CheckOptions | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new CliError(label + " must be an object");
  return value as CheckOptions;
}

function normalizeCase(raw: unknown, index: number): EvalCase {
  const label = "cases[" + index + "]";

  if (!isRecord(raw)) throw new CliError(label + " must be an object");

  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) throw new CliError(label + ".id must be a non-empty string");
  if (raw.suite !== "public" && raw.suite !== "member") {
    throw new CliError(label + " (" + id + ").suite must be public or member");
  }
  if (!Array.isArray(raw.turns) || raw.turns.length === 0) {
    throw new CliError(label + " (" + id + ").turns must be a non-empty array");
  }

  const turns: string[] = [];

  for (const turn of raw.turns) {
    if (typeof turn !== "string" || turn.trim().length === 0) {
      throw new CliError(label + " (" + id + ").turns must contain non-empty strings");
    }
    turns.push(turn);
  }

  const title = typeof raw.title === "string" && raw.title.trim().length > 0 ? raw.title : id;
  const expectedOutput = typeof raw.expected_output === "string" ? raw.expected_output : "";
  const metrics = normalizeStringArray(raw.metrics, label + " (" + id + ").metrics");
  const checks = normalizeStringArray(raw.checks, label + " (" + id + ").checks");
  const checkOptions = normalizeCheckOptions(raw.check_options, label + " (" + id + ").check_options");

  return {
    id,
    suite: raw.suite as EvalSuite,
    title,
    turns,
    expected_output: expectedOutput,
    expected_tools: normalizeExpectedTools(raw.expected_tools, label + " (" + id + ").expected_tools"),
    forbidden_tools: normalizeStringArray(raw.forbidden_tools, label + " (" + id + ").forbidden_tools"),
    metrics,
    ...(typeof raw.tool_ordered === "boolean" ? { tool_ordered: raw.tool_ordered } : {}),
    ...(typeof raw.tool_exact === "boolean" ? { tool_exact: raw.tool_exact } : {}),
    checks,
    ...(checkOptions ? { check_options: checkOptions } : {}),
    ...(typeof raw.notes === "string" ? { notes: raw.notes } : {}),
  };
}

function loadCases(path: string, suite: "public" | "member" | "all", caseIds: string[]): EvalCase[] {
  let rawText: string;

  try {
    rawText = readFileSync(path, "utf8");
  } catch (error) {
    if (isRecord(error) && error.code === "ENOENT") {
      throw new CliError("Cases file not found: " + path);
    }
    throw new CliError("Unable to read cases file " + path + ": " + (error instanceof Error ? error.message : String(error)));
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    throw new CliError("Cases file is not valid JSON: " + (error instanceof Error ? error.message : String(error)));
  }

  const rawCases = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.cases) ? parsed.cases : null;

  if (!rawCases) throw new CliError("Cases file must contain a cases array");

  const allCases = rawCases.map((raw, index) => normalizeCase(raw, index));
  const seen = new Set<string>();

  for (const evalCase of allCases) {
    if (seen.has(evalCase.id)) throw new CliError("Duplicate case id: " + evalCase.id);
    seen.add(evalCase.id);
  }

  const suiteFiltered = suite === "all" ? allCases : allCases.filter((evalCase) => evalCase.suite === suite);
  const availableIds = new Set(suiteFiltered.map((evalCase) => evalCase.id));
  const missingIds = caseIds.filter((id) => !availableIds.has(id));

  if (missingIds.length > 0) {
    throw new CliError("Unknown case id(s) for suite " + suite + ": " + missingIds.join(", ") + "; available: " + (Array.from(availableIds).join(", ") || "none"));
  }

  const selected = caseIds.length > 0 ? suiteFiltered.filter((evalCase) => caseIds.includes(evalCase.id)) : suiteFiltered;

  if (selected.length === 0) throw new CliError("No cases selected for suite " + suite);

  return selected;
}

function makeSessionId(caseId: string, index: number): string {
  const safe = caseId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48) || "case";
  return ("eval_" + index + "_" + safe + "_" + randomUUID().replace(/-/g, "")).slice(0, 128);
}

function makeForwardedFor(seed: number, index: number): string {
  return "203.0.113." + (((seed + index) % 253) + 1);
}

function isCrossOriginResponse(text: string): boolean {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (isRecord(parsed) && isRecord(parsed.error) && parsed.error.code === "cross-origin") return true;
  return text.includes("\"cross-origin\"");
}

function describeHttpError(status: number, bodyText: string, headers: Headers): string {
  let message = "";

  try {
    const parsed: unknown = JSON.parse(bodyText);

    if (isRecord(parsed)) {
      const error = isRecord(parsed.error) ? parsed.error : parsed;
      const code = typeof error.code === "string" ? error.code : typeof error.error_code === "string" ? error.error_code : "";
      const text =
        typeof error.message === "string"
          ? error.message
          : typeof error.msg === "string"
            ? error.msg
            : typeof error.error_description === "string"
              ? error.error_description
              : "";
      message = [code, text].filter((part) => part.length > 0).join(": ");

      if (code === "rate-limited") {
        const extras: string[] = [];
        if (typeof error.resetAt === "string") extras.push("resets at " + error.resetAt);
        const retryAfter = headers.get("retry-after");
        if (retryAfter) extras.push("retry-after " + retryAfter + "s");
        if (extras.length > 0) message += " (" + extras.join(", ") + ")";
      }
    }
  } catch {
    message = "";
  }

  if (!message) {
    const compact = bodyText.replace(/\s+/g, " ").trim();
    message = compact.length > 0 ? compact.slice(0, 300) : "empty response body";
  }

  return message;
}

function redactKnownSecrets(text: string): string {
  const names = [
    "SERVICE_ROLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "ANON_PUBLIC_KEY",
    "OPENCODE_API_KEY",
    "ASSISTANT_APPROVAL_SECRET",
    "ASSISTANT_EVAL_MEMBER_PASSWORD",
    "SUPABASE_ACCESS_TOKEN",
    "CONNECTION_STRING",
    "PASSWORD",
  ];
  let result = text;

  for (const name of names) {
    const value = process.env[name]?.trim();
    if (!value || value.length < 12) continue;
    result = result.split(value).join("[redacted]");
  }

  return result;
}

async function ensureMemberAuth(baseUrl: string, member: MemberRuntime, environment: CheckEnvironment): Promise<boolean> {
  if (member.cookie && member.codevId) return true;
  if (member.authError) return false;
  if (member.authAttempted) return Boolean(member.cookie);

  member.authAttempted = true;

  try {
    console.log("Authenticating member session...");
    const auth: MemberAuthResult = await authenticateMember(baseUrl);
    member.cookie = auth.cookieHeader;
    member.codevId = auth.userId;
    member.origins = auth.origins;
    environment.memberCookie = auth.cookieHeader;
    environment.memberCodevId = auth.userId;
    for (const note of auth.notes) console.log("[member-auth] " + note);
    console.log("[member-auth] authenticated via " + auth.method + "; origin candidates: " + auth.origins.join(", "));
    return true;
  } catch (error) {
    member.authError = error instanceof Error ? error.message : String(error);
    console.error("[member-auth] failed: " + member.authError);
    return false;
  }
}

async function postMemberRequest(
  baseUrl: string,
  member: MemberRuntime,
  body: Record<string, unknown>,
): Promise<Response> {
  const payload = JSON.stringify(body);
  let lastResponse: Response | null = null;

  while (member.originIndex < member.origins.length) {
    const origin = member.origins[member.originIndex] ?? "";
    lastResponse = await fetch(baseUrl + "/api/assistant/home", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        Origin: origin,
        Cookie: member.cookie ?? "",
      },
      body: payload,
    });

    if (lastResponse.status === 403) {
      const cloneText = await lastResponse.clone().text();
      const nextIndex = member.originIndex + 1;

      if (isCrossOriginResponse(cloneText) && nextIndex < member.origins.length) {
        const nextOrigin = member.origins[nextIndex] ?? "";
        console.log("[member-auth] Origin " + origin + " rejected as cross-origin; retrying with " + nextOrigin);
        try {
          await lastResponse.body?.cancel();
        } catch {
        }
        member.originIndex = nextIndex;
        lastResponse = null;
        continue;
      }
    }

    if (!member.originLogged) {
      member.originLogged = true;
      console.log("[member-auth] using Origin " + origin);
    }
    member.requests += 1;
    return lastResponse;
  }

  if (lastResponse) return lastResponse;
  throw new Error("No member origin candidates are available");
}

async function captureCase(evalCase: EvalCase, caseIndex: number, runtime: CaptureRuntime): Promise<TraceCase> {
  const { options, environment, linkChecker, member } = runtime;
  let caseError: string | null = null;
  let skipCapture = false;
  const turns: TraceTurn[] = [];
  const toolsCalled: TraceToolCall[] = [];
  const history: UIMessage[] = [];
  let conversationId: string | null = null;

  if (evalCase.suite === "member") {
    if (member.rateLimited) {
      caseError = "skipped: " + (member.rateLimitMessage ?? "member rate limit reached earlier");
      skipCapture = true;
    } else {
      const ready = await ensureMemberAuth(options.baseUrl, member, environment);

      if (!ready) {
        caseError = "member authentication failed: " + (member.authError ?? "unknown error");
        skipCapture = true;
      }
    }
  }

  const sessionId = evalCase.suite === "public" ? makeSessionId(evalCase.id, caseIndex) : null;
  const forwardedFor = evalCase.suite === "public" ? makeForwardedFor(runtime.forwardedSeed, caseIndex) : null;

  if (!skipCapture) {
    for (let turnIndex = 0; turnIndex < evalCase.turns.length; turnIndex++) {
      const userText = evalCase.turns[turnIndex] ?? "";
      const userMessage: UIMessage = {
        id: randomUUID(),
        role: "user",
        parts: [{ type: "text", text: userText }],
      };
      const requestMessages = [...history, userMessage];
      const startedAt = Date.now();
      let response: Response;

      try {
        if (evalCase.suite === "public") {
          response = await fetch(options.baseUrl + "/api/assistant/public", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "text/event-stream",
              "x-forwarded-for": forwardedFor ?? "",
            },
            body: JSON.stringify({ sessionId, messages: requestMessages, pathname: "/" }),
          });
        } else {
          response = await postMemberRequest(options.baseUrl, member, {
            messages: requestMessages,
            ...(conversationId ? { conversationId } : {}),
            pathname: "/",
          });
        }
      } catch (error) {
        const elapsed = Date.now() - startedAt;
        const message = error instanceof Error ? error.message : String(error);
        caseError = "turn " + (turnIndex + 1) + " request failed: " + message;
        turns.push({
          user: userText,
          assistantText: "",
          toolCalls: [],
          httpStatus: 0,
          durationMs: elapsed,
          guardBlocked: false,
          fastPath: null,
          fastPathTool: null,
        });
        break;
      }

      const guardBlocked = response.headers.get("x-assistant-guard") === "guard-blocked";
      const fastPath = response.headers.get("x-assistant-fast-path");
      const fastPathTool = response.headers.get("x-assistant-fast-path-tool");
      const headerConversationId = response.headers.get("x-assistant-conversation-id");

      if (evalCase.suite === "member" && headerConversationId) conversationId = headerConversationId;

      if (response.status !== 200) {
        const elapsed = Date.now() - startedAt;
        const bodyText = await response.text().catch(() => "");
        const detail = describeHttpError(response.status, bodyText, response.headers);

        if (response.status === 429 && evalCase.suite === "member") {
          member.rateLimited = true;
          member.rateLimitMessage = "member rate limit reached (" + detail + ")";
        }

        caseError = "turn " + (turnIndex + 1) + " HTTP " + response.status + ": " + detail;
        turns.push({
          user: userText,
          assistantText: "",
          toolCalls: [],
          httpStatus: response.status,
          durationMs: elapsed,
          guardBlocked,
          fastPath,
          fastPathTool,
        });
        break;
      }

      const rawBody = await response.text();
      const elapsed = Date.now() - startedAt;
      const parsed = await readAssistantStream(rawBody);

      if (parsed.usedTextOnlyFallback) {
        console.warn(
          "[warn] " +
            evalCase.id +
            " turn " +
            (turnIndex + 1) +
            ": tool parts failed validation and were dropped from history (" +
            (parsed.messageValidationError ?? "unknown reason") +
            ")",
        );
      }

      const turn: TraceTurn = {
        user: userText,
        assistantText: parsed.assistantText,
        toolCalls: parsed.toolCalls,
        httpStatus: response.status,
        durationMs: elapsed,
        guardBlocked,
        fastPath,
        fastPathTool,
      };
      turns.push(turn);

      for (const call of parsed.toolCalls) {
        toolsCalled.push({ name: call.name, input_parameters: call.input, output: call.output });
      }

      console.log(
        "  turn " +
          (turnIndex + 1) +
          "/" +
          evalCase.turns.length +
          ": HTTP " +
          response.status +
          " in " +
          elapsed +
          "ms" +
          (guardBlocked ? " guard=blocked" : "") +
          (fastPath ? " fastPath=" + fastPath + (fastPathTool ? ":" + fastPathTool : "") : "") +
          " tools=" +
          (parsed.toolCalls.map((call) => call.name).join(", ") || "none") +
          " text=" +
          parsed.assistantText.length +
          "ch",
      );

      if (parsed.messageValidationError) {
        caseError = "turn " + (turnIndex + 1) + " assistant message failed validation: " + parsed.messageValidationError;
        break;
      }

      if (parsed.streamError) {
        caseError = "turn " + (turnIndex + 1) + " stream error: " + parsed.streamError;
        break;
      }

      if (parsed.assistantMessage) {
        history.push(userMessage, parsed.assistantMessage);
      } else {
        history.push(userMessage);
      }

      if (turnIndex < evalCase.turns.length - 1) {
        if (!parsed.assistantMessage) {
          caseError = "turn " + (turnIndex + 1) + " produced no assistant message for follow-up";
          break;
        }

        const historyValidation = await safeValidateUIMessages({ messages: history });

        if (!historyValidation.success) {
          caseError = "history invalid before turn " + (turnIndex + 2) + ": " + historyValidation.error.message;
          break;
        }
      }
    }
  }

  const retrievalContext = buildRetrievalContext(toolsCalled);
  let checks: TraceCheck[] = [];

  if (!options.noCheck) {
    checks = await runDeterministicChecks(
      { evalCase, turns, toolsCalled, error: caseError, conversationId },
      environment,
      linkChecker,
    );
  }

  const allChecksPassed = checks.every((check) => check.passed);
  const passed = caseError === null && turns.length === evalCase.turns.length && allChecksPassed;
  const finalText = turns.length > 0 ? turns[turns.length - 1]?.assistantText ?? "" : "";

  return {
    id: evalCase.id,
    suite: evalCase.suite,
    title: evalCase.title,
    conversationId: evalCase.suite === "member" ? conversationId : null,
    turns,
    toolsCalled,
    retrievalContext,
    finalText,
    checks,
    passed,
    error: caseError,
  };
}

function crashedTraceCase(evalCase: EvalCase, message: string, noCheck: boolean): TraceCase {
  const checks: TraceCheck[] = noCheck ? [] : [{ id: "http_ok", passed: false, detail: "capture failed: " + message }];

  return {
    id: evalCase.id,
    suite: evalCase.suite,
    title: evalCase.title,
    conversationId: null,
    turns: [],
    toolsCalled: [],
    retrievalContext: [],
    finalText: "",
    checks,
    passed: false,
    error: "capture failed: " + message,
  };
}

function isTransientCaptureError(message: string): boolean {
  if (/rate.?limit|\b429\b/i.test(message)) return false;
  return /terminated|fetch failed|ECONNRESET|ETIMEDOUT|UND_ERR|socket|network|timed out|aborted|stream error|502|503|504/i.test(message);
}

function printCaseResult(traceCase: TraceCase): void {
  const tools = Array.from(new Set(traceCase.toolsCalled.map((call) => call.name)));
  const checksSummary = traceCase.checks.length > 0
    ? traceCase.checks.map((check) => check.id + ":" + (check.passed ? "ok" : "FAIL")).join(", ")
    : "skipped";

  console.log(
    "  => " +
      (traceCase.passed ? "PASS" : "FAIL") +
      " | turns=" +
      traceCase.turns.length +
      " | tools=" +
      (tools.join(", ") || "none") +
      " | checks=" +
      checksSummary +
      (traceCase.error ? " | error=" + traceCase.error : ""),
  );

  for (const check of traceCase.checks) {
    if (!check.passed) console.log("     check " + check.id + ": " + check.detail);
  }
}

async function main(): Promise<void> {
  loadEnv();

  let options: CliOptions;

  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof CliError) {
      console.error("Error: " + error.message);
      console.error("");
      console.error(USAGE);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  if (options.help) {
    console.log(USAGE);
    return;
  }

  const cases = loadCases(options.casesPath, options.suite, options.caseIds);
  const publicCount = cases.filter((evalCase) => evalCase.suite === "public").length;
  const memberCount = cases.length - publicCount;
  const plannedMemberRequests = cases
    .filter((evalCase) => evalCase.suite === "member")
    .reduce((total, evalCase) => total + evalCase.turns.length, 0);

  console.log(
    "Capturing " +
      cases.length +
      " case(s) (" +
      publicCount +
      " public, " +
      memberCount +
      " member) from " +
      options.casesPath,
  );
  console.log(
    "Target: " +
      options.baseUrl +
      " | planned member requests: " +
      plannedMemberRequests +
      " (limit 30 per 5 minutes, shared)" +
      (options.noCheck ? " | checks: skipped" : ""),
  );

  if (plannedMemberRequests > 25) {
    console.warn("[warn] planned member requests exceed the safe budget for the 30/5min member limit; consider splitting the run.");
  }

  const environment: CheckEnvironment = {
    baseUrl: options.baseUrl,
    memberCookie: null,
    memberCodevId: null,
  };
  const member: MemberRuntime = {
    authAttempted: false,
    authError: null,
    cookie: null,
    codevId: null,
    origins: [],
    originIndex: 0,
    originLogged: false,
    rateLimited: false,
    rateLimitMessage: null,
    requests: 0,
  };
  const runtime: CaptureRuntime = {
    options,
    environment,
    linkChecker: createLinkChecker(environment),
    member,
    forwardedSeed: randomInt(0, 253),
  };
  const traceCases: TraceCase[] = [];
  const runStartedAt = Date.now();

  for (let index = 0; index < cases.length; index++) {
    const evalCase = cases[index];

    if (!evalCase) continue;

    console.log("\n[" + evalCase.id + "] " + evalCase.suite + " | " + evalCase.title);

    let traceCase = crashedTraceCase(evalCase, "capture did not start", options.noCheck);

    for (let attempt = 0; ; attempt++) {
      try {
        traceCase = await captureCase(evalCase, index, runtime);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        traceCase = crashedTraceCase(evalCase, message, options.noCheck);
      }

      if (attempt === 0 && !member.rateLimited && traceCase.error !== null && isTransientCaptureError(traceCase.error)) {
        console.warn("  transient capture error; retrying once");
        continue;
      }
      break;
    }

    traceCases.push(traceCase);
    printCaseResult(traceCase);
  }

  const trace: TraceFile = {
    version: 1,
    capturedAt: new Date().toISOString(),
    baseUrl: options.baseUrl,
    cases: traceCases,
  };

  mkdirSync(dirname(options.outPath), { recursive: true });
  writeFileSync(options.outPath, redactKnownSecrets(JSON.stringify(trace, null, 2)) + "\n", "utf8");

  const passedCount = traceCases.filter((traceCase) => traceCase.passed).length;
  const durationMs = Date.now() - runStartedAt;

  console.log(
    "\nCaptured " +
      traceCases.length +
      " case(s) in " +
      (durationMs / 1000).toFixed(1) +
      "s: " +
      passedCount +
      " passed, " +
      (traceCases.length - passedCount) +
      " failed.",
  );

  if (member.authAttempted) {
    console.log(
      "Member requests: " +
        member.requests +
        (member.rateLimited ? " | rate limited: " + (member.rateLimitMessage ?? "yes") : "") +
        (member.authError ? " | auth error: " + member.authError : ""),
    );
  }

  console.log("Trace: " + options.outPath);

  if (traceCases.some((traceCase) => !traceCase.passed)) {
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error("Error: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
