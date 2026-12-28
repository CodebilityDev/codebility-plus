"use client";

import { useEffect } from "react";
import { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";
import { toast } from "sonner";

import { kanbanBoardEventRowSchema } from "@/lib/global/kanban/commands";
import { createClientClientComponent } from "@/lib/global/supabase-client";
import type { KanbanStoreApi } from "@/store/home/kanban/kanban-store";
import type { KanbanBoardSnapshot } from "@/types/home/kanban/kanban";
import type { Database } from "@/types/global/supabase";
import { fetchKanbanSnapshot } from "@/utils/home/kanban/commands-client";

type BoardEventRow =
  Database["public"]["Tables"]["kanban_board_events"]["Row"];

interface UseKanbanRealtimeOptions {
  store: KanbanStoreApi;
  boardId: string;
  sprintId: string;
}

const RESYNC_DEBOUNCE_MS = 150;
const RETRY_DELAY_MS = 250;
const RETRY_LIMIT = 5;
const FALLBACK_RESYNC_MS = 4500;
const HEALTH_RESYNC_MS = 30_000;

export function useKanbanRealtime({
  store,
  boardId,
}: UseKanbanRealtimeOptions) {
  useEffect(() => {
    const supabase = createClientClientComponent();

    if (!supabase) {
      store.getState().setConnection("offline");
      return;
    }

    let active = true;
    let highestRevision = store.getState().revision;
    let fetchToken = 0;
    let resyncTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function hasPendingCommands() {
      const state = store.getState();

      return (
        Object.keys(state.pendingCommands).length > 0 ||
        Object.keys(state.pending).length > 0
      );
    }

    function clearResyncTimer() {
      if (resyncTimer === null) return;
      clearTimeout(resyncTimer);
      resyncTimer = null;
    }

    function clearRetryTimer() {
      if (retryTimer === null) return;
      clearTimeout(retryTimer);
      retryTimer = null;
    }

    function clearFallbackTimer() {
      if (fallbackTimer === null) return;
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }

    function armFallback() {
      if (fallbackTimer !== null || !hasPendingCommands()) return;

      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;

        if (!active || !hasPendingCommands()) return;

        store.getState().clearPendingCommands();
        scheduleResync(0);
      }, FALLBACK_RESYNC_MS);
    }

    function scheduleRetry(token: number, attempt: number) {
      if (attempt >= RETRY_LIMIT) return;

      clearRetryTimer();
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void loadSnapshot(token, attempt + 1);
      }, RETRY_DELAY_MS);
    }

    async function loadSnapshot(token: number, attempt: number) {
      if (!active || token !== fetchToken) return;

      let snapshot: KanbanBoardSnapshot;

      try {
        snapshot = await fetchKanbanSnapshot(boardId);
      } catch {
        if (token !== fetchToken) return;
        scheduleRetry(token, attempt);
        return;
      }

      if (token !== fetchToken) return;

      if (snapshot.revision < highestRevision) {
        scheduleRetry(token, attempt);
        return;
      }

      if (hasPendingCommands()) {
        armFallback();
        return;
      }

      highestRevision = Math.max(highestRevision, snapshot.revision);
      store.getState().applySnapshot(snapshot);
    }

    function scheduleResync(delay = RESYNC_DEBOUNCE_MS) {
      clearResyncTimer();
      clearRetryTimer();

      if (!active) return;

      fetchToken += 1;

      const token = fetchToken;

      resyncTimer = setTimeout(() => {
        resyncTimer = null;
        void loadSnapshot(token, 0);
      }, delay);
    }

    function handleEvent(row: unknown) {
      const parsed = kanbanBoardEventRowSchema.safeParse(row);

      if (!parsed.success) return;

      const event = parsed.data;

      if (event.board_id !== boardId) return;

      highestRevision = Math.max(highestRevision, event.revision);
      store.getState().ackCommand(event.command_id);

      if (event.status === "failed") {
        toast.error(event.error ?? "Could not apply the kanban change.");
      }

      if (hasPendingCommands()) {
        armFallback();
        return;
      }

      clearFallbackTimer();
      scheduleResync();
    }

    function handleStatus(status: REALTIME_SUBSCRIBE_STATES) {
      if (!active) return;

      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
        store.getState().setConnection("live");
        store.getState().clearPendingCommands();
        highestRevision = Math.max(highestRevision, store.getState().revision);
        clearFallbackTimer();
        scheduleResync(0);
        return;
      }

      store.getState().setConnection("offline");
    }

    function syncFallbackTimer() {
      if (!active) return;

      if (!hasPendingCommands()) {
        clearFallbackTimer();
        return;
      }

      armFallback();
    }

    const unsubscribe = store.subscribe(syncFallbackTimer);
    const healthTimer = setInterval(() => {
      if (!active || hasPendingCommands()) return;
      scheduleResync();
    }, HEALTH_RESYNC_MS);

    syncFallbackTimer();
    store.getState().setConnection("connecting");

    const channel = supabase
      .channel(`kanban-board-${boardId}`)
      .on<BoardEventRow>(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "kanban_board_events",
          filter: `board_id=eq.${boardId}`,
        },
        (payload) => {
          handleEvent(payload.new);
        },
      )
      .subscribe(handleStatus);

    return () => {
      active = false;
      fetchToken += 1;
      clearResyncTimer();
      clearRetryTimer();
      clearFallbackTimer();
      clearInterval(healthTimer);
      unsubscribe();
      void supabase.removeChannel(channel);
    };
  }, [store, boardId]);
}
