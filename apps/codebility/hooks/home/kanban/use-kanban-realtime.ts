"use client";

import { useEffect } from "react";
import { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";
import { z } from "zod";

import { createClientClientComponent } from "@/lib/global/supabase-client";
import { normalizeColumnColor } from "@/constants/home/kanban/column-colors";
import type { KanbanStoreApi } from "@/providers/home/kanban/KanbanStoreProvider";
import type { Database } from "@/types/global/supabase";
import type { KanbanRemoteEvent } from "@/types/home/kanban/optimistic";
import { toKanbanTask } from "@/utils/home/kanban/task";

type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];
type ColumnRow = Database["public"]["Tables"]["kanban_columns"]["Row"];

interface UseKanbanRealtimeOptions {
  api: KanbanStoreApi;
  boardId: string;
  sprintId: string;
}

const moveBroadcast = z.object({
  mutationId: z.string().min(1).optional(),
  taskId: z.string().min(1),
  toColumnId: z.string().min(1),
  beforeTaskId: z.string().min(1).nullable(),
  afterTaskId: z.string().min(1).nullable(),
});

export function useKanbanRealtime({
  api,
  boardId,
  sprintId,
}: UseKanbanRealtimeOptions) {
  useEffect(() => {
    const supabase = createClientClientComponent();

    if (!supabase) {
      api.setConnection("offline");
      return;
    }

    const client = supabase;
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let generation = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const clearRetry = () => {
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const removeChannel = () => {
      api.setBroadcastMove(null);
      const current = channel;
      channel = null;

      if (current) {
        void client.removeChannel(current);
      }
    };

    const apply = (event: KanbanRemoteEvent, channelGeneration: number) => {
      if (!active || channelGeneration !== generation) return;
      api.applyRemoteEvent(event);
    };

    function scheduleRetry(channelGeneration: number) {
      if (!active || channelGeneration !== generation || retryTimer !== null) {
        return;
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }

      retryTimer = setTimeout(() => {
        retryTimer = null;

        if (active) startConnection();
      }, 3000);
    }

    async function connect(channelGeneration: number) {
      try {
        const { data } = await client.auth.getSession();

        if (data.session) {
          await client.realtime.setAuth(data.session.access_token);
        }
      } catch {
        if (active && channelGeneration === generation) {
          api.setConnection("offline");
          scheduleRetry(channelGeneration);
        }
        return;
      }

      if (!active || channelGeneration !== generation) return;

      const nextChannel = client
        .channel(`kanban-board-${boardId}-${channelGeneration}`)
        .on<ColumnRow>(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "kanban_columns",
            filter: `board_id=eq.${boardId}`,
          },
          (payload) => {
            if (payload.eventType === "DELETE") {
              if (typeof payload.old.id === "string") {
                apply(
                  {
                    kind: "column",
                    eventType: "DELETE",
                    columnId: payload.old.id,
                  },
                  channelGeneration,
                );
              }

              return;
            }

            if (!payload.new.id) return;

            apply(
              {
                kind: "column",
                eventType: payload.eventType === "INSERT" ? "INSERT" : "UPDATE",
                column: {
                  id: payload.new.id,
                  name: payload.new.name,
                  position: payload.new.position,
                  updatedAt: payload.new.updated_at ?? null,
                  color: normalizeColumnColor(payload.new.color),
                },
              },
              channelGeneration,
            );
          },
        )
        .on<TaskRow>(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "tasks",
            filter: `board_id=eq.${boardId}`,
          },
          (payload) => {
            if (payload.eventType === "DELETE") {
              const taskId = payload.old.id;
              const columnId = payload.old.kanban_column_id;

              if (typeof taskId !== "string") return;

              if (columnId && !api.getState().columnsById[columnId]) return;

              apply(
                { kind: "task", eventType: "DELETE", taskId },
                channelGeneration,
              );

              return;
            }

            const task = toKanbanTask(payload.new);

            if (!task) return;

            if (!api.getState().columnsById[task.columnId]) return;

            apply(
              {
                kind: "task",
                eventType: payload.eventType === "INSERT" ? "INSERT" : "UPDATE",
                task,
              },
              channelGeneration,
            );
          },
        )
        .on("broadcast", { event: "move" }, ({ payload }) => {
          const move = moveBroadcast.safeParse(payload);

          if (!move.success) return;

          apply({ kind: "move", move: move.data }, channelGeneration);
        })
        .subscribe((status) => {
          if (!active || channelGeneration !== generation) return;

          if (status !== REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
            api.setConnection("offline");
            scheduleRetry(channelGeneration);
            return;
          }

          api.setConnection("live");
          api.setBroadcastMove((move) => {
            void nextChannel.send({
              type: "broadcast",
              event: "move",
              payload: move,
            });
          });
        });

      channel = nextChannel;
    }

    function startConnection() {
      generation += 1;
      const channelGeneration = generation;

      clearRetry();
      removeChannel();
      api.setConnection("connecting");
      void connect(channelGeneration);
    }

    function handleOnline() {
      if (active) startConnection();
    }

    function handleOffline() {
      if (!active) return;

      generation += 1;
      clearRetry();
      removeChannel();
      api.setConnection("offline");
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    startConnection();

    return () => {
      active = false;
      generation += 1;
      clearRetry();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      removeChannel();
    };
  }, [api, boardId, sprintId]);
}
