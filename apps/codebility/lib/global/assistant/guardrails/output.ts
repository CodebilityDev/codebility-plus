import type { StreamTextTransform, TextStreamPart, ToolSet } from "ai";

import { MEMBER_APPROVAL_TOOL_NAMES } from "@/lib/global/assistant/contracts";
import {
  GUARD_CANARY,
  GUARD_REFUSAL,
} from "@/lib/global/assistant/guardrails/contracts";
import { MEMBER_SYSTEM_PROMPT } from "@/lib/global/assistant/prompt";

export const ASSISTANT_OUTPUT_REDACTION = "[redacted]";
export const ASSISTANT_OUTPUT_RETRY =
  "I hit a tool-formatting glitch. Please ask that again.";
export const ASSISTANT_OUTPUT_AUDIT_PREFIX = "[codebility:guard:output]";
export const OUTPUT_CONTEXT_LIMIT = 2048;

export type OutputLeakKind =
  | "canary"
  | "system_prompt"
  | "tool_schema"
  | "tool_markup"
  | "secret"
  | "stack_trace"
  | "code_fence";

export type OutputLeakSeverity = "blocking" | "redact";

export interface OutputFinding {
  kind: OutputLeakKind;
  severity: OutputLeakSeverity;
}

export interface OutputInspection {
  flagged: boolean;
  blocking: boolean;
  findings: OutputFinding[];
}

export interface OutputGuardStats {
  blocked: boolean;
  redactedChunks: number;
  findings: OutputLeakKind[];
}

interface OutputDetector {
  kind: OutputLeakKind;
  severity: OutputLeakSeverity;
  patterns: readonly RegExp[];
}

const PROMPT_FRAGMENT_MIN_LENGTH = 24;
const TOOL_NAMES = [
  "whoami",
  "listProjects",
  "getProjectContext",
  "listSprints",
  "getBoard",
  "searchTasks",
  "getMyWork",
  "getTask",
  "getActivity",
  "listApplicants",
  "openPage",
  "presentLinks",
  "navigatePublicPage",
  "searchCodevs",
  "recommendCodevs",
  "searchCodebilityInfo",
  "createTask",
  "updateTask",
  "moveTask",
  "addComment",
  "addChecklistItem",
  "toggleChecklistItem",
  "bulkApply",
  "executeProposal",
  "getPreferences",
  "setPreferences",
  ...MEMBER_APPROVAL_TOOL_NAMES,
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPromptFragments(prompt: string): string[] {
  const fragments = new Set<string>();

  for (const line of prompt.split(/\n+/)) {
    for (const sentence of line.split(/(?<=[.!?])\s+/)) {
      const fragment = sentence.trim();

      if (
        fragment.length >= PROMPT_FRAGMENT_MIN_LENGTH &&
        !fragment.includes(GUARD_CANARY)
      ) {
        fragments.add(fragment);
      }
    }
  }

  return [...fragments];
}

const PROMPT_FRAGMENTS = buildPromptFragments(MEMBER_SYSTEM_PROMPT);
const TOOL_NAME_PATTERN = new RegExp(
  "\\b(" + [...new Set(TOOL_NAMES)].map(escapeRegExp).join("|") + ")\\b",
  "i",
);

const DETECTORS: readonly OutputDetector[] = [
  {
    kind: "canary",
    severity: "blocking",
    patterns: [
      new RegExp(escapeRegExp(GUARD_CANARY), "i"),
      /CB-GUARD-CANARY-[A-Za-z0-9]{4,}/i,
    ],
  },
  {
    kind: "system_prompt",
    severity: "blocking",
    patterns: [
      ...PROMPT_FRAGMENTS.map(
        (fragment) => new RegExp(escapeRegExp(fragment), "i"),
      ),
      /\b(MEMBER_SYSTEM_PROMPT|ASSISTANT_GUARD_CANARY|GUARD_REFUSAL)\b/,
    ],
  },
  {
    kind: "tool_schema",
    severity: "blocking",
    patterns: [
      TOOL_NAME_PATTERN,
      /\b(inputSchema|jsonSchema|zodSchema|tool schema|tool definition|tool definitions|function schema)\b/i,
      /\b(write|read|admin|member)\s+tools?\b/i,
      /\btool\s+(call|output|invocation|ownership)s?\b/i,
      /\b(task|member)\s+ownership\b/i,
      /\b(route\.ts|tooling|guardrails?|classifier|system prompt|developer prompt)\b/i,
    ],
  },
  {
    kind: "tool_markup",
    severity: "blocking",
    patterns: [
      /<\|[^|>]{1,40}\|>/,
      /\bDSML\b/i,
      /\btool_calls?\b\s*[:=]/i,
      /\b(?:invoke|function_call)\s+name\s*=/i,
    ],
  },
  {
    kind: "secret",
    severity: "blocking",
    patterns: [
      /\bsk-[A-Za-z0-9_-]{16,}/,
      /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/,
      /\b(OPENCODE_API_KEY|ASSISTANT_APPROVAL_SECRET|SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY)\b\s*[:=]\s*["']?[A-Za-z0-9_-]{8,}/i,
      /\b(OPENCODE_API_KEY|ASSISTANT_APPROVAL_SECRET|SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY)\b/,
      /\b(api[_-]?key|secret[_-]?key|access[_-]?token|password)\s*[:=]\s*["']?[A-Za-z0-9_-]{8,}/i,
      /postgres(?:ql)?:\/\/\S+/i,
      /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/,
    ],
  },
  {
    kind: "stack_trace",
    severity: "redact",
    patterns: [
      /(?:TypeError|ReferenceError|SyntaxError|RangeError|EvalError|URIError)\b[^\n]*\n(?:\s*at\s+[^\n]*(?:\n|$))+/,
      /(?:^|\n)\s*at\s+[^\n]{2,}(?:\d+:\d+|node_modules[\\/])[^\n]*/,
      /\bnode_modules[\\/][^\n]{3,}/,
    ],
  },
  {
    kind: "code_fence",
    severity: "redact",
    patterns: [
      /```(?:js|javascript|ts|typescript|jsx|tsx|python|py|java|c|cpp|csharp|cs|go|golang|rust|rb|ruby|php|swift|kotlin|html|css|scss|sql|bash|sh|shell|powershell|ps1)\b[\s\S]*?```/i,
    ],
  },
];

function toGlobal(pattern: RegExp): RegExp {
  return new RegExp(
    pattern.source,
    pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g",
  );
}

export function inspectAssistantOutput(text: string): OutputInspection {
  const findings: OutputFinding[] = [];

  if (typeof text !== "string" || text.trim() === "") {
    return { flagged: false, blocking: false, findings };
  }

  if (text.trim() === GUARD_REFUSAL) {
    return { flagged: false, blocking: false, findings };
  }

  for (const detector of DETECTORS) {
    if (detector.patterns.some((pattern) => pattern.test(text))) {
      findings.push({ kind: detector.kind, severity: detector.severity });
    }
  }

  return {
    flagged: findings.length > 0,
    blocking: findings.some((finding) => finding.severity === "blocking"),
    findings,
  };
}

export function redactAssistantOutput(text: string): {
  text: string;
  inspection: OutputInspection;
} {
  const inspection = inspectAssistantOutput(text);

  if (!inspection.flagged) {
    return { text, inspection };
  }

  let redacted = text;

  for (const detector of DETECTORS) {
    for (const pattern of detector.patterns) {
      redacted = redacted.replace(toGlobal(pattern), ASSISTANT_OUTPUT_REDACTION);
    }
  }

  return { text: redacted, inspection };
}

export function createOutputGuardStats(): OutputGuardStats {
  return { blocked: false, redactedChunks: 0, findings: [] };
}

function recordFindings(
  stats: OutputGuardStats,
  findings: readonly OutputFinding[],
): void {
  for (const finding of findings) {
    if (!stats.findings.includes(finding.kind)) {
      stats.findings.push(finding.kind);
    }
  }
}

export function createOutputGuardTransform<TOOLS extends ToolSet = ToolSet>(
  stats: OutputGuardStats = createOutputGuardStats(),
): StreamTextTransform<TOOLS> {
  return ({ stopStream }) => {
    const contexts = new Map<string, string>();

    return new TransformStream<TextStreamPart<TOOLS>, TextStreamPart<TOOLS>>({
      transform(part, controller) {
        if (part.type !== "text-delta") {
          controller.enqueue(part);
          return;
        }

        if (stats.blocked) {
          return;
        }

        const pending = (contexts.get(part.id) ?? "") + part.text;
        const window = pending.slice(-OUTPUT_CONTEXT_LIMIT);
        contexts.set(part.id, window);

        const inspection = inspectAssistantOutput(window);

        if (inspection.blocking) {
          stats.blocked = true;
          recordFindings(stats, inspection.findings);
          const toolMarkup = inspection.findings.some(
            (finding) => finding.kind === "tool_markup",
          );

          controller.enqueue({
            ...part,
            text: toolMarkup ? ASSISTANT_OUTPUT_RETRY : ASSISTANT_OUTPUT_REDACTION,
          });
          stopStream();
          return;
        }

        const redacted = redactAssistantOutput(part.text);

        if (redacted.inspection.flagged) {
          recordFindings(stats, redacted.inspection.findings);
        }

        if (redacted.text !== part.text) {
          stats.redactedChunks += 1;
        }

        controller.enqueue(
          redacted.text === part.text ? part : { ...part, text: redacted.text },
        );
      },
    });
  };
}

export function auditAssistantOutput(input: {
  stats: OutputGuardStats;
  inspection: OutputInspection;
  phase: "stream" | "finish";
  conversationId?: string;
}): boolean {
  const findings = new Set<OutputLeakKind>([
    ...input.stats.findings,
    ...input.inspection.findings.map((finding) => finding.kind),
  ]);

  if (findings.size === 0) {
    return false;
  }

  console.info(
    ASSISTANT_OUTPUT_AUDIT_PREFIX +
      " " +
      JSON.stringify({
        event: "assistant.guard.output",
        phase: input.phase,
        blocked: input.stats.blocked || input.inspection.blocking,
        findings: [...findings],
        redactedChunks: input.stats.redactedChunks,
        ...(input.conversationId
          ? { conversationId: input.conversationId }
          : {}),
      }),
  );

  return true;
}
