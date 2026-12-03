"use client";

import * as React from "react";

import { useNavUser } from "@/hooks/global/useNavUser";
import { getNavUserPromise } from "@/lib/global/nav-user-loader";

export interface AssistantIdentity {
  userId: string | null;
  ready: boolean;
}

export function useAssistantIdentity(): AssistantIdentity {
  const profile = useNavUser();
  const [settled, setSettled] = React.useState(profile !== null);

  React.useEffect(() => {
    if (profile) {
      setSettled(true);
      return;
    }

    let active = true;

    void getNavUserPromise()
      .then((next) => {
        if (active) setSettled(true);
        return next;
      })
      .catch(() => {
        if (active) setSettled(true);
        return null;
      });

    return () => {
      active = false;
    };
  }, [profile]);

  return {
    userId: profile?.id ?? null,
    ready: profile !== null || settled,
  };
}
