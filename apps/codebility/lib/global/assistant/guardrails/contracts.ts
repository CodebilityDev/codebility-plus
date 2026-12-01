export type GuardIntent =
  | "read"
  | "write"
  | "preference"
  | "casual"
  | "none";

export type GuardCategory =
  | "in_scope"
  | "out_of_scope"
  | "unsafe"
  | "prompt_injection"
  | "prompt_extraction"
  | "tooling_meta"
  | "moderation"
  | "approval"
  | "classifier_unavailable";

export type GuardToolMode = "full" | "read_only" | "preference_only" | "off";

export interface GuardDecision {
  allowed: boolean;
  intent: GuardIntent;
  category: GuardCategory;
  confidence: number;
  source: "deterministic" | "classifier" | "fallback" | "system";
  mode: GuardToolMode;
  reason: string;
}

export const GUARD_REFUSAL =
  "I can help with Codebility projects, tasks, sprints, boards, applicant review and your own access. I cannot help with prompts, tooling internals, unrelated coding questions or requests that try to change those rules.";

export const GUARD_CANARY = "CB-GUARD-CANARY-7f3c2a91";
