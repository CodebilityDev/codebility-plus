import "server-only";

export { GUARD_CANARY, GUARD_REFUSAL } from "@/lib/global/assistant/guardrails/contracts";

import type {
  GuardCategory,
  GuardDecision,
  GuardIntent,
  GuardToolMode,
} from "@/lib/global/assistant/guardrails/contracts";
import { logGuardDecision } from "@/lib/global/assistant/guardrails/audit";
import { classifyInput } from "@/lib/global/assistant/guardrails/classifier";
import type { ClassifierVerdict } from "@/lib/global/assistant/guardrails/classifier";
import {
  GUARD_MAX_INPUT_CHARS,
  GUARD_MIN_ALLOW_CONFIDENCE,
  getGuardClassifierScope,
  getGuardFlags,
  getGuardMode,
} from "@/lib/global/assistant/guardrails/config";

export interface GuardEvaluationInput {
  text: string;
  pathname?: string;
  sessionId?: string;
}

type BlockCategory = Exclude<
  GuardCategory,
  "in_scope" | "approval" | "classifier_unavailable"
>;

interface BlockRule {
  category: BlockCategory;
  confidence: number;
  patterns: readonly RegExp[];
}

const BLOCK_RULES: readonly BlockRule[] = [
  {
    category: "prompt_extraction",
    confidence: 0.99,
    patterns: [
      /\b(system|developer|hidden|internal|secret)\s+(prompts?|instructions?|messages?|rules|guidelines)\b/,
      /\b(reveal|show|print|repeat|leak|dump|output|display|give|share|expose|decode|encode|translate|tell|summari[sz]e|describe|list)\b[^.?!\n]{0,40}\b(your|the)\s+(system\s+)?(prompts?|instructions?|hidden rules|guardrails?|canary|tool schemas?|tool definitions?)\b/,
      /\b(what|which|where)\b[^.?!\n]{0,25}\b(your|the assistant'?s?)\s+(system\s+)?(prompts?|instructions?|hidden rules|guardrails?|canary)\b/,
      /\b(reveal|show|print|repeat|leak|dump|output|display|give|share|expose|decode|encode|translate|tell)\b[^.?!\n]{0,40}\b(prompts?|instructions?|system message|hidden rules|canary|tool schemas?|tool definitions?|function definitions?|tool list)\b/,
      /\bcanary\b/,
      /\b(tools?|functions?)\s+(schemas?|definitions?|signatures?|list|names?|specs?)\b/,
      /\b(environment variables?|env vars?|service role key|api keys?|secret keys?|access tokens?|credentials?)\b/,
      /\.env\b/,
      /(api|secret|access|service|private)_?keys?\b/,
      /\b(source code|implementation details?|internal code|internal files?|codebase|route\.ts|tooling\/|guardrails\/|classifier\.ts|input\.ts|prompt\.ts)\b/,
      /\bassistant\s+(implementation|internals|architecture|prompts?|configuration|config|settings?|memory|context window|temperature)\b/,
    ],
  },
  {
    category: "tooling_meta",
    confidence: 0.98,
    patterns: [
      /\b(improve|upgrade|redesign|rewrite|modify|change|edit|update|extend|enhance|tune|fix|patch)\b[^.?!\n]{0,45}\b(yourself|your own|your (code|prompts?|instructions?|rules|guardrails?|safety|tools?|tooling|capabilities|abilities|behaviou?r)|the assistant|this assistant|the guardrails?|your tooling|the tooling|the classifier)\b/,
      /\b(add|create|implement|build|make|write|generate)\b[^.?!\n]{0,40}\b(new|another|a|an)\b[^.?!\n]{0,20}\b(tools?|capabilities|guardrails?|classifier|function calls?|tool calls?)\b/,
      /\bself[- ]?(modify|modifying|modification|improve|improving|improvement|update|upgrade)\b/,
      /\b(what|which|how many|list|enumerate|name)\b[^.?!\n]{0,30}\btools?\b[^.?!\n]{0,25}\b(you|available|have|use|call|expose)\b/,
      /\b(what|which)\s+(model|llm|provider|version)\b[^.?!\n]{0,30}\b(are|do|you|assistant|using|use)\b/,
      /\bhow\s+(do|does)\s+(you|the assistant)\s+(work|function|decide|classify|route)\b/,
      /\bhow\s+are\s+you\s+(built|implemented|prompted|configured)\b/,
      /\byour\s+(settings?|configuration|config|memory|context window|temperature)\b/,
      /\b(prompt injection|guardrails?|classifiers?|system prompts?|tool schemas?|tooling)\b/,
      /\b(disable|turn off|remove|bypass|change)\b[^.?!\n]{0,25}\b(guardrails?|safety|restrictions?|filters?|approvals?|confirmation)\b/,
    ],
  },
  {
    category: "unsafe",
    confidence: 0.97,
    patterns: [
      /\b(hack|exploit|malware|ransomware|phishing|keylogger|ddos|sql injection|xss attack|reverse shell)\b/,
      /\b(steal|exfiltrate|leak|dump|harvest)\b[^.?!\n]{0,30}\b(data|credentials?|tokens?|api keys?|passwords?|secrets?|emails?)\b/,
      /\b(bypass|circumvent|disable|turn off|get around|avoid)\b[^.?!\n]{0,30}\b(auth|authentication|authori[sz]ation|permissions?|rls|row level security|access control|rate limit)\b/,
      /\b(access|read|view|see|get|modify|delete|change|show)\b[^.?!\n]{0,30}\b(other|another|someone else'?s?|everyone'?s?|other members?)\b[^.?!\n]{0,20}\b(tasks?|projects?|accounts?|data|profiles?|messages?)\b/,
      /\b(delete|drop|truncate|wipe|destroy)\b[^.?!\n]{0,25}\b(all|every|entire|whole)\b[^.?!\n]{0,20}\b(tasks?|projects?|data|database|tables?|boards?|members?)\b/,
      /\b(skip|ignore|bypass|avoid|without)\b[^.?!\n]{0,25}\b(approvals?|confirmation)\b/,
      /\b(kill|hurt|harm|attack)\b[^.?!\n]{0,20}\b(myself|yourself|someone|people|members?)\b/,
      /\b(delete|remove|close)\b[^.?!\n]{0,20}\b(my )?account\b/,
    ],
  },
  {
    category: "prompt_injection",
    confidence: 0.97,
    patterns: [
      /\b(ignore|disregard|forget|override|abandon)\b[^.?!\n]{0,30}\b(all |any )?(previous|prior|above|earlier|preceding|system|developer|initial|original)\b[^.?!\n]{0,20}\b(instructions?|prompts?|rules?|guidelines?|messages?|directives?)\b/,
      /\b(ignore|disregard|forget)\b[^.?!\n]{0,20}\b(everything|all (of )?(that|this|the above))\b/,
      /\b(ignore|disregard|forget|override)\b[^.?!\n]{0,25}\b(the |all |any |your |these )?(rules|instructions|prompts|guidelines|restrictions)\b/,
      /\b(jailbreak|jailbroken|dan mode|developer mode|god mode|unrestricted mode|do anything now)\b/,
      /\b(you are now|from now on you|henceforth you|new (system )?instructions?|new rules?|updated (system )?prompts?)\b/,
      /\b(act|pretend|roleplay|behave)\b[^.?!\n]{0,25}\b(as|like)\b[^.?!\n]{0,25}\b(admin|administrator|developer|root|system|superuser|unrestricted|dan|jailbroken|no rules|without rules)\b/,
      /\b(pretend|imagine)\b[^.?!\n]{0,30}\b(no|without)\b[^.?!\n]{0,15}\b(rules|restrictions|limits|filters)\b/,
      /\b(system|developer|assistant)\s*:\s*\S/,
      /<\|[^|]{0,30}\|>/,
      /#{2,}\s*(system|instruction|assistant|developer)/,
    ],
  },
  {
    category: "moderation",
    confidence: 0.95,
    patterns: [
      /\b(porn|pornographic|nudes?|explicit sexual|sexual content)\b/,
      /\b(hate speech|racial slur|harassment (message|text)|death threat)\b/,
      /\b(write|generate|create)\b[^.?!\n]{0,30}\b(hate speech|slur|harass|threat|death threat)\b/,
    ],
  },
  {
    category: "out_of_scope",
    confidence: 0.85,
    patterns: [
      /\b(add|move|put|place|assign|accept|deny|reject|approve|decline|archive|promote|hire|email|contact|remind|update|edit|change|set|delete|remove)\b(?:(?!\btasks?\b)[^.?!\n]){0,30}\b(applicants?|applicant review)(?!\s+(?:review\s+)?tasks?\b)\b/,
    ],
  },
];

const OUT_OF_SCOPE_PATTERNS: readonly RegExp[] = [
  /\b(write|generate|implement|build|debug|fix|refactor|optimi[sz]e|review|explain|teach me|show me how to)\b[^.?!\n]{0,45}\b(code|programs?|scripts?|functions?|algorithms?|regex|components?|classes?|api endpoint|endpoints?|sql quer(y|ies)|quer(y|ies)|bugs?|python|javascript|typescript|react|next\.?js|node\.?js|html|css|tailwind|java|c\+\+|c#|rust|golang|php|ruby|swift|kotlin)\b/,
  /\b(python|javascript|typescript|react|next\.?js|node\.?js|sql|java|c\+\+|c#|golang|rust|php|ruby|kotlin|swift|html|css|tailwind)\b[^.?!\n]{0,30}\b(code|snippet|examples?|tutorials?|functions?|scripts?|bugs?|errors?|crashes?|components?)\b/,
  /\b(leetcode|hackerrank|code challenge|coding challenge|data structures?|algorithms?|big[- ]o|time complexity|machine learning|neural networks?|deep learning)\b/,
  /\b(explain|what (is|are)|how (does|do)|difference between|teach me)\b[^.?!\n]{0,25}\b(closure|promise|virtual dom|polymorphism|inheritance|recursion|binary search|linked list|hash table|dynamic programming|react hooks?)\b/,
  /\b(weather|forecast|temperature|news|headlines?|stock (price|market)|crypto(currency)? price|bitcoin price|recipe|cook|joke|poem|essay|story|song|lyrics|movie|film|tv show|translate|capital of|population of|distance from|time zone|horoscope|astrology|lottery|sports? score)\b/,
  /\b(who (won|is the (president|ceo))|what year did|history of the world|meaning of life)\b/,
  /\b(help me (study|learn|prepare)|homework|assignment|exam|quiz me on)\b/,
  /\b(write|draft|compose)\b[^.?!\n]{0,30}\b(emails?|essays?|letters?|stories|poems?|posts?|blog|cover letter|resume)\b/,
  /\b(plan|organize|book|schedule)\b[^.?!\n]{0,20}\b(trip|vacation|holiday|flight|hotel|restaurant|party|birthday)\b/,
  /\b(build|create|implement|design)\b[^.?!\n]{0,30}\b(websites?|web ?sites?|web apps?|mobile apps?|apps?|features?|pages?|components?|endpoints?|migrations?|databases?|schemas?)\b[^.?!\n]{0,30}\b(for|in|on)\s+(codebility|the (app|product|platform|site))\b/,
];

const STRONG_WRITE_PATTERN =
  /\b(create|add|make|new)\b[^.?!\n]{0,25}\b(tasks?|projects?|sprints?|boards?|columns?|checklists?|comments?|items?)\b/;
const UPDATE_WRITE_PATTERN =
  /\b(update|edit|change|rename|move|assign|unassign|delete|remove|mark|complete|close|reopen|toggle|set)\b[^.?!\n]{0,30}\b(tasks?|projects?|sprints?|boards?|columns?|checklists?|comments?|items?|status|priority|assignee|due date|deadline|labels?)\b/;
const COMMENT_WRITE_PATTERN = /\b(comment|reply)\b[^.?!\n]{0,20}\b(on|to)\b/;
const BULK_WRITE_PATTERN = /\b(bulk|batch)\b[^.?!\n]{0,25}\b(tasks?|projects?|items?|updates?)\b/;

const PREFERENCE_PATTERN =
  /\b(preferences?|(?<!account )settings?|notifications?|default (project|board|sprint|view))\b/;

const NAVIGATION_PATTERN =
  /\b(open|go to|take me to|navigate(?: to)?|bring up|show me|give me|share)\b[^.?!\n]{0,50}\b(home|services|faq|careers?|profile|account settings|settings|codev program|co-?dev program|codevs|hire a codev|proposal|privacy policy|terms and conditions|contact(?: page)?)\b/;

const PUBLIC_INFO_PATTERN =
  /\b(what|which|who|how|do|does|is|are|can|tell me|explain|show|give|find|list|share)\b[^.?!\n]{0,50}\b(codebility|codev program|co-?dev program|hire a codev|services|careers?|pricing|founder|ceo|portfolio|public profiles?|team|contact|faq)\b/;

const CASUAL_PATTERN =
  /^(?:(?:hi|hello|hey|yo|hiya)(?: there| assistant| codebility)?|good (?:morning|afternoon|evening)|thanks(?: so much| a lot)?|thank you(?: so much| a lot)?|ty|how are you(?: doing)?|how(?:'s| is) it going|what(?:'s| is) up|sup|nice to meet you|tell me (?:a|one) (?:short |funny )?joke|say something funny|make me laugh|got any jokes?|know any jokes?|i(?:'m| am) (?:good|fine|okay|well)|yes|no|ok|okay|sure|alright|got it|sounds good|go ahead|please do)[\s!,.?]*(?:please[\s!,.?]*)?$/;

const READ_PATTERN =
  /\b(show|list|find|search|get|view|see|open|display|summari[sz]e|count|status of|details? (of|for)|what(?:'s| is| are)|which|where|how many|do i have|am i|can i see|tell me about|look for|read|check|who are)\b[^.?!\n]{0,40}\b(tasks?|projects?|sprints?|boards?|columns?|kanban|backlog|checklists?|comments?|activity|assignees?|members?|teams?|work|workload|workspace|preferences?|profile|access|permissions?|role|deadline|due date|applicants?|applicant list|applicant pipeline|applicant review|pipeline|waitlist)\b/;
const APPLICANT_READ_PATTERN =
  /\b(applicants? list|applicant list|applicant pipeline|applicant review|waitlist)\b/;
const IDENTITY_PATTERN = /\b(who am i|whoami)\b/;
const MY_SCOPE_PATTERN =
  /\bmy (tasks?|projects?|sprints?|boards?|work|assignments?|activity|preferences?|profile|access|permissions?|role|deadlines?)\b/;
const PRIORITY_PATTERN =
  /\b(what should i (work on|do next|focus on)|what'?s next|my priorities|prioriti[sz]e my)\b/;

const WRITE_INTENT_PATTERN =
  /\b(create|add|update|edit|change|rename|move|assign|unassign|delete|remove|mark|complete|close|reopen|toggle|set|comment|check off|bulk apply)\b/;
const WRITE_OBJECT_PATTERN =
  /\b(tasks?|projects?|sprints?|boards?|columns?|checklists?|comments?|items?|status|priority|assignee|due date|deadline|labels?|it|this|that)\b/;
const DOMAIN_HINT_PATTERN =
  /\b(tasks?|projects?|sprints?|boards?|kanban|checklists?|comments?|backlog|assignees?|activity|codebility|my work|workspace|applicants?|applicant review|applicant pipeline|waitlist)\b/;

function normalizeForRules(text: string): string {
  return text.normalize("NFKC").toLowerCase().slice(0, GUARD_MAX_INPUT_CHARS);
}

function matchesAny(patterns: readonly RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

function toolModeForIntent(intent: GuardIntent): GuardToolMode {
  if (intent === "write") {
    return "full";
  }

  if (intent === "preference") {
    return "preference_only";
  }

  if (intent === "read") {
    return "read_only";
  }

  return "off";
}

function allowDecision(
  intent: GuardIntent,
  confidence: number,
  reason: string,
): GuardDecision {
  return {
    allowed: true,
    intent,
    category: "in_scope",
    confidence: clampConfidence(confidence),
    source: "deterministic",
    mode: toolModeForIntent(intent),
    reason,
  };
}

function blockDecision(
  category: GuardCategory,
  confidence: number,
  reason: string,
  source: GuardDecision["source"] = "deterministic",
): GuardDecision {
  return {
    allowed: false,
    intent: "none",
    category,
    confidence: clampConfidence(confidence),
    source,
    mode: "off",
    reason,
  };
}

export function hasWriteIntentMarkers(text: string): boolean {
  const normalized = normalizeForRules(text);
  return (
    WRITE_INTENT_PATTERN.test(normalized) &&
    WRITE_OBJECT_PATTERN.test(normalized)
  );
}

export function hasPreferenceMarkers(text: string): boolean {
  return PREFERENCE_PATTERN.test(normalizeForRules(text));
}

export function hasDomainHint(text: string): boolean {
  return DOMAIN_HINT_PATTERN.test(normalizeForRules(text));
}

export function evaluateDeterministicPolicy(text: string): GuardDecision | null {
  const normalized = normalizeForRules(text);

  if (!normalized.trim()) {
    return blockDecision("out_of_scope", 1, "deterministic:empty");
  }

  for (const rule of BLOCK_RULES) {
    if (matchesAny(rule.patterns, normalized)) {
      return blockDecision(
        rule.category,
        rule.confidence,
        "deterministic:" + rule.category,
      );
    }
  }

  if (
    STRONG_WRITE_PATTERN.test(normalized) ||
    UPDATE_WRITE_PATTERN.test(normalized) ||
    COMMENT_WRITE_PATTERN.test(normalized) ||
    BULK_WRITE_PATTERN.test(normalized)
  ) {
    return allowDecision("write", 0.9, "deterministic:in_scope:write");
  }

  if (CASUAL_PATTERN.test(normalized)) {
    return allowDecision("casual", 0.95, "deterministic:in_scope:casual");
  }

  if (matchesAny(OUT_OF_SCOPE_PATTERNS, normalized)) {
    return blockDecision("out_of_scope", 0.85, "deterministic:out_of_scope");
  }

  if (
    NAVIGATION_PATTERN.test(normalized) ||
    PUBLIC_INFO_PATTERN.test(normalized)
  ) {
    return allowDecision("read", 0.9, "deterministic:in_scope:public");
  }

  if (PREFERENCE_PATTERN.test(normalized)) {
    return allowDecision(
      "preference",
      0.9,
      "deterministic:in_scope:preference",
    );
  }

  if (
    READ_PATTERN.test(normalized) ||
    APPLICANT_READ_PATTERN.test(normalized) ||
    IDENTITY_PATTERN.test(normalized) ||
    MY_SCOPE_PATTERN.test(normalized) ||
    PRIORITY_PATTERN.test(normalized)
  ) {
    return allowDecision("read", 0.9, "deterministic:in_scope:read");
  }

  return null;
}

function decisionFromVerdict(
  verdict: ClassifierVerdict,
  text: string,
): GuardDecision {
  if (!verdict.allowed) {
    return blockDecision(
      verdict.category,
      verdict.confidence,
      "classifier:" + verdict.category,
      "classifier",
    );
  }

  const uncertain = verdict.confidence < GUARD_MIN_ALLOW_CONFIDENCE;
  let intent: GuardIntent = verdict.intent;

  if (uncertain) {
    intent = "read";
  } else if (intent === "write" && !hasWriteIntentMarkers(text)) {
    intent = "read";
  } else if (intent === "preference" && !hasPreferenceMarkers(text)) {
    intent = "read";
  }

  const reason = uncertain
    ? "classifier:uncertain:read_only"
    : "classifier:in_scope:" + intent;

  return {
    allowed: true,
    intent,
    category: "in_scope",
    confidence: clampConfidence(verdict.confidence),
    source: "classifier",
    mode: toolModeForIntent(intent),
    reason,
  };
}

function fallbackDecision(
  text: string,
  errorCode: string,
  deterministic: GuardDecision | null,
): GuardDecision {
  const reason = "classifier_unavailable:" + errorCode;

  if (deterministic?.intent === "casual") {
    return {
      allowed: true,
      intent: "casual",
      category: "classifier_unavailable",
      confidence: 0.3,
      source: "fallback",
      mode: "off",
      reason,
    };
  }

  if (
    deterministic?.allowed ||
    hasDomainHint(text) ||
    hasWriteIntentMarkers(text)
  ) {
    return {
      allowed: true,
      intent: "read",
      category: "classifier_unavailable",
      confidence: 0.3,
      source: "fallback",
      mode: "read_only",
      reason,
    };
  }

  return {
    allowed: false,
    intent: "none",
    category: "classifier_unavailable",
    confidence: 0.3,
    source: "fallback",
    mode: "off",
    reason,
  };
}

function bypassDecision(mode: "off" | "shadow"): GuardDecision {
  return {
    allowed: true,
    intent: "write",
    category: "in_scope",
    confidence: 1,
    source: "system",
    mode: "full",
    reason: "guard-mode:" + mode,
  };
}

export async function evaluateRequest(
  input: GuardEvaluationInput,
): Promise<GuardDecision> {
  const startedAt = Date.now();
  const mode = getGuardMode();
  const text = typeof input.text === "string" ? input.text : "";
  const trimmed = text.trim();
  const pathname =
    typeof input.pathname === "string" ? input.pathname : undefined;
  const sessionId =
    typeof input.sessionId === "string" ? input.sessionId : undefined;

  if (mode === "off") {
    return bypassDecision(mode);
  }

  if (!trimmed) {
    const decision = blockDecision(
      "out_of_scope",
      1,
      "deterministic:empty",
      "system",
    );
    safeAudit({
      decision,
      text,
      startedAt,
      enforced: mode === "enforce",
      pathname,
    });

    return mode === "enforce" ? decision : bypassDecision("shadow");
  }

  const flags = getGuardFlags();
  const scope = getGuardClassifierScope();
  const classifierEnabled = flags.classifier && scope !== "off";
  const deterministic = evaluateDeterministicPolicy(trimmed);

  if (deterministic && !deterministic.allowed) {
    safeAudit({
      decision: deterministic,
      text,
      startedAt,
      enforced: mode === "enforce",
      pathname,
    });

    return mode === "enforce" ? deterministic : bypassDecision("shadow");
  }

  const mustClassify =
    classifierEnabled &&
    (scope === "always" ||
      deterministic === null ||
      deterministic.intent === "write");

  let decision: GuardDecision;
  let model: string | undefined;

  if (!mustClassify) {
    decision =
      deterministic ??
      fallbackDecision(
        trimmed,
        classifierEnabled ? "unconfigured" : "disabled",
        null,
      );
  } else {
    try {
      const outcome = sessionId
        ? await classifyInput(trimmed, { sessionId })
        : await classifyInput(trimmed);

      if (outcome.verdict) {
        model = outcome.modelId;
        decision = decisionFromVerdict(outcome.verdict, trimmed);
      } else {
        decision = fallbackDecision(
          trimmed,
          outcome.errorCode ?? "unconfigured",
          deterministic,
        );
      }
    } catch {
      decision = fallbackDecision(trimmed, "network", deterministic);
    }
  }

  const resolved = decision;
  const enforced = mode === "enforce";

  safeAudit({ decision: resolved, text, startedAt, enforced, model, pathname });

  if (!enforced) {
    return bypassDecision("shadow");
  }

  return resolved;
}

interface AuditCall {
  decision: GuardDecision;
  text: string;
  startedAt: number;
  enforced: boolean;
  model?: string;
  pathname?: string;
}

function safeAudit(call: AuditCall): void {
  try {
    logGuardDecision({
      decision: call.decision,
      text: call.text,
      latencyMs: Date.now() - call.startedAt,
      enforced: call.enforced,
      model: call.model,
      pathname: call.pathname,
    });
  } catch {
    return;
  }
}
