import "server-only";

import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { AssistantModel } from "@/lib/global/assistant/contracts";
import { OPENCODE_GO_BASE_URL } from "@/lib/global/assistant/gateway";

export { OPENCODE_GO_BASE_URL };

export const ASSISTANT_MODEL_ID = "hy4-flash";
export const ASSISTANT_MODEL_ENV = "ASSISTANT_MODEL_ID";

const OPENCODE_API_KEY = "OPENCODE_API_KEY";
const ASSISTANT_APPROVAL_SECRET = "ASSISTANT_APPROVAL_SECRET";

function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is not configured`);
  }

  return value;
}

export function assertAssistantConfigured(): void {
  requireEnv(OPENCODE_API_KEY);
  requireEnv(ASSISTANT_APPROVAL_SECRET);
}

export function assertPublicAssistantConfigured(): void {
  requireEnv(OPENCODE_API_KEY);
}

export function getAssistantApprovalSecret(): string {
  return requireEnv(ASSISTANT_APPROVAL_SECRET);
}

export function getAssistantModelId(): string {
  const configured = process.env[ASSISTANT_MODEL_ENV]?.trim();

  return configured ?? ASSISTANT_MODEL_ID;
}

export function getAssistantModel(sessionId: string): AssistantModel {
  const provider = createOpenAICompatible({
    name: "opencode-go",
    baseURL: OPENCODE_GO_BASE_URL,
    apiKey: requireEnv(OPENCODE_API_KEY),
    headers: {
      "x-opencode-session": sessionId,
    },
  });

  return provider(getAssistantModelId());
}
