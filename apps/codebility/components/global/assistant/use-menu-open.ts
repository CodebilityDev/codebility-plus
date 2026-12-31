"use client";

import { useSyncExternalStore } from "react";

const OPEN_MENU_SELECTOR =
  '[role="dialog"][data-state="open"], [role="dialog"][aria-modal="true"]';

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-state", "aria-modal"],
  });

  return () => observer.disconnect();
}

function getServerSnapshot() {
  return false;
}

export function useMenuOpen(ignoreId?: string) {
  const getSnapshot = () =>
    Array.from(document.querySelectorAll(OPEN_MENU_SELECTOR)).some(
      (element) => element.id !== ignoreId,
    );

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
