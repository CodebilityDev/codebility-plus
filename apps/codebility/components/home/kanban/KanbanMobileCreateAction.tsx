"use client";

import { useEffect } from "react";

import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";

export default function KanbanMobileCreateAction({
  kind,
  projectId,
  enabled,
}: {
  kind: "sprint" | "board";
  projectId?: string;
  enabled: boolean;
}) {
  const setMobileCreateAction = useKanbanMobileUiStore(
    (state) => state.setMobileCreateAction,
  );

  useEffect(() => {
    if (!enabled) {
      setMobileCreateAction(null);
      return;
    }

    if (kind === "sprint") {
      if (!projectId) {
        setMobileCreateAction(null);
        return;
      }
      setMobileCreateAction({ kind, projectId });
    } else {
      setMobileCreateAction({ kind });
    }

    return () => {
      setMobileCreateAction(null);
    };
  }, [enabled, kind, projectId, setMobileCreateAction]);

  return null;
}
