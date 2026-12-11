import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";

export const NUDGE_STORAGE_KEY = "codebility.assistant.nudge";
export const NUDGE_MAX_SHOWS = 3;
export const NUDGE_FIRST_DELAY_MS = 16_000;
export const NUDGE_INTERVAL_MS = 72_000;
export const NUDGE_VISIBLE_MS = 8_000;

export interface NudgeState {
  count: number;
  dismissed: boolean;
}

export interface NudgeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const EMPTY_NUDGE_STATE: NudgeState = { count: 0, dismissed: false };

export const MOCHI_NUDGE_PHRASES: Record<AssistantVariant, readonly string[]> = {
  member: [
    "Need a hand with your tasks or projects?",
    "Try 'My tasks' and I'll show you what needs attention.",
    "Ask me about applicants, projects, or your account any time.",
    "I can look things up and open the right page for you.",
  ],
  public: [
    "Need a hand finding your way around?",
    "Ask me anything about our services, CoDevs, or booking a call.",
    "I can answer quick questions about how Codebility works.",
    "I can help you pick a service or book a call.",
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;

  return Math.min(NUDGE_MAX_SHOWS, Math.max(0, Math.floor(value)));
}

export function parseNudgeState(raw: string | null): NudgeState {
  if (!raw) return { ...EMPTY_NUDGE_STATE };

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isRecord(parsed)) return { ...EMPTY_NUDGE_STATE };

    return {
      count: clampCount(parsed.count),
      dismissed: parsed.dismissed === true,
    };
  } catch {
    return { ...EMPTY_NUDGE_STATE };
  }
}

export function getNudgeStorage(): NudgeStorage | null {
  if (typeof window === "undefined") return null;

  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readNudgeState(storage: NudgeStorage | null): NudgeState {
  if (!storage) return { ...EMPTY_NUDGE_STATE };

  try {
    return parseNudgeState(storage.getItem(NUDGE_STORAGE_KEY));
  } catch {
    return { ...EMPTY_NUDGE_STATE };
  }
}

export function writeNudgeState(
  storage: NudgeStorage | null,
  state: NudgeState,
): boolean {
  if (!storage) return false;

  try {
    storage.setItem(NUDGE_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function markNudgeShown(
  storage: NudgeStorage | null,
  state: NudgeState,
): NudgeState {
  const next: NudgeState = {
    count: clampCount(state.count + 1),
    dismissed: state.dismissed,
  };

  writeNudgeState(storage, next);

  return next;
}

export function dismissNudgeForSession(
  storage: NudgeStorage | null,
  state: NudgeState,
): NudgeState {
  const next: NudgeState = { count: clampCount(state.count), dismissed: true };

  writeNudgeState(storage, next);

  return next;
}

export function canShowNudge(state: NudgeState): boolean {
  return !state.dismissed && state.count < NUDGE_MAX_SHOWS;
}

export function nextNudgeDelayMs(shownCount: number): number {
  return shownCount <= 0 ? NUDGE_FIRST_DELAY_MS : NUDGE_INTERVAL_MS;
}

export function nudgePhrase(variant: AssistantVariant, index: number): string {
  const phrases = MOCHI_NUDGE_PHRASES[variant];
  const offset =
    ((Math.trunc(index) % phrases.length) + phrases.length) % phrases.length;

  return phrases[offset] ?? phrases[0] ?? "";
}
