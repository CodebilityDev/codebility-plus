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

export interface TouchPauseStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => boolean;
  hold: () => void;
  release: () => void;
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

export function createTouchPauseStore(
  delayMs = FEATURED_TOUCH_PAUSE_MS,
): TouchPauseStore {
  let touched = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function emit() {
    for (const listener of listeners) listener();
  }

  function clear() {
    if (timer === undefined) return;

    clearTimeout(timer);
    timer = undefined;
  }

  function setTouched(next: boolean) {
    if (touched === next) return;

    touched = next;
    emit();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);

        if (listeners.size === 0) {
          clear();
          touched = false;
        }
      };
    },
    getSnapshot() {
      return touched;
    },
    hold() {
      clear();
      setTouched(true);
      timer = setTimeout(() => {
        timer = undefined;
        setTouched(false);
      }, delayMs);
    },
    release() {
      clear();
      setTouched(false);
    },
  };
}
