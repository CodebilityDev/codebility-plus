import "server-only";

import { randomUUID } from "node:crypto";

import type { UIMessage } from "ai";
import type { Identity } from "@/lib/global/authorize";
import type {
  AssistantConversation,
  AssistantHistory,
} from "@/lib/global/assistant/contracts";
import type { Json } from "@/types/global/supabase";

import { AuthorizationError } from "@/lib/global/authorize";
import { GUARD_REFUSAL } from "@/lib/global/assistant/guardrails/contracts";
import {
  inspectAssistantOutput,
  redactAssistantOutput,
} from "@/lib/global/assistant/guardrails/output";
import { createClientServerComponent } from "@/lib/global/supabase-server";

const HISTORY_DAYS = 90;
const HISTORY_LIMIT = 200;

export async function getOrCreateConversation(
  identity: Identity,
): Promise<AssistantConversation> {
  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("assistant_conversations")
    .upsert({ codev_id: identity.userId }, { onConflict: "codev_id" })
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load assistant conversation: ${error.message}`, {
      cause: error,
    });
  }

  if (!data) {
    throw new Error("Failed to load assistant conversation: no row returned");
  }

  return { conversationId: data.id, sessionId: data.id };
}

export async function getConversationHistory(
  identity: Identity,
  conversationId?: string,
): Promise<AssistantHistory> {
  const targetId =
    conversationId ?? (await getOrCreateConversation(identity)).conversationId;
  const supabase = await createClientServerComponent();
  const { data: conversation, error: conversationError } = await supabase
    .from("assistant_conversations")
    .select("id")
    .eq("id", targetId)
    .eq("codev_id", identity.userId)
    .maybeSingle();

  if (conversationError) {
    throw new Error(
      `Failed to load assistant conversation: ${conversationError.message}`,
      { cause: conversationError },
    );
  }

  if (!conversation) {
    throw new AuthorizationError(
      "forbidden",
      "Forbidden: conversation not owned by this member",
    );
  }

  const since = new Date(Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000)
    .toISOString();
  await supabase
    .from("assistant_messages")
    .delete()
    .eq("conversation_id", conversation.id)
    .lt("created_at", since);

  const { data, error } = await supabase
    .from("assistant_messages")
    .select("id, role, parts")
    .eq("conversation_id", conversation.id)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);

  if (error) {
    throw new Error(`Failed to load assistant messages: ${error.message}`, {
      cause: error,
    });
  }

  const messages: UIMessage[] = data.reverse().map((row) => {
    const role = row.role === "assistant" ? "assistant" : "user";
    const parts = row.parts as unknown as UIMessage["parts"];

    return {
      id: row.id || randomUUID(),
      role,
      parts: role === "assistant" ? sanitizeHistoryParts(parts) : parts,
    };
  });

  return { conversationId: conversation.id, messages };
}

function sanitizeHistoryParts(
  parts: UIMessage["parts"],
): UIMessage["parts"] {
  return parts.map((part) => {
    if (part.type !== "text" || typeof part.text !== "string") return part;

    const inspection = inspectAssistantOutput(part.text);

    if (inspection.blocking) {
      return { ...part, text: GUARD_REFUSAL };
    }

    const redacted = redactAssistantOutput(part.text);

    return redacted.text === part.text ? part : { ...part, text: redacted.text };
  });
}

export async function saveUiMessage(
  identity: Identity,
  conversationId: string,
  message: UIMessage,
): Promise<void> {
  const supabase = await createClientServerComponent();
  const { data: conversation, error: conversationError } = await supabase
    .from("assistant_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("codev_id", identity.userId)
    .maybeSingle();

  if (conversationError) {
    throw new Error(
      `Failed to load assistant conversation: ${conversationError.message}`,
      { cause: conversationError },
    );
  }

  if (!conversation) {
    throw new AuthorizationError(
      "forbidden",
      "Forbidden: conversation not owned by this member",
    );
  }

  const messageId = message.id.trim() || randomUUID();

  const { error } = await supabase.from("assistant_messages").upsert(
    {
      id: messageId,
      conversation_id: conversation.id,
      role: message.role,
      parts: message.parts as unknown as Json,
    },
    { onConflict: "id" },
  );

  if (error) {
    throw new Error(`Failed to save assistant message: ${error.message}`, {
      cause: error,
    });
  }
}

export async function clearConversation(
  identity: Identity,
  conversationId: string,
): Promise<void> {
  const supabase = await createClientServerComponent();
  const { data: conversation, error: conversationError } = await supabase
    .from("assistant_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("codev_id", identity.userId)
    .maybeSingle();

  if (conversationError) {
    throw new Error(
      `Failed to load assistant conversation: ${conversationError.message}`,
      { cause: conversationError },
    );
  }

  if (!conversation) {
    throw new AuthorizationError(
      "forbidden",
      "Forbidden: conversation not owned by this member",
    );
  }

  const { error: deleteError } = await supabase
    .from("assistant_messages")
    .delete()
    .eq("conversation_id", conversation.id);

  if (deleteError) {
    throw new Error(
      `Failed to clear assistant messages: ${deleteError.message}`,
      { cause: deleteError },
    );
  }

  const { error: updateError } = await supabase
    .from("assistant_conversations")
    .update({
      summary: null,
      summary_through: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversation.id)
    .eq("codev_id", identity.userId);

  if (updateError) {
    throw new Error(
      `Failed to reset assistant conversation: ${updateError.message}`,
      { cause: updateError },
    );
  }
}

export async function updateConversationSummary(
  identity: Identity,
  conversationId: string,
  summary: string,
  through: string,
): Promise<void> {
  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("assistant_conversations")
    .update({
      summary,
      summary_through: through,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("codev_id", identity.userId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to update assistant conversation: ${error.message}`,
      { cause: error },
    );
  }

  if (!data) {
    throw new AuthorizationError(
      "forbidden",
      "Forbidden: conversation not owned by this member",
    );
  }
}
