import { useCallback, useEffect, useRef, useState } from "react";

import { getProjectMembersPage } from "@/actions/home/kanban/assignees";
import type { AssigneeOption } from "@/types/home/kanban/kanban";

const DEBOUNCE_MS = 300;
const FALLBACK_ERROR = "Could not load members.";

interface PagesState {
  key: string;
  members: AssigneeOption[];
  nextOffset: number | null;
  error: string | null;
  loading: boolean;
  loadingMore: boolean;
}

export interface ProjectMembersInfinite {
  members: AssigneeOption[];
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => Promise<void>;
  error: string | null;
  retry: () => void;
}

function toKey(projectId: string, term: string) {
  return `${projectId}\u0000${term}`;
}

function toErrorMessage(caught: unknown) {
  return caught instanceof Error && caught.message
    ? caught.message
    : FALLBACK_ERROR;
}

export function useProjectMembersInfinite(
  query: string,
  projectId: string,
  enabled = true,
): ProjectMembersInfinite {
  const term = query.trim();
  const [settledTerm, setSettledTerm] = useState(term);
  const [state, setState] = useState<PagesState | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const activeKey = toKey(projectId, settledTerm);
  const stateRef = useRef<PagesState | null>(null);
  const activeKeyRef = useRef(activeKey);
  const requestTokenRef = useRef(0);
  const loadingMoreRef = useRef(false);

  stateRef.current = state;
  activeKeyRef.current = activeKey;

  useEffect(() => {
    if (term === settledTerm) return;

    if (!term) {
      setSettledTerm("");
      return;
    }

    const timer = setTimeout(() => setSettledTerm(term), DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [term, settledTerm]);

  useEffect(() => {
    if (!enabled) return;

    const key = toKey(projectId, settledTerm);
    const token = requestTokenRef.current + 1;
    requestTokenRef.current = token;
    loadingMoreRef.current = false;

    setState({
      key,
      members: [],
      nextOffset: null,
      error: null,
      loading: true,
      loadingMore: false,
    });

    getProjectMembersPage({ projectId, query: settledTerm, offset: 0 })
      .then((page) => {
        if (token !== requestTokenRef.current) return;
        setState({
          key,
          members: page.members,
          nextOffset: page.nextOffset,
          error: null,
          loading: false,
          loadingMore: false,
        });
      })
      .catch((caught) => {
        if (token !== requestTokenRef.current) return;
        setState({
          key,
          members: [],
          nextOffset: null,
          error: toErrorMessage(caught),
          loading: false,
          loadingMore: false,
        });
      });
  }, [enabled, projectId, retryToken, settledTerm]);

  const loadMore = useCallback(
    async (force: boolean) => {
      const current = stateRef.current;

      if (!enabled || current?.key !== activeKeyRef.current) return;
      if (current.loading) return;
      if (current.nextOffset === null) return;
      if (current.error !== null && !force) return;
      if (loadingMoreRef.current) return;

      const key = current.key;
      const offset = current.nextOffset;
      const token = requestTokenRef.current;

      loadingMoreRef.current = true;
      setState((previous) =>
        previous?.key === key
          ? { ...previous, error: null, loadingMore: true }
          : previous,
      );

      try {
        const page = await getProjectMembersPage({
          projectId,
          query: settledTerm,
          offset,
        });

        if (token !== requestTokenRef.current) return;

        setState((previous) => {
          if (previous?.key !== key) return previous;

          const seen = new Set(previous.members.map((member) => member.id));
          const added = page.members.filter((member) => !seen.has(member.id));

          return {
            ...previous,
            members: [...previous.members, ...added],
            nextOffset: page.nextOffset,
            loadingMore: false,
            error: null,
          };
        });
      } catch (caught) {
        if (token !== requestTokenRef.current) return;

        setState((previous) =>
          previous?.key === key
            ? { ...previous, loadingMore: false, error: toErrorMessage(caught) }
            : previous,
        );
      } finally {
        if (token === requestTokenRef.current) loadingMoreRef.current = false;
      }
    },
    [enabled, projectId, settledTerm],
  );

  const fetchNextPage = useCallback(() => loadMore(false), [loadMore]);

  const retry = useCallback(() => {
    const current = stateRef.current;
    const failedPage =
      current?.key === activeKeyRef.current &&
      current.error !== null &&
      current.members.length > 0 &&
      current.nextOffset !== null;

    if (failedPage) {
      void loadMore(true);
      return;
    }

    setRetryToken((token) => token + 1);
  }, [loadMore]);

  const pending = term !== settledTerm;
  const current = state?.key === activeKey ? state : null;
  const visible = enabled && !pending;

  return {
    members: visible ? (current?.members ?? []) : [],
    isLoading: enabled && (pending || !current || current.loading),
    isFetchingNextPage: visible && (current?.loadingMore ?? false),
    hasNextPage:
      visible &&
      current !== null &&
      current.nextOffset !== null &&
      current.error === null,
    fetchNextPage,
    error: visible ? (current?.error ?? null) : null,
    retry,
  };
}
