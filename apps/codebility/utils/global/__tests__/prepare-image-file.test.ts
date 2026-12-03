import { describe, expect, it } from "vitest";

import {
  calculateCoverCrop,
  clampCropToImage,
} from "@/utils/global/prepare-image-file";

describe("calculateCoverCrop", () => {
  it("crops a landscape image from the sides for a square target", () => {
    expect(calculateCoverCrop(1200, 800, 1)).toEqual({
      x: 200,
      y: 0,
      width: 800,
      height: 800,
    });
  });

  it("crops a portrait image from the top and bottom for a square target", () => {
    expect(calculateCoverCrop(800, 1200, 1)).toEqual({
      x: 0,
      y: 200,
      width: 800,
      height: 800,
    });
  });

  it("keeps the full image when the aspect already matches", () => {
    expect(calculateCoverCrop(1600, 900, 16 / 9)).toEqual({
      x: 0,
      y: 0,
      width: 1600,
      height: 900,
    });
  });

  it("crops a square image for a wide target", () => {
    expect(calculateCoverCrop(1000, 1000, 16 / 9)).toEqual({
      x: 0,
      y: 219,
      width: 1000,
      height: 563,
    });
  });

  it("rejects invalid dimensions", () => {
    expect(() => calculateCoverCrop(0, 100, 1)).toThrow();
    expect(() => calculateCoverCrop(100, 100, 0)).toThrow();
  });
});

describe("clampCropToImage", () => {
  it("rounds a crop that is inside the image", () => {
    expect(
      clampCropToImage(
        { x: 10.2, y: 20.7, width: 100.4, height: 50.3 },
        { width: 200, height: 200 },
      ),
    ).toEqual({ x: 10, y: 21, width: 100, height: 50 });
  });

  it("rejects a crop that leaks outside the image", () => {
    expect(
      clampCropToImage(
        { x: -20, y: 0, width: 100, height: 100 },
        { width: 200, height: 200 },
      ),
    ).toBeNull();
    expect(
      clampCropToImage(
        { x: 0, y: 0, width: 300, height: 100 },
        { width: 200, height: 200 },
      ),
    ).toBeNull();
  });

  it("rejects empty or invalid crops", () => {
    expect(
      clampCropToImage(
        { x: 0, y: 0, width: 0, height: 100 },
        { width: 200, height: 200 },
      ),
    ).toBeNull();
    expect(
      clampCropToImage(
        { x: Number.NaN, y: 0, width: 100, height: 100 },
        { width: 200, height: 200 },
      ),
    ).toBeNull();
  });
});
