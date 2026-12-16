export const OPENCODE_GO_BASE_URL =
  "https://opencode.ai/inference/go/openai/v1";

export const OPENCODE_API_KEY_ENV = "OPENCODE_API_KEY";

export function requireOpenCodeApiKey(): string {
  const value = process.env[OPENCODE_API_KEY_ENV]?.trim();

  if (!value) {
    throw new Error(OPENCODE_API_KEY_ENV + " is not configured");
  }

  return value;
}
