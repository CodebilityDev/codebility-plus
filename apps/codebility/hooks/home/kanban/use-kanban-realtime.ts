"use client";

import { useEffect } from "react";
import { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";
import { z } from "zod";

import { createClientClientComponent } from "@/lib/global/supabase-client";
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

    api.setConnection("connecting");

    const client = supabase;
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const apply = (event: KanbanRemoteEvent) => {
      if (!active) return;
      api.applyRemoteEvent(event);
    };

    async function connect() {
      try {
        const { data } = await client.auth.getSession();

        if (data.session) {
          await client.realtime.setAuth(data.session.access_token);
        }
      } catch {
        if (active) api.setConnection("offline");
        return;
      }

      if (!active) return;

      channel = client
        .channel(`kanban-board-${boardId}`)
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
                apply({
                  kind: "column",
                  eventType: "DELETE",
                  columnId: payload.old.id,
                });
              }

              return;
            }

            if (!payload.new.id) return;

            apply({
              kind: "column",
              eventType: payload.eventType === "INSERT" ? "INSERT" : "UPDATE",
              column: {
                id: payload.new.id,
                name: payload.new.name,
                position: payload.new.position,
                updatedAt: payload.new.updated_at ?? null,
              },
            });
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

              apply({ kind: "task", eventType: "DELETE", taskId });

              return;
            }

            const task = toKanbanTask(payload.new);

            if (!task) return;

            if (!api.getState().columnsById[task.columnId]) return;

            apply({
              kind: "task",
              eventType: payload.eventType === "INSERT" ? "INSERT" : "UPDATE",
              task,
            });
          },
        )
        .on("broadcast", { event: "move" }, ({ payload }) => {
          const move = moveBroadcast.safeParse(payload);

          if (!move.success) return;

          apply({ kind: "move", move: move.data });
        })
        .subscribe((status) => {
          if (!active) return;

          if (status !== REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
            api.setConnection("offline");
            return;
          }

          api.setConnection("live");
          api.setBroadcastMove((move) => {
            void channel?.send({ type: "broadcast", event: "move", payload: move });
          });
        });
    }

    void connect();

    return () => {
      active = false;
      api.setBroadcastMove(null);
      if (channel) {
        void client.removeChannel(channel);
      }
    };
  }, [api, boardId, sprintId]);
}
