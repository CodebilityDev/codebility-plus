export const FEATURED_AUTOPLAY_INTERVAL_MS = 6500;
export const FEATURED_TOUCH_PAUSE_MS = 8000;

export interface FeaturedPauseState {
  paused: boolean;
  focused: boolean;
  touched: boolean;
}

export interface FeaturedAutoplayOptions {
  slideCount: number;
  reducedMotion: boolean;
  state: FeaturedPauseState;
}

export interface TouchPauseController {
  hold: () => void;
  release: () => void;
  dispose: () => void;
}

export type FeaturedAnnouncement =
  | { kind: "show"; prefix: string; name: string }
  | { kind: "advance" };

export function isFeaturedPaused(state: FeaturedPauseState): boolean {
  return state.paused || state.focused || state.touched;
}

export function shouldAutoplay({
  slideCount,
  reducedMotion,
  state,
}: FeaturedAutoplayOptions): boolean {
  return slideCount > 1 && !reducedMotion && !isFeaturedPaused(state);
}

export function nextFeaturedSlideId(
  slideIds: readonly string[],
  currentId: string,
): string {
  if (slideIds.length === 0) return currentId;

  const index = slideIds.indexOf(currentId);

  if (index < 0) return slideIds[0] ?? currentId;

  return slideIds[(index + 1) % slideIds.length] ?? currentId;
}

export function featuredAnnouncement(event: FeaturedAnnouncement): string {
  if (event.kind === "advance") return "";

  return event.prefix + " " + event.name;
}

export function createTouchPauseController(
  onChange: (touched: boolean) => void,
  delayMs = FEATURED_TOUCH_PAUSE_MS,
): TouchPauseController {
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    if (timer === undefined) return;

    clearTimeout(timer);
    timer = undefined;
  }

  return {
    hold() {
      onChange(true);
      clear();
      timer = setTimeout(() => {
        timer = undefined;
        onChange(false);
      }, delayMs);
    },
    release() {
      clear();
      onChange(false);
    },
    dispose() {
      clear();
    },
  };
}
