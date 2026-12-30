"use client";

import { useEffect, useRef, useState } from "react";

import type { PendingMutations } from "@/types/global/optimistic-sync";
import type { KanbanBoardState } from "@/types/home/kanban/kanban";
import type { KanbanMutationPayload } from "@/types/home/kanban/optimistic";
import type { KanbanBoardCacheRecord } from "@/utils/home/kanban/kanban-cache";
import {
  buildKanbanBoardCacheRecord,
  isKanbanBoardCacheRecord,
  kanbanCacheKey,
} from "@/utils/home/kanban/kanban-cache";

const DATABASE_NAME = "codebility-kanban";
const DATABASE_VERSION = 1;
const STORE_NAME = "boards";
const WRITE_DEBOUNCE_MS = 250;

export interface UseKanbanPersistenceOptions {
  userId: string | null;
  boardId: string;
  projectId: string;
  sprintId: string;
  state: KanbanBoardState;
  pendingMutations: PendingMutations<
    KanbanMutationPayload,
    KanbanBoardState
  >;
  writeEnabled: boolean;
}

export interface UseKanbanPersistenceResult {
  hydrated: boolean;
  cachedRecord: KanbanBoardCacheRecord | null;
}

interface KanbanHydration {
  userId: string;
  boardId: string;
  projectId: string;
  sprintId: string;
  record: KanbanBoardCacheRecord | null;
}

function canUseIndexedDb(): boolean {
  return (
    typeof window !== "undefined" && typeof window.indexedDB !== "undefined"
  );
}

function openKanbanDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!canUseIndexedDb()) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }

    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not open IndexedDB"));
    request.onblocked = () => reject(new Error("IndexedDB request blocked"));
  });
}

function readStoreRecord(
  database: IDBDatabase,
  key: string,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(key);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not read IndexedDB"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("IndexedDB read aborted"));
  });
}

function writeStoreRecord(
  database: IDBDatabase,
  record: KanbanBoardCacheRecord,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");

    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Could not write IndexedDB"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("IndexedDB write aborted"));
    transaction.objectStore(STORE_NAME).put(record);
  });
}

async function readCachedRecord(
  userId: string,
  boardId: string,
  projectId: string,
  sprintId: string,
): Promise<KanbanBoardCacheRecord | null> {
  if (!canUseIndexedDb()) return null;

  try {
    const database = await openKanbanDatabase();

    try {
      const record = await readStoreRecord(
        database,
        kanbanCacheKey(userId, sprintId),
      );

      if (!isKanbanBoardCacheRecord(record)) return null;
      if (
        record.userId !== userId ||
        record.sprintId !== sprintId ||
        record.boardId !== boardId ||
        record.projectId !== projectId
      ) {
        return null;
      }

      return record;
    } finally {
      database.close();
    }
  } catch {
    return null;
  }
}

async function writeCachedRecord(
  record: KanbanBoardCacheRecord,
): Promise<void> {
  if (!canUseIndexedDb()) return;

  const database = await openKanbanDatabase();

  try {
    await writeStoreRecord(database, record);
  } finally {
    database.close();
  }
}

export function useKanbanPersistence(
  options: UseKanbanPersistenceOptions,
): UseKanbanPersistenceResult {
  const {
    userId,
    boardId,
    projectId,
    sprintId,
    state,
    pendingMutations,
    writeEnabled,
  } = options;
  const [hydration, setHydration] = useState<KanbanHydration | null>(null);
  const hadPendingRef = useRef(false);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (userId === null) return;

    let cancelled = false;

    void readCachedRecord(userId, boardId, projectId, sprintId).then(
      (record) => {
        if (cancelled) return;
        setHydration({ userId, boardId, projectId, sprintId, record });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [userId, boardId, projectId, sprintId]);

  let hydrated = userId === null;
  let cachedRecord: KanbanBoardCacheRecord | null = null;

  if (
    userId !== null &&
    hydration !== null &&
    hydration.userId === userId &&
    hydration.boardId === boardId &&
    hydration.projectId === projectId &&
    hydration.sprintId === sprintId
  ) {
    hydrated = true;
    cachedRecord = hydration.record;
  }

  useEffect(() => {
    if (!hydrated || !writeEnabled || userId === null) return;
    if (state.sprintId !== sprintId || state.boardId !== boardId) return;
    if (!canUseIndexedDb()) return;

    const record = buildKanbanBoardCacheRecord({
      userId,
      boardId,
      projectId,
      sprintId,
      state,
      pendingMutations,
    });
    const hasPending = record.pending.length > 0;
    const writeImmediately = hasPending || hadPendingRef.current;

    hadPendingRef.current = hasPending;

    const enqueueWrite = () => {
      writeChainRef.current = writeChainRef.current
        .then(() => writeCachedRecord(record))
        .catch(() => undefined);
    };

    if (writeImmediately) {
      enqueueWrite();
      return;
    }

    const timer = setTimeout(enqueueWrite, WRITE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [
    hydrated,
    writeEnabled,
    userId,
    boardId,
    projectId,
    sprintId,
    state,
    pendingMutations,
  ]);

  return { hydrated, cachedRecord };
}
