import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";

import {
  FAST_PATH_LOG_PREFIX,
  logFastPathEvent,
  serializeFastPathEvent,
  toFastPathErrorCode,
} from "@/lib/global/assistant/fast-path/telemetry";

function parseLine(line: string): Record<string, unknown> {
  expect(line.startsWith(FAST_PATH_LOG_PREFIX + " ")).toBe(true);

  return JSON.parse(
    line.slice(FAST_PATH_LOG_PREFIX.length + 1),
  ) as Record<string, unknown>;
}

describe("serializeFastPathEvent", () => {
  it("serializes a hit as one prefixed JSON line", () => {
    const line = serializeFastPathEvent({
      event: "hit",
      mode: "read_write",
      kind: "read",
      tool: "getMyWork",
      latencyMs: 12.4,
      textLength: 8,
    });

    expect(line).not.toContain("\n");
    expect(parseLine(line)).toEqual({
      event: "hit",
      mode: "read_write",
      kind: "read",
      tool: "getMyWork",
      latencyMs: 12,
      textLength: 8,
    });
  });

  it("serializes a miss without kind, tool or latency", () => {
    expect(
      parseLine(
        serializeFastPathEvent({
          event: "miss",
          mode: "read_write",
          textLength: 5,
        }),
      ),
    ).toEqual({ event: "miss", mode: "read_write", textLength: 5 });
  });

  it("serializes a fallback with a short error code", () => {
    expect(
      parseLine(
        serializeFastPathEvent({
          event: "fallback",
          mode: "read",
          kind: "write",
          textLength: 42,
          errorCode: "FORBIDDEN_ROLE",
        }),
      ),
    ).toEqual({
      event: "fallback",
      mode: "read",
      kind: "write",
      textLength: 42,
      errorCode: "FORBIDDEN_ROLE",
    });
  });

  it("rounds and clamps numeric fields", () => {
    const payload = parseLine(
      serializeFastPathEvent({
        event: "hit",
        mode: "read",
        latencyMs: -3.4,
        textLength: Number.NaN,
      }),
    );

    expect(payload.latencyMs).toBe(0);
    expect(payload).not.toHaveProperty("textLength");
  });

  it("ignores properties outside the schema, including user text", () => {
    const line = serializeFastPathEvent({
      event: "miss",
      mode: "read_write",
      textLength: 8,
      text: "secret user text",
      messageId: "msg-1",
    } as never);

    expect(line).not.toContain("secret user text");
    expect(line).not.toContain("msg-1");
    expect(parseLine(line)).toEqual({
      event: "miss",
      mode: "read_write",
      textLength: 8,
    });
  });
});

describe("logFastPathEvent", () => {
  let infoSpy: MockInstance;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  afterEach(() => {
    infoSpy.mockRestore();
  });

  it("writes exactly one line per event", () => {
    const fields = {
      event: "hit" as const,
      mode: "read" as const,
      kind: "read" as const,
      tool: "whoami",
      latencyMs: 3,
      textLength: 6,
    };

    logFastPathEvent(fields);

    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy.mock.calls[0]?.[0]).toBe(serializeFastPathEvent(fields));
  });

  it("never logs user text or message ids", () => {
    logFastPathEvent({
      event: "miss",
      mode: "read_write",
      textLength: 8,
      text: "Fix login",
      messageId: "msg-1",
    } as never);

    const logged = infoSpy.mock.calls
      .map((call) => call.map((value) => String(value)).join(" "))
      .join("\n");

    expect(logged).toContain(FAST_PATH_LOG_PREFIX);
    expect(logged).not.toContain("Fix login");
    expect(logged).not.toContain("msg-1");
  });

  it("swallows logging failures", () => {
    infoSpy.mockImplementation(() => {
      throw new Error("closed");
    });

    expect(() =>
      logFastPathEvent({ event: "miss", mode: "off", textLength: 0 }),
    ).not.toThrow();
  });
});

describe("toFastPathErrorCode", () => {
  it.each([
    [new Error("Fast-path tool failed: FORBIDDEN_ROLE"), "FORBIDDEN_ROLE"],
    [new Error("Fast-path tool failed: NOT_FOUND"), "NOT_FOUND"],
    [new Error("Fast-path tool is unavailable: getMyWork"), "internal"],
    [new Error("boom"), "internal"],
    ["FORBIDDEN_ROLE", "internal"],
    [undefined, "internal"],
  ])("maps %s", (error, expected) => {
    expect(toFastPathErrorCode(error)).toBe(expected);
  });
});
