"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@codevs/ui/avatar";
import { cn } from "@codevs/ui";
import {
  CalendarDays,
  ChevronRight,
  Loader2,
  Paperclip,
  UserRound,
} from "lucide-react";

import TaskDescription from "@/components/home/kanban/TaskDescription";
import type { TaskVariant } from "@/types/home/kanban/kanban";

export interface TaskDetailCardMember {
  id: string;
  name: string;
  role: string | null;
  imageUrl: string | null;
}

export interface TaskDetailCardChecklistItem {
  id?: string;
  label: string;
  done: boolean;
  commitHash?: string | null;
}

export interface TaskDetailCardAttachment {
  id: string;
  fileName: string;
  url: string;
}

export interface TaskDetailCardProps {
  title: string;
  description: string | null;
  labels?: string[];
  skillCategoryName?: string | null;
  deadline?: string | null;
  taskVariant?: TaskVariant;
  members: TaskDetailCardMember[];
  checklist: TaskDetailCardChecklistItem[];
  attachments?: TaskDetailCardAttachment[];
  onAttachFile?: () => void;
  attaching?: boolean;
  attachDisabled?: boolean;
  className?: string;
}

const TAG_STYLES = [
  "border-violet-300/50 bg-violet-400/10 text-violet-50",
  "border-teal-300/40 bg-teal-400/15 text-teal-100",
  "border-fuchsia-300/40 bg-fuchsia-400/15 text-fuchsia-100",
  "border-white/20 bg-white/10 text-violet-100",
] as const;

const VARIANT_LABELS: Record<TaskVariant, string> = {
  regular: "Regular",
  developer: "Developer",
};

const MAX_TAGS = 4;
const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const DESCRIPTION_CLASS = [
  "text-[15px] leading-relaxed text-violet-100/80",
  "[&_strong]:text-white [&_b]:text-white",
  "[&_a]:text-cyan-300 [&_a]:decoration-cyan-300/50 hover:[&_a]:text-cyan-200",
  "[&_h1]:text-white [&_h2]:text-white [&_h3]:text-white [&_h4]:text-white [&_h5]:text-white [&_h6]:text-violet-200/70",
  "[&_blockquote]:border-cyan-300/50 [&_blockquote]:text-violet-200/80",
  "[&_code]:bg-white/10 [&_code]:text-cyan-200",
  "[&_pre]:rounded-xl [&_pre]:border-white/10 [&_pre]:bg-[#0b0618]/40 [&_pre]:text-violet-100",
  "[&_img]:rounded-xl [&_img]:border-white/10",
  "[&_hr]:border-white/10",
  "[&_th]:border-white/10 [&_th]:bg-white/5",
  "[&_td]:border-white/10",
].join(" ");

function buildTags(
  skillCategoryName: string | null | undefined,
  labels: string[],
): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];

  for (const candidate of [skillCategoryName, ...labels]) {
    const tag = candidate?.trim();

    if (!tag) continue;

    const key = tag.toLowerCase();

    if (seen.has(key)) continue;

    seen.add(key);
    tags.push(tag);

    if (tags.length === MAX_TAGS) break;
  }

  return tags;
}

function formatDeadline(value: string | null | undefined) {
  const trimmed = value?.trim();

  if (!trimmed) return null;

  const datePart = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(trimmed);

  if (datePart) {
    const year = Number(datePart[1]);
    const month = Number(datePart[2]);
    const day = Number(datePart[3]);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }

    return { iso: trimmed.slice(0, 10), label: DATE_FORMATTER.format(date) };
  }

  const parsed = new Date(trimmed);

  if (Number.isNaN(parsed.getTime())) return null;

  return { iso: trimmed, label: DATE_FORMATTER.format(parsed) };
}

function getInitials(name: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();

  return initials || "?";
}

export default function KanbanTaskDetailCard({
  title,
  description,
  labels = [],
  skillCategoryName = null,
  deadline = null,
  taskVariant,
  members,
  checklist,
  attachments = [],
  onAttachFile,
  attaching = false,
  attachDisabled = false,
  className,
}: TaskDetailCardProps) {
  const tags = buildTags(skillCategoryName, labels);
  const variantBadge =
    tags.length === 0 && taskVariant ? VARIANT_LABELS[taskVariant] : null;
  const deadlineInfo = formatDeadline(deadline);
  const hasHeader =
    tags.length > 0 || variantBadge !== null || deadlineInfo !== null;
  const total = checklist.length;
  const completed = checklist.reduce(
    (count, item) => count + (item.done ? 1 : 0),
    0,
  );
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  const attachIsDisabled = attachDisabled || attaching || !onAttachFile;
  const displayTitle = title.trim() || "Untitled task";
  const hasDescription = Boolean(description?.trim());

  return (
    <article
      className={cn(
        "relative isolate overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#1b1035] via-[#2b1652] to-[#4a1d8e] p-6 text-white shadow-[0_30px_70px_-30px_rgba(40,15,90,0.9)] sm:p-8",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-24 -z-10 h-64 w-64 rounded-full bg-fuchsia-500/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-20 -z-10 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl"
      />
      {hasHeader ? (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {tags.map((tag, index) => (
              <span
                key={tag}
                className={cn(
                  "inline-flex max-w-full items-center rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em]",
                  TAG_STYLES[index % TAG_STYLES.length],
                )}
              >
                <span className="truncate">{tag}</span>
              </span>
            ))}
            {variantBadge ? (
              <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-violet-200">
                {variantBadge}
              </span>
            ) : null}
          </div>
          {deadlineInfo ? (
            <time
              dateTime={deadlineInfo.iso}
              className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-gradient-to-r from-rose-600 to-pink-600 px-3 py-1 text-[11px] font-semibold tracking-wide text-white shadow-sm"
            >
              <CalendarDays
                aria-hidden="true"
                className="h-3.5 w-3.5"
              />
              {deadlineInfo.label}
            </time>
          ) : null}
        </div>
      ) : null}
      <h2
        className={cn(
          "break-words text-balance text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl",
          hasHeader && "mt-4",
        )}
      >
        {displayTitle}
      </h2>
      {hasDescription ? (
        <TaskDescription
          content={description}
          className={cn("mt-3", DESCRIPTION_CLASS)}
        />
      ) : null}
      <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-200/80">
            Work Progress
          </h3>
          <span className="text-sm font-bold tabular-nums text-cyan-300">
            {percent}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Work progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={
            total === 0
              ? "No subtasks"
              : `${completed} of ${total} subtasks complete`
          }
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-cyan-300 to-teal-300 transition-[width] duration-500 ease-out motion-reduce:transition-none"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
      <div className="mt-6 border-t border-white/10 pt-5">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-200/80">
          Team Members
        </h3>
        {members.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {members.map((member) => (
              <li
                key={member.id}
                className="flex items-center gap-3 rounded-2xl border border-violet-300/20 bg-violet-400/10 px-3 py-2.5"
              >
                <Avatar className="h-10 w-10 shrink-0 border border-white/15 bg-gradient-to-br from-violet-400/50 to-cyan-400/30">
                  {member.imageUrl ? (
                    <AvatarImage
                      src={member.imageUrl}
                      alt=""
                      className="object-cover"
                    />
                  ) : null}
                  <AvatarFallback className="bg-transparent text-xs font-bold uppercase tracking-wide text-white">
                    {getInitials(member.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">
                    {member.name}
                  </p>
                  {member.role ? (
                    <p className="truncate text-xs text-violet-200/75">
                      {member.role}
                    </p>
                  ) : null}
                </div>
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-violet-200/50"
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/5 px-3 py-3 text-sm text-violet-200/75">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5">
              <UserRound
                aria-hidden="true"
                className="h-4 w-4"
              />
            </span>
            <span>Unassigned</span>
          </div>
        )}
      </div>
      <div className="mt-5 space-y-3">
        <button
          type="button"
          onClick={onAttachFile}
          disabled={attachIsDisabled}
          aria-busy={attaching || undefined}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 via-cyan-300 to-teal-300 px-5 py-3 text-sm font-bold text-[#062a33] shadow-[0_14px_30px_-14px_rgba(34,211,238,0.9)] transition duration-200 hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#241548] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none motion-reduce:transition-none"
        >
          {attaching ? (
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <Paperclip
              aria-hidden="true"
              className="h-4 w-4"
            />
          )}
          {attaching ? "Attaching..." : "Attach file"}
        </button>
        {attachments.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Attachments">
            {attachments.map((attachment) => (
              <li key={attachment.id} className="max-w-full">
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${attachment.fileName} in a new tab`}
                  title={attachment.fileName}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-violet-100 transition-colors hover:border-cyan-300/30 hover:bg-cyan-300/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
                >
                  <Paperclip
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-cyan-300"
                  />
                  <span className="min-w-0 truncate">
                    {attachment.fileName}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
