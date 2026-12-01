import "server-only";

import { createClientServerComponent } from "@/lib/global/supabase-server";
import {
  AssistantToolError,
  PROPOSAL_TTL_MS,
} from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantToolContext,
  ProposalDiffEntry,
  ProposalRecord,
  ProposalView,
} from "@/lib/global/assistant/tooling/contracts";
import type { Database, Json } from "@/types/global/supabase";

export const PROPOSAL_STATUSES = [
  "pending",
  "executed",
  "cancelled",
  "expired",
] as const;

export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export interface ProposalBlastRadius {
  taskCount: number;
  projectCount: number;
}

export interface StoredProposal extends ProposalRecord {
  result: unknown;
  createdAt: string;
  executedAt: string | null;
}

export interface CreateProposalInput {
  tool: string;
  summary: string;
  diff: ProposalDiffEntry[];
  blastRadius: ProposalBlastRadius;
  payload: Record<string, unknown>;
  warnings?: string[];
  idempotencyKey?: string;
}

type ServerClient = Awaited<ReturnType<typeof createClientServerComponent>>;
type ProposalRow = Database["public"]["Tables"]["assistant_proposals"]["Row"];

const WARNINGS_KEY = "warnings";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readWarnings(payload: unknown): string[] {
  if (!isRecord(payload)) return [];

  const warnings = payload[WARNINGS_KEY];

  if (!Array.isArray(warnings)) return [];

  return warnings.filter(
    (warning): warning is string => typeof warning === "string",
  );
}

function readDiff(value: unknown): ProposalDiffEntry[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    if (typeof entry.entity !== "string" || typeof entry.field !== "string") {
      return [];
    }

    return [
      {
        entity: entry.entity,
        field: entry.field,
        from: entry.from ?? null,
        to: entry.to ?? null,
      },
    ];
  });
}

function readBlastRadius(value: unknown): ProposalBlastRadius {
  if (!isRecord(value)) return { taskCount: 0, projectCount: 0 };

  return {
    taskCount: typeof value.taskCount === "number" ? value.taskCount : 0,
    projectCount:
      typeof value.projectCount === "number" ? value.projectCount : 0,
  };
}

function toStoredProposal(row: ProposalRow): StoredProposal {
  return {
    id: row.id,
    codevId: row.codev_id,
    conversationId: row.conversation_id,
    tool: row.tool,
    summary: row.summary,
    diff: readDiff(row.diff),
    blastRadius: readBlastRadius(row.blast_radius),
    payload: isRecord(row.payload) ? row.payload : {},
    status: row.status,
    expiresAt: row.expires_at,
    idempotencyKey: row.idempotency_key,
    result: row.result,
    createdAt: row.created_at,
    executedAt: row.executed_at,
  };
}

async function findProposalByKey(
  supabase: ServerClient,
  codevId: string,
  key: string,
): Promise<StoredProposal | null> {
  const { data, error } = await supabase
    .from("assistant_proposals")
    .select()
    .eq("codev_id", codevId)
    .eq("idempotency_key", key)
    .maybeSingle();

  if (error) throw error;

  return data ? toStoredProposal(data) : null;
}

export async function replayIdempotentResponse(
  context: AssistantToolContext,
  key: string,
): Promise<unknown> {
  const supabase = await createClientServerComponent();

  const { data, error } = await supabase
    .from("assistant_idempotency")
    .select("response")
    .eq("codev_id", context.scope.codevId)
    .eq("key", key)
    .maybeSingle();

  if (error) throw error;

  return data?.response ?? null;
}

export async function recordIdempotentResponse(
  context: AssistantToolContext,
  key: string,
  tool: string,
  response: unknown,
): Promise<void> {
  const supabase = await createClientServerComponent();

  const { error } = await supabase.from("assistant_idempotency").upsert(
    {
      codev_id: context.scope.codevId,
      key,
      tool,
      response: response as Json,
    },
    { onConflict: "codev_id,key" },
  );

  if (error) throw error;
}

export async function createProposal(
  context: AssistantToolContext,
  input: CreateProposalInput,
): Promise<StoredProposal> {
  const supabase = await createClientServerComponent();

  if (input.idempotencyKey) {
    const replayed = await replayIdempotentResponse(
      context,
      "proposal:" + input.idempotencyKey,
    );
    const replayedId =
      isRecord(replayed) && typeof replayed.proposalId === "string"
        ? replayed.proposalId
        : null;

    if (replayedId) {
      const { data, error } = await supabase
        .from("assistant_proposals")
        .select()
        .eq("id", replayedId)
        .eq("codev_id", context.scope.codevId)
        .maybeSingle();

      if (error) throw error;
      if (data) return toStoredProposal(data);
    }

    const existing = await findProposalByKey(
      supabase,
      context.scope.codevId,
      input.idempotencyKey,
    );

    if (existing) return existing;
  }

  const { data, error } = await supabase
    .from("assistant_proposals")
    .insert({
      codev_id: context.scope.codevId,
      conversation_id: context.conversationId || null,
      tool: input.tool,
      summary: input.summary,
      diff: input.diff as unknown as Json,
      blast_radius: input.blastRadius as unknown as Json,
      payload: {
        ...input.payload,
        [WARNINGS_KEY]: input.warnings ?? [],
      } as unknown as Json,
      idempotency_key: input.idempotencyKey ?? null,
      expires_at: new Date(Date.now() + PROPOSAL_TTL_MS).toISOString(),
    })
    .select()
    .single();

  if (error) {
    if (input.idempotencyKey && error.code === "23505") {
      const existing = await findProposalByKey(
        supabase,
        context.scope.codevId,
        input.idempotencyKey,
      );

      if (existing) return existing;
    }

    throw error;
  }

  const proposal = toStoredProposal(data);

  if (input.idempotencyKey) {
    await recordIdempotentResponse(
      context,
      "proposal:" + input.idempotencyKey,
      "createProposal",
      proposalView(proposal),
    );
  }

  return proposal;
}

export async function getProposal(
  context: AssistantToolContext,
  proposalId: string,
): Promise<StoredProposal> {
  const supabase = await createClientServerComponent();

  const { data, error } = await supabase
    .from("assistant_proposals")
    .select()
    .eq("id", proposalId)
    .eq("codev_id", context.scope.codevId)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new AssistantToolError(
      "NOT_FOUND",
      "That proposal was not found or belongs to another account.",
    );
  }

  return toStoredProposal(data);
}

export function isProposalExpired(proposal: { expiresAt: string }): boolean {
  const expiresAt = Date.parse(proposal.expiresAt);

  return Number.isNaN(expiresAt) || expiresAt <= Date.now();
}

export function proposalView(record: ProposalRecord): ProposalView {
  return {
    proposalId: record.id,
    expiresAt: record.expiresAt,
    summary: record.summary,
    diff: record.diff,
    blastRadius: record.blastRadius,
    warnings: readWarnings(record.payload),
    requiresApproval: true,
  };
}

export async function markProposal(
  context: AssistantToolContext,
  proposalId: string,
  status: ProposalStatus,
  result?: unknown,
): Promise<StoredProposal> {
  const supabase = await createClientServerComponent();

  const update: Database["public"]["Tables"]["assistant_proposals"]["Update"] =
    { status };

  if (status === "executed") {
    update.executed_at = new Date().toISOString();
    update.result = (result ?? null) as Json;
  }

  const { data, error } = await supabase
    .from("assistant_proposals")
    .update(update)
    .eq("id", proposalId)
    .eq("codev_id", context.scope.codevId)
    .select()
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new AssistantToolError("NOT_FOUND", "That proposal was not found.");
  }

  return toStoredProposal(data);
}

export function storeProposalResult(
  context: AssistantToolContext,
  proposalId: string,
  result: unknown,
): Promise<StoredProposal> {
  return markProposal(context, proposalId, "executed", result);
}
