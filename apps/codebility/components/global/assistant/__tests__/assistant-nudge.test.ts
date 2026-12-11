import { describe, expect, it } from "vitest";

import {
  canShowNudge,
  dismissNudgeForSession,
  EMPTY_NUDGE_STATE,
  getNudgeStorage,
  markNudgeShown,
  MOCHI_NUDGE_PHRASES,
  nextNudgeDelayMs,
  NUDGE_FIRST_DELAY_MS,
  NUDGE_INTERVAL_MS,
  NUDGE_MAX_SHOWS,
  NUDGE_STORAGE_KEY,
  NUDGE_VISIBLE_MS,
  nudgePhrase,
  parseNudgeState,
  readNudgeState,
  writeNudgeState,
} from "@/components/global/assistant/assistant-nudge";

class MemoryStorage {
  readonly items = new Map<string, string>();
  failReads = false;
  failWrites = false;

  getItem(key: string) {
    if (this.failReads) throw new Error("denied");

    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error("denied");

    this.items.set(key, value);
  }
}

const SENTENCE = /^[^.!?]+[.!?]$/;

describe("nudge phrases", () => {
  it("keeps member and public phrases separate and non-empty", () => {
    const member = MOCHI_NUDGE_PHRASES.member;
    const publicPhrases = MOCHI_NUDGE_PHRASES.public;

    expect(member.length).toBeGreaterThan(1);
    expect(publicPhrases.length).toBeGreaterThan(1);
    expect(new Set([...member, ...publicPhrases]).size).toBe(
      member.length + publicPhrases.length,
    );
  });

  it("uses short one-sentence phrases", () => {
    for (const phrase of [
      ...MOCHI_NUDGE_PHRASES.member,
      ...MOCHI_NUDGE_PHRASES.public,
    ]) {
      expect(phrase).toMatch(SENTENCE);
      expect(phrase.length).toBeLessThanOrEqual(72);
    }
  });

  it("rotates deterministically and wraps around", () => {
    const member = MOCHI_NUDGE_PHRASES.member;

    expect(nudgePhrase("member", 0)).toBe(member[0]);
    expect(nudgePhrase("member", 1)).toBe(member[1]);
    expect(nudgePhrase("member", member.length)).toBe(member[0]);
    expect(nudgePhrase("member", member.length + 2)).toBe(member[2]);
    expect(nudgePhrase("member", -1)).toBe(member[member.length - 1]);
  });

  it("returns the same phrase for the same index every time", () => {
    expect(nudgePhrase("public", 3)).toBe(nudgePhrase("public", 3));
    expect(nudgePhrase("public", 0)).not.toBe(nudgePhrase("public", 1));
  });
});

describe("nudge schedule", () => {
  it("shows the first nudge after 15 to 20 seconds", () => {
    expect(NUDGE_FIRST_DELAY_MS).toBeGreaterThanOrEqual(15_000);
    expect(NUDGE_FIRST_DELAY_MS).toBeLessThanOrEqual(20_000);
    expect(nextNudgeDelayMs(0)).toBe(NUDGE_FIRST_DELAY_MS);
  });

  it("repeats every 60 to 90 seconds", () => {
    expect(NUDGE_INTERVAL_MS).toBeGreaterThanOrEqual(60_000);
    expect(NUDGE_INTERVAL_MS).toBeLessThanOrEqual(90_000);
    expect(nextNudgeDelayMs(1)).toBe(NUDGE_INTERVAL_MS);
    expect(nextNudgeDelayMs(2)).toBe(NUDGE_INTERVAL_MS);
  });

  it("hides after about 8 seconds", () => {
    expect(NUDGE_VISIBLE_MS).toBeGreaterThanOrEqual(7_000);
    expect(NUDGE_VISIBLE_MS).toBeLessThanOrEqual(9_000);
  });

  it("caps a session at three appearances", () => {
    expect(NUDGE_MAX_SHOWS).toBe(3);
    expect(canShowNudge({ count: 0, dismissed: false })).toBe(true);
    expect(canShowNudge({ count: 2, dismissed: false })).toBe(true);
    expect(canShowNudge({ count: 3, dismissed: false })).toBe(false);
    expect(canShowNudge({ count: 1, dismissed: true })).toBe(false);
  });
});

describe("nudge storage", () => {
  it("uses a stable session key", () => {
    expect(NUDGE_STORAGE_KEY).toBe("codebility.assistant.nudge");
  });

  it("treats missing or malformed values as a fresh session", () => {
    expect(parseNudgeState(null)).toEqual(EMPTY_NUDGE_STATE);
    expect(parseNudgeState("")).toEqual(EMPTY_NUDGE_STATE);
    expect(parseNudgeState("{")).toEqual(EMPTY_NUDGE_STATE);
    expect(parseNudgeState("[]")).toEqual(EMPTY_NUDGE_STATE);
    expect(parseNudgeState("null")).toEqual(EMPTY_NUDGE_STATE);
  });

  it("clamps stored counts to the session limit", () => {
    expect(parseNudgeState('{"count":-4,"dismissed":false}')).toEqual({
      count: 0,
      dismissed: false,
    });
    expect(parseNudgeState('{"count":2.9,"dismissed":true}')).toEqual({
      count: 2,
      dismissed: true,
    });
    expect(parseNudgeState('{"count":99,"dismissed":false}').count).toBe(
      NUDGE_MAX_SHOWS,
    );
  });

  it("persists show counts across reads", () => {
    const storage = new MemoryStorage();
    const first = markNudgeShown(storage, EMPTY_NUDGE_STATE);
    const second = markNudgeShown(storage, first);

    expect(first.count).toBe(1);
    expect(second.count).toBe(2);
    expect(readNudgeState(storage)).toEqual(second);
    expect(markNudgeShown(storage, second).count).toBe(3);
    expect(readNudgeState(storage).count).toBe(3);
  });

  it("persists dismissal for the session", () => {
    const storage = new MemoryStorage();
    const shown = markNudgeShown(storage, EMPTY_NUDGE_STATE);
    const dismissed = dismissNudgeForSession(storage, shown);

    expect(dismissed).toEqual({ count: 1, dismissed: true });
    expect(readNudgeState(storage)).toEqual(dismissed);
    expect(canShowNudge(readNudgeState(storage))).toBe(false);
  });

  it("fails soft when session storage is unavailable", () => {
    const storage = new MemoryStorage();

    expect(readNudgeState(null)).toEqual(EMPTY_NUDGE_STATE);
    expect(writeNudgeState(null, EMPTY_NUDGE_STATE)).toBe(false);
    expect(markNudgeShown(null, EMPTY_NUDGE_STATE).count).toBe(1);

    storage.failReads = true;
    expect(readNudgeState(storage)).toEqual(EMPTY_NUDGE_STATE);

    storage.failReads = false;
    storage.failWrites = true;
    expect(writeNudgeState(storage, EMPTY_NUDGE_STATE)).toBe(false);
    expect(markNudgeShown(storage, EMPTY_NUDGE_STATE).count).toBe(1);
  });

  it("has no session storage outside the browser", () => {
    expect(getNudgeStorage()).toBeNull();
  });
});
