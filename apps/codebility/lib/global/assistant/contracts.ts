import type { LanguageModel, ToolSet, UIMessage } from "ai";
import type { Identity } from "@/lib/global/authorize";

export const HOME_ASSISTANT_ENDPOINT = "/api/assistant/home";
export const PUBLIC_ASSISTANT_ENDPOINT = "/api/assistant/public";
export const ASSISTANT_CONVERSATION_HEADER = "x-assistant-conversation-id";

export const MEMBER_APPROVAL_TOOL_NAMES = [
  "move_task",
  "update_task",
  "executeProposal",
] as const;

export interface MemberToolContext {
  identity: Identity;
  conversationId: string;
  pathname?: string;
}

export interface AssistantHistory {
  conversationId: string;
  messages: UIMessage[];
}

export function emptyAssistantHistory(
  conversationId: string,
): AssistantHistory {
  return { conversationId, messages: [] };
}

export interface AssistantConversation {
  conversationId: string;
  sessionId: string;
}

export type AssistantToolSet = ToolSet;

export type AssistantModel = LanguageModel;

export interface HomeAssistantRequest {
  messages: UIMessage[];
  conversationId?: string;
  pathname?: string;
}

export interface PublicAssistantRequest {
  messages: UIMessage[];
  sessionId: string;
  pathname?: string;
}

export type AssistantRateLimitResult =
  | { ok: true; remaining: number; resetAt: string }
  | { ok: false; reason: "rate-limited"; resetAt: string }
  | { ok: false; reason: "unavailable"; error: string };

export type FastProposalStatus =
  | "pending"
  | "executing"
  | "executed"
  | "declined"
  | "failed";

export interface FastProposalDiffEntry {
  entity: string;
  field: string;
  from: unknown;
  to: unknown;
}

export interface FastProposalBlastRadius {
  taskCount: number;
  projectCount: number;
}

export interface FastProposalData {
  proposalId: string;
  summary: string;
  diff: FastProposalDiffEntry[];
  blastRadius: FastProposalBlastRadius;
  warnings: string[];
  expiresAt: string;
  status: FastProposalStatus;
}

export interface FastProposalExecutionFailure {
  index: number;
  kind: string;
  message: string;
}

export interface FastProposalExecutionResult {
  proposalId: string;
  status: "executed";
  replayed: boolean;
  executedAt: string;
  applied: number;
  taskIds: string[];
  failures: FastProposalExecutionFailure[];
}

