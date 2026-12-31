"use client";

import { useEffect, useRef, useState } from "react";

import { Loader2, Search, Users } from "lucide-react";

import { useProjectMembersInfinite } from "@/hooks/home/kanban/use-project-members-infinite";
import type { AssigneeOption } from "@/types/home/kanban/kanban";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@codevs/ui/sheet";

function getInitials(member: AssigneeOption) {
  const first = member.firstName.trim().charAt(0);
  const last = member.lastName.trim().charAt(0);
  return `${first}${last}`.toUpperCase() || "?";
}

function MemberAvatar({ member }: { member: AssigneeOption }) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const name = `${member.firstName} ${member.lastName}`.trim() || "Member";

  if (member.imageUrl && failedImage !== member.imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={member.imageUrl}
        alt={name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedImage(member.imageUrl)}
        className="h-9 w-9 shrink-0 rounded-full object-cover"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[color:var(--cb-glass-b)] text-[12px] font-semibold text-[color:var(--cb-white)]"
    >
      {getInitials(member)}
    </span>
  );
}

function MembersError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-danger-border)] bg-[color:var(--cb-panel-danger-bg)] px-3 py-2 text-[13px] leading-5 text-[color:var(--cb-panel-danger-text)]"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-md px-2 py-1 text-[12px] font-medium leading-4 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
      >
        Try again
      </button>
    </div>
  );
}

export default function KanbanMobileMembersSheet({
  open,
  onOpenChange,
  projectId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
}) {
  const [query, setQuery] = useState("");
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const {
    members,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    retry,
  } = useProjectMembersInfinite(query, projectId, open);

  useEffect(() => {
    const sentinel = loadMoreRef.current;

    if (!open || !sentinel || !hasNextPage || isFetchingNextPage) return;
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchNextPage();
        }
      },
      { rootMargin: "80px 0px" },
    );

    observer.observe(sentinel);

    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, open]);

  function handleOpenChange(next: boolean) {
    if (!next) setQuery("");
    onOpenChange(next);
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[82dvh] gap-0 overflow-y-auto rounded-t-[24px] border-t border-[color:var(--cb-border)] !bg-[color:var(--cb-panel-bg)] p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-[color:var(--cb-white)]"
      >
        <SheetHeader className="mb-4 pr-10 text-left">
          <SheetTitle className="flex items-center gap-2 text-[18px] font-semibold text-[color:var(--cb-white)]">
            <Users aria-hidden="true" className="h-5 w-5" />
            Members
          </SheetTitle>
          <SheetDescription className="text-[13px] text-[color:var(--cb-w60)]">
            Search the people on this project.
          </SheetDescription>
        </SheetHeader>

        <label className="relative mb-4 block">
          <span className="sr-only">Search project members</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--cb-w40)]"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search project members"
            aria-label="Search project members"
            className="h-11 w-full rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] pl-9 pr-3 text-[14px] text-[color:var(--cb-white)] placeholder:text-[color:var(--cb-w40)] focus-visible:border-[color:var(--cb-focus-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-glow)]"
          />
        </label>

        {isLoading ? (
          <p role="status" className="flex items-center justify-center gap-2 py-8 text-[13px] text-[color:var(--cb-w60)]">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            Loading members...
          </p>
        ) : members.length === 0 ? (
          error ? (
            <MembersError message={error} onRetry={retry} />
          ) : (
            <p className="py-8 text-center text-[13px] text-[color:var(--cb-w60)]">
              No members found.
            </p>
          )
        ) : (
          <>
            <ul className="flex list-none flex-col gap-1">
              {members.map((member) => {
                const name =
                  `${member.firstName} ${member.lastName}`.trim() || "Member";
                const detail = member.username
                  ? `@${member.username}`
                  : member.displayPosition;

                return (
                  <li
                    key={member.id}
                    className="flex items-center gap-3 rounded-[var(--cb-panel-radius)] px-1 py-2"
                  >
                    <MemberAvatar member={member} />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium text-[color:var(--cb-white)]">
                        {name}
                      </span>
                      {detail ? (
                        <span className="block truncate text-[12px] text-[color:var(--cb-w40)]">
                          {detail}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            {error ? (
              <div className="mt-3">
                <MembersError message={error} onRetry={retry} />
              </div>
            ) : hasNextPage ? (
              <div ref={loadMoreRef} className="flex justify-center pt-2">
                {isFetchingNextPage ? (
                  <p role="status" className="flex items-center gap-2 py-1 text-[12px] leading-4 text-[color:var(--cb-w40)]">
                    <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                    Loading more members...
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => void fetchNextPage()}
                    className="rounded-md px-3 py-2 text-[13px] leading-5 text-[color:var(--cb-w40)] transition-colors hover:text-[color:var(--cb-w75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                  >
                    Load more
                  </button>
                )}
              </div>
            ) : null}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
