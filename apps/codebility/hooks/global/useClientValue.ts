"use client";

import { useCallback, useSyncExternalStore } from "react";

const snapshots = new WeakMap<() => unknown, unknown>();

const subscribe = () => () => undefined;

function readSnapshot<T>(factory: () => T): T {
  if (!snapshots.has(factory)) {
    snapshots.set(factory, factory());
  }

  return snapshots.get(factory) as T;
}

export function useClientValue<T>(factory: () => T, fallback: T): T {
  const getSnapshot = useCallback(() => readSnapshot(factory), [factory]);

  return useSyncExternalStore(subscribe, getSnapshot, () => fallback);
}
