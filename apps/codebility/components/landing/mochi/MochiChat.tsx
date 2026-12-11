"use client";

import dynamic from "next/dynamic";
import * as React from "react";

import { useAssistantIdentity } from "@/hooks/global/useAssistantIdentity";

const AssistantPanel = dynamic(
  () =>
    import("@/components/global/assistant/AssistantPanel").then(
      (module) => module.AssistantPanel,
    ),
  {
    ssr: false,
    loading: () => <MochiChatFallback />,
  },
);

function MochiChatFallback() {
  return (
    <div
      aria-hidden
      className="h-[min(40rem,calc(100dvh-8rem))] w-full rounded-[26px] border border-white/10 bg-[#0b0813]/90 motion-safe:animate-pulse"
    />
  );
}

export function MochiChat() {
  const { userId, ready } = useAssistantIdentity();
  const baseId = React.useId();
  const panelId = baseId + "-panel";
  const titleId = baseId + "-title";

  if (!ready) return <MochiChatFallback />;

  return (
    <AssistantPanel
      key={userId ?? "anonymous"}
      variant={userId ? "member" : "public"}
      userId={userId}
      panelId={panelId}
      titleId={titleId}
      presentation="embedded"
      showClose={false}
    />
  );
}
