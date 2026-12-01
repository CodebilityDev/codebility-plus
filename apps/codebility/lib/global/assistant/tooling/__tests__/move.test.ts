import { describe, expect, it } from "vitest";

import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import { assertColumnOnlyMoveStaysOnBoard } from "@/lib/global/assistant/tooling/write-tools";

describe("column-only move guard", () => {
  it("allows a move within the same board", () => {
    expect(() => assertColumnOnlyMoveStaysOnBoard("board-1", "board-1")).not.toThrow();
  });

  it("rejects a move to another board", () => {
    expect(() => assertColumnOnlyMoveStaysOnBoard("board-1", "board-2")).toThrow(AssistantToolError);
  });

  it("reports the validation error code", () => {
    try {
      assertColumnOnlyMoveStaysOnBoard("board-1", "board-2");
    } catch (error) {
      expect(error).toBeInstanceOf(AssistantToolError);
      expect((error as AssistantToolError).code).toBe("VALIDATION_FAILED");
    }
  });

  it("allows a task that had no board to attach to one", () => {
    expect(() => assertColumnOnlyMoveStaysOnBoard(null, "board-1")).not.toThrow();
  });
});
