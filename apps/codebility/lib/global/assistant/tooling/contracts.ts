import type { Identity } from "@/lib/global/authorize";

export type AssistantToolErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN_PROJECT"
  | "FORBIDDEN_ROLE"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "CONFLICT_VERSION"
  | "IDEMPOTENT_REPLAY"
  | "PROPOSAL_EXPIRED"
  | "PROPOSAL_DRIFT"
  | "RATE_LIMITED"
  | "RESPONSE_TRUNCATED"
  | "PAYLOAD_TOO_LARGE"
  | "NOT_IMPLEMENTED"
  | "INTERNAL";

export class AssistantToolError extends Error {
  readonly code: AssistantToolErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: AssistantToolErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AssistantToolError";
    this.code = code;
    this.details = details;
  }
}

export interface AssistantPage {
  nextCursor: string | null;
  hasMore: boolean;
  totalCount?: number;
}

export interface AssistantMeta {
  tookMs: number;
  cached: boolean;
  version: 1;
  truncated?: boolean;
}

export interface AssistantEnvelope<T> {
  data: T;
  page?: AssistantPage;
  meta: AssistantMeta;
}

export interface AssistantErrorEnvelope {
  data: null;
  error: {
    code: AssistantToolErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
  meta: AssistantMeta;
}

export type AssistantToolResult<T> = AssistantEnvelope<T> | AssistantErrorEnvelope;

export interface AssistantScope {
  identity: Identity;
  codevId: string;
  displayName: string;
  email: string;
  roleId: number | null;
  roleName: string | null;
  permissions: Record<string, boolean>;
  hasFullAccess: boolean;
  projectIds: string[] | null;
  projectRoles: Record<string, string>;
  teamIds: string[];
}

export interface AssistantToolContext {
  identity: Identity;
  scope: AssistantScope;
  conversationId: string;
  pathname?: string;
}

export interface ProposalDiffEntry {
  entity: string;
  field: string;
  from: unknown;
  to: unknown;
}

export interface ProposalView {
  proposalId: string;
  expiresAt: string;
  summary: string;
  diff: ProposalDiffEntry[];
  blastRadius: { taskCount: number; projectCount: number };
  warnings: string[];
  requiresApproval: true;
}

export interface ProposalRecord {
  id: string;
  codevId: string;
  conversationId: string | null;
  tool: string;
  summary: string;
  diff: ProposalDiffEntry[];
  blastRadius: { taskCount: number; projectCount: number };
  payload: Record<string, unknown>;
  status: string;
  expiresAt: string;
  idempotencyKey: string | null;
}

export interface CompactTask {
  taskId: string;
  title: string;
  projectId: string | null;
  sprintId: string | null;
  columnId: string | null;
  assigneeId: string | null;
  priority: string | null;
  dueDate: string | null;
  updatedAt: string | null;
  version: number;
}

export const PROPOSAL_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;
export const MAX_RESPONSE_BYTES = 64 * 1024;
export const HARD_RESPONSE_BYTES = 256 * 1024;
