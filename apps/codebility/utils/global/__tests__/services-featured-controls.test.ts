import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createTouchPauseStore,
  FEATURED_AUTOPLAY_INTERVAL_MS,
  FEATURED_TOUCH_PAUSE_MS,
  featuredAnnouncement,
  isFeaturedPaused,
  nextFeaturedSlideId,
  shouldAutoplay,
} from "@/utils/global/services-featured-controls";

afterEach(() => {
  vi.useRealTimers();
});

describe("featured slider autoplay", () => {
  it("runs only with multiple slides and no reduced-motion preference", () => {
    const state = { paused: false, focused: false, touched: false };

    expect(
      shouldAutoplay({ slideCount: 2, reducedMotion: false, state }),
    ).toBe(true);
    expect(
      shouldAutoplay({ slideCount: 1, reducedMotion: false, state }),
    ).toBe(false);
    expect(
      shouldAutoplay({ slideCount: 2, reducedMotion: true, state }),
    ).toBe(false);
  });

  it("pauses while keyboard focus is inside the slider", () => {
    expect(isFeaturedPaused({ paused: false, focused: true, touched: false })).toBe(
      true,
    );
    expect(
      shouldAutoplay({
        slideCount: 2,
        reducedMotion: false,
        state: { paused: false, focused: true, touched: false },
      }),
    ).toBe(false);
  });

  it("pauses while manually paused or touched", () => {
    expect(isFeaturedPaused({ paused: true, focused: false, touched: false })).toBe(
      true,
    );
    expect(isFeaturedPaused({ paused: false, focused: false, touched: true })).toBe(
      true,
    );
  });

  it("advances in order and wraps around", () => {
    expect(nextFeaturedSlideId(["a", "b", "c"], "a")).toBe("b");
    expect(nextFeaturedSlideId(["a", "b", "c"], "c")).toBe("a");
    expect(nextFeaturedSlideId(["a", "b", "c"], "missing")).toBe("a");
    expect(nextFeaturedSlideId([], "a")).toBe("a");
  });
});

describe("featured slider touch pause", () => {
  it("pauses for eight seconds after a touch and then resumes", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const store = createTouchPauseStore();
    const unsubscribe = store.subscribe(onChange);

    expect(FEATURED_TOUCH_PAUSE_MS).toBe(8000);

    store.hold();
    expect(store.getSnapshot()).toBe(true);

    vi.advanceTimersByTime(FEATURED_TOUCH_PAUSE_MS - 1);
    expect(store.getSnapshot()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("restarts the eight-second hold on another touch", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const store = createTouchPauseStore();
    const unsubscribe = store.subscribe(onChange);

    store.hold();
    vi.advanceTimersByTime(5000);
    store.hold();
    vi.advanceTimersByTime(5000);

    expect(store.getSnapshot()).toBe(true);

    vi.advanceTimersByTime(3000);
    expect(store.getSnapshot()).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("clears the hold immediately when Play is pressed", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const store = createTouchPauseStore();
    const unsubscribe = store.subscribe(onChange);

    store.hold();
    store.release();

    expect(store.getSnapshot()).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(FEATURED_TOUCH_PAUSE_MS);
    expect(onChange).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("clears the timer when the last subscriber unsubscribes", () => {
    vi.useFakeTimers();
    const store = createTouchPauseStore();
    const unsubscribe = store.subscribe(() => undefined);

    store.hold();
    unsubscribe();

    expect(store.getSnapshot()).toBe(false);

    vi.advanceTimersByTime(FEATURED_TOUCH_PAUSE_MS);
    expect(store.getSnapshot()).toBe(false);
  });
});

describe("featured slider live region", () => {
  it("announces a selected thumbnail", () => {
    expect(
      featuredAnnouncement({ kind: "show", prefix: "Showing", name: "Alpha" }),
    ).toBe("Showing Alpha");
  });

  it("clears the announcement on automatic advance", () => {
    expect(featuredAnnouncement({ kind: "advance" })).toBe("");
  });

  it("uses the six-and-a-half-second autoplay cadence", () => {
    expect(FEATURED_AUTOPLAY_INTERVAL_MS).toBe(6500);
  });
});
