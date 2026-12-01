import { afterEach, describe, expect, it, vi } from "vitest";

import {
  canUseFastRead,
  canUseFastWrite,
  DEFAULT_FAST_PATH_MODE,
  getFastPathMode,
  parseFastPathMode,
} from "@/lib/global/assistant/fast-path/config";

describe("parseFastPathMode", () => {
  it.each(["off", "read", "read_write"] as const)("accepts %s", (value) => {
    expect(parseFastPathMode(value)).toBe(value);
  });

  it.each([undefined, "", "OFF", "write", "read-only", " read "])(
    "defaults %j to read_write",
    (value) => {
      expect(parseFastPathMode(value)).toBe("read_write");
    },
  );

  it("exposes read_write as the default", () => {
    expect(DEFAULT_FAST_PATH_MODE).toBe("read_write");
  });
});

describe("getFastPathMode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads ASSISTANT_FAST_PATH", () => {
    vi.stubEnv("ASSISTANT_FAST_PATH", "read");
    expect(getFastPathMode()).toBe("read");
  });

  it("defaults when the variable is unset", () => {
    vi.stubEnv("ASSISTANT_FAST_PATH", "");
    expect(getFastPathMode()).toBe("read_write");
  });

  it("defaults invalid values", () => {
    vi.stubEnv("ASSISTANT_FAST_PATH", "sometimes");
    expect(getFastPathMode()).toBe("read_write");
  });
});

describe("mode gating", () => {
  it.each([
    ["off", false, false],
    ["read", true, false],
    ["read_write", true, true],
  ] as const)("gates %s", (mode, read, write) => {
    expect(canUseFastRead(mode)).toBe(read);
    expect(canUseFastWrite(mode)).toBe(write);
  });
});
