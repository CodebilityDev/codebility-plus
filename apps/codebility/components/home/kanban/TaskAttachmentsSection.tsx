"use client";

import { Button } from "@/components/global/ui/button";
import { Button as IconButton } from "@codevs/ui/button";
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
      className="space-y-3 rounded-md border border-gray-200 p-4 dark:border-gray-700"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3
            id="task-attachments-heading"
            className="text-sm font-semibold text-gray-900 dark:text-gray-100"
          >
            Attachments
          </h3>
          {loading ? null : (
            <span className="text-xs text-muted-foreground">
              {attachments.length}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="hollow"
          size="sm"
          className="h-8 w-auto px-3 py-1.5 text-xs lg:text-xs"
          onClick={onAttachFile}
          disabled={disabled || attaching}
        >
          {attaching ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <Paperclip aria-hidden="true" className="h-4 w-4" />
          )}
          {attaching ? "Uploading..." : "Attach files"}
        </Button>
      </div>
      {loading ? (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          Loading attachments...
        </div>
      ) : attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No attachments yet.</p>
      ) : (
        <ul className="space-y-2">
          {attachments.map((attachment) => {
            const size = formatFileSize(attachment.sizeBytes);

            return (
              <li
                key={attachment.id}
                className="flex items-center gap-2 rounded-md bg-muted/30 px-3 py-2"
              >
                {attachment.url ? (
                  <a
                    href={attachment.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate text-sm font-medium text-customBlue-500 hover:underline"
                    title={attachment.fileName}
                  >
                    {attachment.fileName}
                  </a>
                ) : (
                  <span
                    className="min-w-0 flex-1 truncate text-sm font-medium"
                    title={attachment.fileName}
                  >
                    {attachment.fileName}
                  </span>
                )}
                {size ? (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {size}
                  </span>
                ) : null}
                <IconButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-auto shrink-0 px-2 text-xs lg:text-xs text-muted-foreground hover:text-destructive"
                  onClick={() => void onRemove(attachment)}
                  disabled={disabled || attaching}
                >
                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                  Remove
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      {loadError ? (
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
