/* eslint-disable codebility/route-scope */
import { describe, expect, it } from "vitest";

import {
  assignPositions,
  MIN_POSITION_GAP,
  POSITION_GAP,
  resolvePosition,
} from "@/utils/home/kanban/position";

describe("fractional kanban positions", () => {
  it("uses a midpoint between adjacent cards instead of renumbering", () => {
    expect(resolvePosition(1000, 2000)).toEqual({ position: 1500, renumber: false });
    expect(resolvePosition(1500, 1600)).toEqual({ position: 1550, renumber: false });
  });

  it("places cards at the start and end with a single row update", () => {
    expect(resolvePosition(null, 1000)).toEqual({ position: 0, renumber: false });
    expect(resolvePosition(1000, null)).toEqual({
      position: 2000,
      renumber: false,
    });
    expect(resolvePosition(null, null)).toEqual({
      position: POSITION_GAP,
      renumber: false,
    });
  });

  it("rebalances only when midpoint precision gets too tight", () => {
    const prev = 1000;
    const next = prev + MIN_POSITION_GAP;

    expect(resolvePosition(prev, next)).toEqual({ position: 0, renumber: true });
    expect(resolvePosition(prev, prev + MIN_POSITION_GAP * 2)).toEqual({
      position: prev + MIN_POSITION_GAP,
      renumber: false,
    });
  });

  it("renumbers a destination column with even spacing when required", () => {
    expect(assignPositions(["a", "b", "c"])).toEqual([
      { id: "a", position: 1000 },
      { id: "b", position: 2000 },
      { id: "c", position: 3000 },
    ]);
  });
});
