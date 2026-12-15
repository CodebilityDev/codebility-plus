"use client";

import * as React from "react";

import { createTouchPauseStore } from "@/utils/global/services-featured-controls";
import type { TouchPauseStore } from "@/utils/global/services-featured-controls";

export function useTouchPause() {
  const [store] = React.useState<TouchPauseStore>(() => createTouchPauseStore());
  const touched = React.useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => false,
  );

  return { touched, hold: store.hold, release: store.release };
}
