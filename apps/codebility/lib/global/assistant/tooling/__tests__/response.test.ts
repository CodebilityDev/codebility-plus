import { describe, expect, it, vi } from "vitest";

import {
  AssistantToolError,
  MAX_RESPONSE_BYTES,
} from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantEnvelope,
  AssistantErrorEnvelope,
} from "@/lib/global/assistant/tooling/contracts";
import {
  decodeCursor,
  encodeCursor,
  pageFrom,
  parseLimit,
  runTool,
} from "@/lib/global/assistant/tooling/response";

interface Row {
  taskId: string;
  title: string;
}

function makeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({
    taskId: "task-" + String(index).padStart(4, "0"),
    title: "Row " + index,
  }));
}

function asErrorEnvelope(result: unknown): AssistantErrorEnvelope {
  return result as AssistantErrorEnvelope;
}

function asEnvelope<T>(result: unknown): AssistantEnvelope<T> {
  return result as AssistantEnvelope<T>;
}

describe("response envelope", () => {
  it("wraps data in a success envelope", async () => {
    const result = await runTool(() =>
      Promise.resolve({ data: { hello: "world" } }),
    );

    expect(result.data).toEqual({ hello: "world" });
    expect(result.meta.cached).toBe(false);
    expect(result.meta.version).toBe(1);
    expect(result.meta.truncated).toBeUndefined();
    expect(result.meta.tookMs).toBeGreaterThanOrEqual(0);
    expect(asEnvelope<{ hello: string }>(result).page).toBeUndefined();
  });

  it("wraps an AssistantToolError in an error envelope", async () => {
    const result = await runTool(() =>
      Promise.reject(
        new AssistantToolError("FORBIDDEN_PROJECT", "No project access.", {
          projectId: "p-1",
        }),
      ),
    );

    expect(result.data).toBeNull();
    expect(asErrorEnvelope(result).error).toEqual({
      code: "FORBIDDEN_PROJECT",
      message: "No project access.",
      details: { projectId: "p-1" },
    });
    expect(result.meta.version).toBe(1);
  });

  it("maps unknown failures to INTERNAL", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const result = await runTool(() =>
      Promise.reject(new Error("database exploded with secrets")),
    );

    const error = asErrorEnvelope(result).error;
    expect(error.code).toBe("INTERNAL");
    expect(error.message).toBe("The tool could not complete.");
    expect(error.message).not.toContain("database exploded");
    expect(consoleError).toHaveBeenCalled();

    consoleError.mockRestore();
  });

  it("keeps page metadata for a small payload", async () => {
    const result = await runTool(() =>
      Promise.resolve({
        data: makeRows(2),
        page: { nextCursor: "next-cursor", hasMore: false },
      }),
    );

    expect(asEnvelope<Row[]>(result).page).toEqual({
      nextCursor: "next-cursor",
      hasMore: false,
    });
    expect(result.meta.truncated).toBeUndefined();
  });
});

describe("response truncation", () => {
  it("marks truncation for a 5000-row payload", async () => {
    const input = makeRows(5000);

    expect(Buffer.byteLength(JSON.stringify(input), "utf8")).toBeGreaterThan(
      MAX_RESPONSE_BYTES,
    );

    const result = await runTool(() => Promise.resolve({ data: input }));

    expect(result.meta.truncated).toBe(true);

    const data = result.data;
    if (!data) throw new Error("expected truncated data");
    expect(data.length).toBeLessThan(input.length);
    expect(data.length).toBeGreaterThan(0);
    expect(data[0]).toEqual(input[0]);
    expect(data[data.length - 1]).toEqual(input[data.length - 1]);
    expect(Buffer.byteLength(JSON.stringify(data), "utf8")).toBeLessThanOrEqual(
      MAX_RESPONSE_BYTES,
    );
  });

  it("forces hasMore when a page is truncated", async () => {
    const result = await runTool(() =>
      Promise.resolve({
        data: makeRows(5000),
        page: { nextCursor: null, hasMore: false },
      }),
    );

    expect(result.meta.truncated).toBe(true);
    expect(asEnvelope<Row[]>(result).page?.hasMore).toBe(true);
  });
});

describe("parseLimit", () => {
  it("defaults to 25 when no limit is supplied", () => {
    expect(parseLimit(undefined)).toBe(25);
  });

  it("honours an explicit fallback", () => {
    expect(parseLimit(undefined, 10)).toBe(10);
  });

  it("clamps limits into 1..100", () => {
    expect(parseLimit(1)).toBe(1);
    expect(parseLimit(100)).toBe(100);
    expect(parseLimit(0)).toBe(1);
    expect(parseLimit(-5)).toBe(1);
    expect(parseLimit(101)).toBe(100);
    expect(parseLimit(999999)).toBe(100);
  });

  it("truncates fractional limits", () => {
    expect(parseLimit(3.9)).toBe(3);
    expect(parseLimit(0.5)).toBe(1);
  });
});

describe("cursor helpers", () => {
  it("roundtrips an offset", () => {
    expect(decodeCursor(encodeCursor(0))).toBe(0);
    expect(decodeCursor(encodeCursor(25))).toBe(25);
    expect(decodeCursor(encodeCursor(4200))).toBe(4200);
    expect(decodeCursor(encodeCursor(3.9))).toBe(3);
  });

  it("treats a missing cursor as the first page", () => {
    expect(decodeCursor(undefined)).toBe(0);
    expect(decodeCursor("")).toBe(0);
  });

  it("treats malformed cursors as the first page", () => {
    expect(decodeCursor("not-a-cursor")).toBe(0);
    expect(
      decodeCursor(Buffer.from("not json", "utf8").toString("base64url")),
    ).toBe(0);
    expect(
      decodeCursor(
        Buffer.from(JSON.stringify({ nope: 1 }), "utf8").toString("base64url"),
      ),
    ).toBe(0);
    expect(
      decodeCursor(
        Buffer.from(JSON.stringify({ o: -4 }), "utf8").toString("base64url"),
      ),
    ).toBe(0);
    expect(
      decodeCursor(
        Buffer.from(JSON.stringify({ o: "7" }), "utf8").toString("base64url"),
      ),
    ).toBe(0);
    expect(
      decodeCursor(
        Buffer.from(JSON.stringify({ o: null }), "utf8").toString("base64url"),
      ),
    ).toBe(0);
  });
});

describe("pageFrom", () => {
  it("emits a next cursor while more rows exist", () => {
    expect(pageFrom(10, 25, 25)).toEqual({
      nextCursor: encodeCursor(35),
      hasMore: true,
    });
  });

  it("closes the page on the last slice", () => {
    expect(pageFrom(0, 3, 25, 3)).toEqual({
      nextCursor: null,
      hasMore: false,
      totalCount: 3,
    });
  });
});
