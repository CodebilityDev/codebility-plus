import { describe, expect, it } from "vitest";

import { resolvePosition } from "@/utils/global/kanban/position";

describe("resolvePosition", () => {
  it("keeps integer positions and renumbers when no gap remains", () => {
    expect(resolvePosition(1000, 2000)).toEqual({
      position: 1500,
      renumber: false,
    });
    expect(resolvePosition(1000, 1500)).toEqual({
      position: 1250,
      renumber: false,
    });
    expect(resolvePosition(1000, 1001)).toEqual({
      position: 0,
      renumber: true,
    });
    expect(resolvePosition(1000, 1000)).toEqual({
      position: 0,
      renumber: true,
    });
  });

  it("never produces fractional positions under repeated midpoint inserts", () => {
    const previous = 1000;
    let next = 2000;

    for (let index = 0; index < 20; index += 1) {
      const plan = resolvePosition(previous, next);

      if (plan.renumber) break;

      expect(Number.isInteger(plan.position)).toBe(true);
      expect(plan.position).toBeGreaterThan(previous);
      expect(plan.position).toBeLessThan(next);
      next = plan.position;
    }
  });

  it("coerces numeric strings from Postgres before doing math", () => {
    expect(resolvePosition("1000", null)).toEqual({
      position: 2000,
      renumber: false,
    });
    expect(resolvePosition(null, "2000")).toEqual({
      position: 1000,
      renumber: false,
    });
    expect(resolvePosition("1000", "2000")).toEqual({
      position: 1500,
      renumber: false,
    });
    expect(resolvePosition("1000", "1000")).toEqual({
      position: 0,
      renumber: true,
    });
  });
});
