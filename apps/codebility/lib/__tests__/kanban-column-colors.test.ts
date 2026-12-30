/* eslint-disable codebility/route-scope */
import { describe, expect, it } from "vitest";

import {
  COLUMN_COLORS,
  COLUMN_COLOR_IDS,
  DEFAULT_COLUMN_COLOR,
  getColumnColorBackground,
  getColumnColorLabel,
  getColumnColorSwatchBackground,
  normalizeColumnColor,
} from "@/constants/home/kanban/column-colors";

describe("kanban column colors", () => {
  it("normalizes unknown column colors to default", () => {
    expect(DEFAULT_COLUMN_COLOR).toBe("default");
    expect(normalizeColumnColor("teal")).toBe("teal");
    expect(normalizeColumnColor("rose")).toBe("rose");
    expect(normalizeColumnColor(undefined)).toBe("default");
    expect(normalizeColumnColor("neon")).toBe("default");
    expect(normalizeColumnColor(null)).toBe("default");
  });

  it("offers the shared six color presets", () => {
    expect(COLUMN_COLOR_IDS).toEqual([
      "default",
      "blue",
      "violet",
      "teal",
      "amber",
      "rose",
    ]);
    expect(COLUMN_COLORS.map((option) => option.id)).toEqual([
      ...COLUMN_COLOR_IDS,
    ]);
    expect(getColumnColorLabel("teal")).toBe("Teal");
  });

  it("maps colors to column background and swatch tokens", () => {
    expect(getColumnColorBackground("default")).toBe(
      "var(--cb-board-column-default)",
    );
    expect(getColumnColorBackground("violet")).toBe(
      "var(--cb-board-column-violet)",
    );
    expect(getColumnColorSwatchBackground("blue")).toBe(
      "var(--cb-board-card-blue)",
    );
  });
});
