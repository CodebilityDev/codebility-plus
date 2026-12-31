import { useCallback, useEffect, useRef, useState } from "react";

import { KANBAN_LIST_PAGE_SIZE } from "@/constants/home/kanban/kanban";
import type { KanbanListPage } from "@/types/home/kanban/kanban";

const DEFAULT_DEBOUNCE_MS = 300;
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const FALLBACK_ERROR = "Could not load results.";

interface CacheEntry<T> {
  items: T[];
  nextOffset: number | null;
  at: number;
}

interface SettledQuery<T> {
  refreshKey: string;
  queryKey: string;
  fetchPage: (offset: number) => Promise<KanbanListPage<T>>;
}

interface ListState<T> {
  cacheKey: string;
  items: T[];
  nextOffset: number | null;
  offset: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
}

interface UseKanbanInfiniteListOptions<T> {
  scope: string;
  refreshKey: string;
  queryKey: string;
  fetchPage: (offset: number) => Promise<KanbanListPage<T>>;
  mode?: "infinite" | "paged";
  enabled?: boolean;
  debounceMs?: number;
  cacheTtlMs?: number;
}

export interface KanbanInfiniteListResult<T> {
  items: T[];
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  pageIndex: number;
  error: string | null;
  fetchNextPage: () => Promise<void>;
  goToNextPage: () => void;
  goToPreviousPage: () => void;
  retry: () => void;
  sentinelRef: (node: HTMLDivElement | null) => void;
}

function toCacheKey(
  scope: string,
  query: { refreshKey: string; queryKey: string },
  offset: number,
  mode: "infinite" | "paged",
) {
  return `${scope}\u0000${mode}\u0000${query.refreshKey}\u0000${query.queryKey}\u0000${offset}`;
}

function readFreshCache<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  ttlMs: number,
): CacheEntry<T> | null {
  const entry = cache.get(key);

  if (!entry) return null;

  if (Date.now() - entry.at >= ttlMs) {
    cache.delete(key);
    return null;
  }

  return entry;
}

function writeCache<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  items: T[],
  nextOffset: number | null,
) {
  cache.set(key, { items, nextOffset, at: Date.now() });
}

function toErrorMessage(caught: unknown) {
  return caught instanceof Error && caught.message
    ? caught.message
    : FALLBACK_ERROR;
}

export function useKanbanInfiniteList<T extends { id: string }>({
  scope,
  refreshKey,
  queryKey,
  fetchPage,
  mode = "infinite",
  enabled = true,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
}: UseKanbanInfiniteListOptions<T>): KanbanInfiniteListResult<T> {
  const initialSettledRef = useRef<SettledQuery<T> | null>(null);

  initialSettledRef.current ??= { refreshKey, queryKey, fetchPage };

  const [settled, setSettled] = useState<SettledQuery<T>>(
    initialSettledRef.current,
  );
  const [state, setState] = useState<ListState<T> | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [inView, setInView] = useState(false);
  const [pageOffset, setPageOffset] = useState(0);
  const fetchPageRef = useRef(fetchPage);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const stateRef = useRef(state);
  const settledRef = useRef(settled);
  const requestTokenRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const cacheRef = useRef(new Map<string, CacheEntry<T>>());

  fetchPageRef.current = fetchPage;
  stateRef.current = state;
  settledRef.current = settled;

  useEffect(() => {
    if (settled.refreshKey !== refreshKey) {
      setSettled({ refreshKey, queryKey, fetchPage: fetchPageRef.current });
      setPageOffset(0);
      return;
    }

    if (settled.queryKey === queryKey) return;

    const timer = setTimeout(() => {
      setSettled({ refreshKey, queryKey, fetchPage: fetchPageRef.current });
      setPageOffset(0);
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [debounceMs, queryKey, refreshKey, settled.queryKey, settled.refreshKey]);

  useEffect(() => {
    setPageOffset((offset) => (offset === 0 ? offset : 0));
  }, [mode]);

  const requestOffset = mode === "paged" ? pageOffset : 0;
  const currentCacheKey = toCacheKey(scope, settled, requestOffset, mode);

  useEffect(() => {
    const token = ++requestTokenRef.current;

    if (!enabled) return;

    const key = currentCacheKey;
    const cached = readFreshCache<T>(cacheRef.current, key, cacheTtlMs);

    loadingMoreRef.current = false;

    if (cached) {
      setState({
        cacheKey: key,
        items: cached.items,
        nextOffset: cached.nextOffset,
        offset: requestOffset,
        loading: false,
        loadingMore: false,
        error: null,
      });
      return;
    }

    setState({
      cacheKey: key,
      items: [],
      nextOffset: null,
      offset: requestOffset,
      loading: true,
      loadingMore: false,
      error: null,
    });

    settled.fetchPage(requestOffset)
      .then((page) => {
        if (token !== requestTokenRef.current) return;

        writeCache(cacheRef.current, key, page.items, page.nextOffset);
        setState({
          cacheKey: key,
          items: page.items,
          nextOffset: page.nextOffset,
          offset: requestOffset,
          loading: false,
          loadingMore: false,
          error: null,
        });
      })
      .catch((caught) => {
        if (token !== requestTokenRef.current) return;

        setState({
          cacheKey: key,
          items: [],
          nextOffset: null,
          offset: requestOffset,
          loading: false,
          loadingMore: false,
          error: toErrorMessage(caught),
        });
      });
  }, [
    cacheTtlMs,
    currentCacheKey,
    enabled,
    requestOffset,
    retryToken,
    settled,
  ]);

  const loadMore = useCallback(
    async (force: boolean) => {
      if (!enabled || mode !== "infinite") return;

      const current = stateRef.current;
      const query = settledRef.current;
      const key = toCacheKey(scope, query, 0, "infinite");

      if (current?.cacheKey !== key) return;
      if (current.loading || current.loadingMore) return;
      if (current.nextOffset === null) return;
      if (current.error !== null && !force) return;
      if (loadingMoreRef.current) return;

      const token = requestTokenRef.current;
      const offset = current.nextOffset;

      loadingMoreRef.current = true;
      setState((previous) =>
        previous?.cacheKey === key
          ? { ...previous, loadingMore: true, error: null }
          : previous,
      );

      try {
        const page = await query.fetchPage(offset);

        if (token !== requestTokenRef.current) return;
        if (toCacheKey(scope, settledRef.current, 0, "infinite") !== key) return;

        setState((previous) => {
          if (previous?.cacheKey !== key) return previous;

          const seen = new Set(previous.items.map((item) => item.id));
          const additions = page.items.filter((item) => !seen.has(item.id));
          const items = [...previous.items, ...additions];

          writeCache(cacheRef.current, key, items, page.nextOffset);

          return {
            ...previous,
            items,
            nextOffset: page.nextOffset,
            loadingMore: false,
            error: null,
          };
        });
      } catch (caught) {
        if (token !== requestTokenRef.current) return;
        if (toCacheKey(scope, settledRef.current, 0, "infinite") !== key) return;

        setState((previous) =>
          previous?.cacheKey === key
            ? {
                ...previous,
                loadingMore: false,
                error: toErrorMessage(caught),
              }
            : previous,
        );
      } finally {
        if (token === requestTokenRef.current) loadingMoreRef.current = false;
      }
    },
    [enabled, mode, scope],
  );

  useEffect(() => {
    if (mode !== "infinite") return;
    if (!inView || !enabled || !state) return;
    if (state.cacheKey !== currentCacheKey) return;
    if (state.loading || state.loadingMore || state.error !== null) return;
    if (state.nextOffset === null) return;

    void loadMore(false);
  }, [currentCacheKey, enabled, inView, loadMore, mode, state]);

  const fetchNextPage = useCallback(() => loadMore(false), [loadMore]);

  const goToNextPage = useCallback(() => {
    if (mode !== "paged" || !enabled) return;

    const current = stateRef.current;

    if (!current || current.loading || current.error !== null) return;
    if (current.nextOffset === null) return;

    setPageOffset(current.nextOffset);
  }, [enabled, mode]);

  const goToPreviousPage = useCallback(() => {
    if (mode !== "paged" || !enabled || pageOffset <= 0) return;
    if (stateRef.current?.loading) return;

    setPageOffset(Math.max(0, pageOffset - KANBAN_LIST_PAGE_SIZE));
  }, [enabled, mode, pageOffset]);

  const retry = useCallback(() => {
    const current = stateRef.current;
    const query = settledRef.current;
    const key = toCacheKey(scope, query, requestOffset, mode);

    if (
      current?.cacheKey === key &&
      current.error !== null &&
      current.items.length > 0 &&
      current.nextOffset !== null
    ) {
      void loadMore(true);
      return;
    }

    setRetryToken((value) => value + 1);
  }, [loadMore, mode, requestOffset, scope]);

  const sentinelRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    setInView(false);

    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry?.isIntersecting ?? false),
      { rootMargin: "120px 0px" },
    );

    observer.observe(node);
    observerRef.current = observer;
  }, []);

  const current =
    enabled && state?.cacheKey === currentCacheKey ? state : null;

  return {
    items: current?.items ?? [],
    isLoading: enabled && (current === null || current.loading),
    isFetchingNextPage: mode === "infinite" && (current?.loadingMore ?? false),
    hasNextPage: Boolean(
      current && current.nextOffset !== null && current.error === null,
    ),
    hasPreviousPage: mode === "paged" && pageOffset > 0,
    pageIndex:
      mode === "paged" ? Math.floor(pageOffset / KANBAN_LIST_PAGE_SIZE) : 0,
    error: current?.error ?? null,
    fetchNextPage,
    goToNextPage,
    goToPreviousPage,
    retry,
    sentinelRef,
  };
}
