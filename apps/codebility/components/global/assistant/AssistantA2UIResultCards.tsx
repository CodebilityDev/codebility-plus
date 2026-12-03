"use client";

import { cn } from "@codevs/ui";
import * as React from "react";

import { AssistantA2UISurface } from "@/components/global/assistant/AssistantA2UISurface";
import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import {
  buildKnowledgeSurfaceMessages,
  buildProfileSurfaceMessages,
} from "@/components/global/assistant/a2ui/cards";
import type {
  AssistantA2UIKnowledge,
  AssistantA2UIProfile,
} from "@/components/global/assistant/a2ui/cards";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";

interface AssistantA2UIResultProps {
  profiles: AssistantA2UIProfile[];
  variant: AssistantVariant;
  className?: string;
}

interface AssistantA2UIKnowledgeProps {
  knowledge: AssistantA2UIKnowledge;
  variant: AssistantVariant;
  className?: string;
}

function ProfileFallback({
  profiles,
  variant,
  className,
}: AssistantA2UIResultProps) {
  const theme = assistantTheme[variant];

  return (
    <div
      className={cn(
        "w-full max-w-[92%] space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 py-3",
        className,
      )}
    >
      {profiles.map((profile) => {
        const target = resolveAssistantLinkHref(profile.href);
        if (!target) return null;

        return (
          <div key={profile.href} className="space-y-0.5 text-xs">
            <a
              href={target.href}
              className="font-medium underline underline-offset-2"
            >
              {profile.name}
            </a>
            <p className={cn("text-[11px]", theme.muted)}>{profile.role}</p>
          </div>
        );
      })}
    </div>
  );
}

export function AssistantA2UIProfileCards({
  profiles,
  variant,
  className,
}: AssistantA2UIResultProps) {
  const surfaceId = React.useId().replace(/[^A-Za-z0-9_-]/g, "");
  const messages = buildProfileSurfaceMessages(surfaceId, profiles, variant);

  if (profiles.length === 0) return null;

  return (
    <AssistantA2UISurface
      surfaceId={surfaceId}
      messages={messages}
      variant={variant}
      fallback={
        <ProfileFallback
          profiles={profiles}
          variant={variant}
          className={className}
        />
      }
      className={className}
    />
  );
}

export function AssistantA2UIKnowledgeCard({
  knowledge,
  variant,
  className,
}: AssistantA2UIKnowledgeProps) {
  const surfaceId = React.useId().replace(/[^A-Za-z0-9_-]/g, "");
  const messages = buildKnowledgeSurfaceMessages(surfaceId, knowledge, variant);
  const theme = assistantTheme[variant];

  const fallback = (
    <div
      className={cn(
        "w-full max-w-[92%] space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-xs",
        className,
      )}
    >
      <p className={cn("text-sm font-semibold", theme.title)}>
        {knowledge.question}
      </p>
      <p className={cn("leading-5", theme.muted)}>{knowledge.answer}</p>
      {knowledge.sources.map((source) => {
        const target = resolveAssistantLinkHref(source.href);
        if (!target) return null;

        return (
          <a
            key={source.href}
            href={target.href}
            className="block underline underline-offset-2"
          >
            {source.label}
          </a>
        );
      })}
    </div>
  );

  return (
    <AssistantA2UISurface
      surfaceId={surfaceId}
      messages={messages}
      variant={variant}
      fallback={fallback}
      className={className}
    />
  );
}
