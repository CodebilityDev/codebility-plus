export type OptimisticVersion = string | number | null;

export interface OptimisticActionInput<TPayload> {
  mutationId: string;
  baseVersion: OptimisticVersion;
  payload: TPayload;
}

export interface OptimisticEnqueueOptions {
  mutationId?: string;
}

export type OptimisticActionResult<TData, TConflict = TData> =
  | { ok: true; data?: TData }
  | { ok: false; conflictData?: TConflict; error?: string };

export type OptimisticAction<TPayload, TData, TConflict = TData> = (
  input: OptimisticActionInput<TPayload>,
) => Promise<OptimisticActionResult<TData, TConflict>>;

export interface MutationQueueContext {
  mutationId: string;
  scopeKey: string;
  entityKey: string;
}

export interface MutationQueueEnqueueOptions {
  scopeKey: string;
  entityKey: string;
  mutationId?: string;
}

export interface MutationQueueSnapshot {
  pendingCount: number;
  pendingEntityKeys: string[];
  activeScopeKeys: string[];
  isIdle: boolean;
}

export interface MutationQueueOptions<TPayload, TResult> {
  execute: (
    input: MutationQueueContext & { payload: TPayload },
  ) => Promise<TResult>;
  debounceMs?: number;
  createMutationId?: () => string;
  onQueueChange?: (snapshot: MutationQueueSnapshot) => void;
  onIdle?: () => void;
  onError?: (
    error: unknown,
    context: MutationQueueContext & { payload: TPayload },
  ) => void;
}

export interface MutationQueue<TPayload, TResult> {
  enqueue(
    payload: TPayload,
    options: MutationQueueEnqueueOptions,
  ): Promise<TResult>;
  flush(scopeKey?: string): Promise<void>;
  getPendingCount(scopeKey?: string): number;
  getSnapshot(): MutationQueueSnapshot;
  isIdle(scopeKey?: string): boolean;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

export interface PendingMutation<TPayload, TState> {
  mutationId: string;
  entityKey: string;
  scopeKey: string;
  payload: TPayload;
  rollbackSnapshot: TState;
  startedAt: number;
}

export type PendingMutations<TPayload, TState> = Readonly<
  Record<string, PendingMutation<TPayload, TState>>
>;

export type ReconcileRemoteEvent<TState, TPayload, TRemoteEvent> = (
  current: TState,
  event: TRemoteEvent,
  pendingMutations: PendingMutations<TPayload, TState>,
) => TState | null;

export interface UseOptimisticSyncConfig<
  TState,
  TPayload,
  TData,
  TConflict = TData,
  TRemoteEvent = unknown,
> {
  state: TState;
  optimisticUpdate: (
    state: TState,
    payload: TPayload,
    mutationId: string,
  ) => TState;
  execute: (
    input: OptimisticActionInput<TPayload>,
  ) => Promise<OptimisticActionResult<TData, TConflict>>;
  mergeSuccess?: (state: TState, data: TData) => TState;
  mergeConflict?: (state: TState, conflictData: TConflict) => TState;
  getEntityKey: (payload: TPayload) => string;
  getScopeKey?: (state: TState, payload: TPayload) => string;
  getBaseVersion?: (
    state: TState,
    payload: TPayload,
  ) => OptimisticVersion;
  debounceMs?: number;
  createMutationId?: () => string;
  reconcileRemoteEvent?: ReconcileRemoteEvent<TState, TPayload, TRemoteEvent>;
  revalidate?: () => Promise<TState | null>;
  onError?: (error: string, mutation: PendingMutation<TPayload, TState>) => void;
  onQueueChange?: (snapshot: MutationQueueSnapshot) => void;
  onIdle?: () => void;
}

export interface UseOptimisticSyncResult<
  TState,
  TPayload,
  TData,
  TConflict = TData,
  TRemoteEvent = unknown,
> {
  state: TState;
  authoritativeState: TState;
  enqueue: (
    payload: TPayload,
    options?: OptimisticEnqueueOptions,
  ) => Promise<OptimisticActionResult<TData, TConflict>>;
  flush: () => Promise<void>;
  applyRemoteEvent: (event: TRemoteEvent) => void;
  setAuthoritativeState: (
    state: TState | ((previous: TState) => TState),
  ) => void;
  pendingMutations: PendingMutations<TPayload, TState>;
  pendingMutationIds: string[];
  pendingCount: number;
  pendingEntityKeys: string[];
  isIdle: boolean;
  queueSnapshot: MutationQueueSnapshot;
}
