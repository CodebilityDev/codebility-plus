"use client";

import { Loader2Icon } from "lucide-react";

import { cn } from "@codevs/ui";

import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";
import type { KanbanConnection } from "@/types/home/kanban/kanban";

const LABELS: Record<KanbanConnection, string> = {
  connecting: "Connecting",
  live: "Live",
  offline: "Offline",
};

const DOT_CLASSES: Record<KanbanConnection, string> = {
  connecting: "animate-pulse bg-[color:var(--cb-gold)]",
  live: "bg-[color:var(--cb-success)]",
  offline: "bg-[color:var(--cb-w40)]",
};

const TEXT_CLASSES: Record<KanbanConnection, string> = {
  connecting:
    "text-amber-600 dark:text-[color:var(--cb-gold)]",
  live: "text-emerald-700 dark:text-[color:var(--cb-success-text)]",
  offline: "text-gray-500 dark:text-[color:var(--cb-w60)]",
};

export default function KanbanConnectionBadge() {
  const connection = useKanbanStore((state) => state.connection);
  const pending = useKanbanStore(
    (state) => Object.keys(state.pending).length > 0,
  );
  const syncing = useKanbanStore((state) => state.syncing);
  const offline = connection === "offline";
  const busy = syncing && !offline;
  const showPending = !syncing && pending && connection === "live";
  const queuedOffline = offline && pending;
  const tone: KanbanConnection =
    connection === "live" && (showPending || busy) ? "connecting" : connection;

  return (
    <span
      role="status"
      className={cn(
        "inline-flex h-[34px] items-center gap-2 rounded-full border border-black/10 bg-black/[0.04] px-[17px] text-[13px] font-normal leading-4 dark:border-[color:var(--cb-glass-b)] dark:bg-[color:var(--cb-glass)]",
        TEXT_CLASSES[tone],
      )}
    >
      {busy ? (
        <Loader2Icon aria-hidden="true" className="h-4 w-4 animate-spin" />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "h-2 w-2 rounded-full",
            showPending || queuedOffline
              ? "bg-[color:var(--cb-gold)]"
              : DOT_CLASSES[connection],
          )}
        />
      )}
      {queuedOffline
        ? "Offline · queued"
        : busy
          ? "Syncing"
          : showPending
            ? "Pending"
            : LABELS[connection]}
    </span>
  );
}
