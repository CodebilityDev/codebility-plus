"use client";

import { Loader2, Paperclip, Trash2 } from "lucide-react";

import type { KanbanAttachmentItem } from "@/types/home/kanban/kanban";

interface TaskAttachmentsSectionProps {
  attachments: KanbanAttachmentItem[];
  attaching?: boolean;
  loading?: boolean;
  disabled?: boolean;
  loadError?: string | null;
  error?: string | null;
  onAttachFile: () => void;
  onRemove: (attachment: KanbanAttachmentItem) => void | Promise<void>;
}

function formatFileSize(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export default function TaskAttachmentsSection({
  attachments,
  attaching = false,
  loading = false,
  disabled = false,
  loadError = null,
  error = null,
  onAttachFile,
  onRemove,
}: TaskAttachmentsSectionProps) {
  return (
    <section
      aria-labelledby="task-attachments-heading"
      aria-busy={attaching}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3
            id="task-attachments-heading"
            className="text-[13px] font-normal leading-4 text-[color:var(--cb-w75)]"
          >
            Attachments
          </h3>
          {loading ? null : (
            <span className="text-[12px] leading-4 text-[color:var(--cb-w40)]">
              {attachments.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onAttachFile}
          disabled={disabled || attaching}
          className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-glass-hover)] px-3 text-[12px] font-medium leading-4 text-[color:var(--cb-w75)] transition-colors hover:bg-[color:var(--cb-glass-b)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {attaching ? (
            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          {attaching ? "Uploading..." : "Attach files"}
        </button>
      </div>
      {loading ? (
        <div
          role="status"
          className="flex items-center gap-2 text-[13px] leading-5 text-[color:var(--cb-w60)]"
        >
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          Loading attachments...
        </div>
      ) : attachments.length === 0 ? null : (
        <ul className="flex flex-col gap-2">
          {attachments.map((attachment) => {
            const size = formatFileSize(attachment.sizeBytes);

            return (
              <li
                key={attachment.id}
                className="flex items-center gap-2 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-border-soft)] bg-[color:var(--cb-panel-field-bg)] px-3 py-2"
              >
                {attachment.url ? (
                  <a
                    href={attachment.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-[color:var(--cb-p200)] hover:text-[color:var(--cb-white)] hover:underline"
                    title={attachment.fileName}
                  >
                    {attachment.fileName}
                  </a>
                ) : (
                  <span
                    className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5 text-[color:var(--cb-white)]"
                    title={attachment.fileName}
                  >
                    {attachment.fileName}
                  </span>
                )}
                {size ? (
                  <span className="shrink-0 text-[12px] leading-4 text-[color:var(--cb-w40)]">
                    {size}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => void onRemove(attachment)}
                  disabled={disabled || attaching}
                  aria-label={`Remove ${attachment.fileName}`}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] px-2 text-[12px] leading-4 text-[color:var(--cb-w40)] transition-colors hover:bg-[color:var(--cb-panel-danger-bg)] hover:text-[color:var(--cb-panel-danger-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:pointer-events-none disabled:opacity-50"
                >
                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {loadError ? (
        <p
          role="alert"
          className="text-[12px] leading-4 text-[color:var(--cb-panel-danger-text)]"
        >
          {loadError}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="text-[12px] leading-4 text-[color:var(--cb-panel-danger-text)]"
        >
          {error}
        </p>
      ) : null}
    </section>
  );
}
