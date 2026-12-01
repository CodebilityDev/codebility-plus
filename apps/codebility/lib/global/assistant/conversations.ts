import "server-only";

import type { Identity } from "@/lib/global/authorize";
import type { AssistantConversation } from "@/lib/global/assistant/contracts";

import { AuthorizationError } from "@/lib/global/authorize";
import { createClientServerComponent } from "@/lib/global/supabase-server";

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
