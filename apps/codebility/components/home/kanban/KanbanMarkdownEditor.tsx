"use client";

import type {
  ChangeEvent,
  ClipboardEvent,
  DragEvent,
  KeyboardEvent,
  ReactNode,
} from "react";
import { useEffect, useId, useRef, useState } from "react";

import { uploadTaskImage } from "@/actions/home/kanban/task-assets";
import TaskDescription from "@/components/home/kanban/TaskDescription";
import { cn } from "@codevs/ui";
import {
  Bold,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Strikethrough,
  X,
} from "lucide-react";

const ACCEPTED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type EditorMode = "write" | "preview";
type LineMark = "heading" | "bullet" | "ordered";

interface EditResult {
  value: string;
  start: number;
  end: number;
}

interface SelectionRange {
  start: number;
  end: number;
}

function formatMarkdownDestination(value: string): string {
  const cleaned = value.replace(/[\r\n]+/g, "");
  if (!/[\s()<>]/.test(cleaned)) return cleaned;
  return `<${cleaned.replace(/</g, "%3C").replace(/>/g, "%3E")}>`;
}

function imageMarkdown(url: string): string {
  return `![image](${formatMarkdownDestination(url)})`;
}

function wrapSelection(
  value: string,
  start: number,
  end: number,
  open: string,
  close: string,
): EditResult {
  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  const selected = value.slice(from, to);
  const inserted = `${open}${selected}${close}`;

  return {
    value: value.slice(0, from) + inserted + value.slice(to),
    start: from + open.length,
    end: from + open.length + selected.length,
  };
}

function toggleLineMark(
  value: string,
  start: number,
  end: number,
  kind: LineMark,
): EditResult {
  const lineStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
  const selectionEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const breakIndex = value.indexOf("\n", selectionEnd);
  const lineEnd = breakIndex === -1 ? value.length : breakIndex;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  const emptyBlock = lines.length === 1 && (lines[0] ?? "").trim().length === 0;
  let nextLines: string[];

  if (emptyBlock) {
    nextLines = [kind === "heading" ? "## " : kind === "bullet" ? "- " : "1. "];
  } else if (kind === "heading") {
    const allHeadings =
      nonEmpty.length > 0 &&
      nonEmpty.every((line) => /^#{1,6}\s+/.test(line));

    nextLines = lines.map((line) => {
      if (!line.trim()) return line;
      if (allHeadings) return line.replace(/^#{1,6}\s+/, "");
      if (/^#{1,6}\s+/.test(line)) return line.replace(/^#{1,6}\s+/, "## ");
      return `## ${line}`;
    });
  } else if (kind === "bullet") {
    const allBullets =
      nonEmpty.length > 0 &&
      nonEmpty.every((line) => /^[-*+]\s+/.test(line));

    nextLines = lines.map((line) => {
      if (!line.trim()) return line;
      if (allBullets) return line.replace(/^[-*+]\s+/, "");
      return `- ${line.replace(/^(?:[-*+]|\d+[.)])\s+/, "")}`;
    });
  } else {
    const allOrdered =
      nonEmpty.length > 0 &&
      nonEmpty.every((line) => /^\d+[.)]\s+/.test(line));
    let counter = 1;

    nextLines = lines.map((line) => {
      if (!line.trim()) return line;
      if (allOrdered) return line.replace(/^\d+[.)]\s+/, "");
      return `${counter++}. ${line.replace(/^(?:[-*+]|\d+[.)])\s+/, "")}`;
    });
  }

  const nextBlock = nextLines.join("\n");
  const nextValue = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);

  if (start === end) {
    const lineIndex = block.slice(0, start - lineStart).split("\n").length - 1;
    const delta =
      (nextLines[lineIndex]?.length ?? 0) - (lines[lineIndex]?.length ?? 0);
    const caret = Math.min(
      Math.max(start + delta, lineStart),
      lineStart + nextBlock.length,
    );
    return { value: nextValue, start: caret, end: caret };
  }

  return {
    value: nextValue,
    start: lineStart,
    end: lineStart + nextBlock.length,
  };
}

function isImageFile(file: File): boolean {
  if (file.type.trim().toLowerCase().startsWith("image/")) return true;
  return /\.(png|jpe?g|webp|gif)$/i.test(file.name);
}

function imageFileProblem(file: File): string | null {
  if (file.size <= 0) return "the image is empty.";
  if (!ACCEPTED_IMAGE_TYPES.has(file.type.trim().toLowerCase())) {
    return "only PNG, JPEG, WebP, and GIF images are allowed.";
  }
  if (file.size > MAX_IMAGE_BYTES) return "images must be 5 MB or smaller.";
  return null;
}

function clipboardImageFiles(data: DataTransfer): File[] {
  const files: File[] = [];

  for (const file of Array.from(data.files)) {
    if (isImageFile(file)) files.push(file);
  }

  if (files.length > 0) return files;

  for (const item of Array.from(data.items)) {
    if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (file) files.push(file);
  }

  return files;
}

function ToolbarButton({
  label,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-[color:var(--cb-w60)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export interface KanbanMarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

export default function KanbanMarkdownEditor({
  value,
  onChange,
  disabled = false,
  className,
}: KanbanMarkdownEditorProps) {
  const [mode, setMode] = useState<EditorMode>("write");
  const [uploadingCount, setUploadingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const editorId = useId();
  const writeTabId = `${editorId}-write-tab`;
  const previewTabId = `${editorId}-preview-tab`;
  const writePanelId = `${editorId}-write-panel`;
  const previewPanelId = `${editorId}-preview-panel`;
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectionRef = useRef<SelectionRange | null>(null);
  const valueRef = useRef(value);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  function rememberSelection() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    selectionRef.current = {
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
    };
  }

  function currentSelection(): SelectionRange {
    const textarea = textareaRef.current;
    if (textarea && document.activeElement === textarea) {
      return { start: textarea.selectionStart, end: textarea.selectionEnd };
    }
    return (
      selectionRef.current ?? {
        start: valueRef.current.length,
        end: valueRef.current.length,
      }
    );
  }

  function focusTextarea(start?: number, end?: number) {
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      if (start !== undefined && end !== undefined) {
        textarea.setSelectionRange(start, end);
      }
    });
  }

  function applyEdit(edit: EditResult) {
    if (disabledRef.current) return;
    valueRef.current = edit.value;
    selectionRef.current = { start: edit.start, end: edit.end };
    onChange(edit.value);
    focusTextarea(edit.start, edit.end);
  }

  function insertText(text: string) {
    if (disabledRef.current) return false;
    const current = valueRef.current;
    const selection = currentSelection();
    const start = Math.max(0, Math.min(selection.start, current.length));
    const end = Math.max(start, Math.min(selection.end, current.length));
    const next = current.slice(0, start) + text + current.slice(end);
    const caret = start + text.length;
    valueRef.current = next;
    selectionRef.current = { start: caret, end: caret };
    onChange(next);
    focusTextarea(caret, caret);
    return true;
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value;
    valueRef.current = next;
    selectionRef.current = {
      start: event.target.selectionStart,
      end: event.target.selectionEnd,
    };
    onChange(next);
  }

  function handleLineMark(kind: LineMark) {
    if (disabledRef.current) return;
    const selection = currentSelection();
    applyEdit(
      toggleLineMark(valueRef.current, selection.start, selection.end, kind),
    );
  }

  function handleWrap(open: string, close: string) {
    if (disabledRef.current) return;
    const selection = currentSelection();
    applyEdit(
      wrapSelection(valueRef.current, selection.start, selection.end, open, close),
    );
  }

  function handleLink() {
    if (disabledRef.current) return;
    const selection = currentSelection();
    const current = valueRef.current;
    const selected = current.slice(selection.start, selection.end);
    const answer = window.prompt("Link URL", "https://");
    if (answer === null) return;
    const url = answer.trim();
    if (!url) return;
    const label = selected || "link text";
    const inserted = `[${label}](${formatMarkdownDestination(url)})`;
    const nextValue =
      current.slice(0, selection.start) + inserted + current.slice(selection.end);
    const labelStart = selection.start + 1;
    applyEdit({
      value: nextValue,
      start: labelStart,
      end: labelStart + label.length,
    });
  }

  function handleFilePicker() {
    if (disabledRef.current) return;
    rememberSelection();
    fileInputRef.current?.click();
  }

  async function uploadImages(files: File[]) {
    if (files.length === 0) return;

    const messages: string[] = [];
    const valid: File[] = [];

    for (const file of files) {
      const problem = imageFileProblem(file);
      if (problem) {
        messages.push(`${file.name || "Pasted image"}: ${problem}`);
      } else {
        valid.push(file);
      }
    }

    setError(messages.length > 0 ? messages.join(" ") : null);

    if (valid.length === 0) return;

    setUploadingCount((count) => count + valid.length);

    const results = await Promise.all(
      valid.map(async (file) => {
        try {
          const uploaded = await uploadTaskImage(file);
          return { file, url: uploaded.url };
        } catch {
          return { file, url: null };
        } finally {
          setUploadingCount((count) => Math.max(0, count - 1));
        }
      }),
    );

    const urls = results
      .filter((result): result is { file: File; url: string } =>
        Boolean(result.url),
      )
      .map((result) => result.url);
    const failed = results.filter((result) => !result.url);

    if (urls.length > 0) {
      if (disabledRef.current) {
        messages.push(
          "The editor became read-only before the upload finished, so the image was not inserted. Paste it again once editing is available.",
        );
      } else {
        insertText(urls.map((url) => imageMarkdown(url)).join("\n"));
      }
    }

    if (failed.length > 0) {
      messages.push(
        `Could not upload ${failed
          .map((result) => result.file.name || "the image")
          .join(", ")}. Check the image and try again.`,
      );
    }

    if (messages.length > 0) setError(messages.join(" "));
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (disabledRef.current) return;
    const files = clipboardImageFiles(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    rememberSelection();
    void uploadImages(files);
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (disabledRef.current || files.length === 0) return;
    rememberSelection();
    void uploadImages(files);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = disabledRef.current ? "none" : "copy";
    if (!disabledRef.current) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    const files = Array.from(event.dataTransfer.files);
    setIsDragging(false);
    if (files.length === 0) return;
    event.preventDefault();
    if (disabledRef.current) {
      setError("Wait for the editor to become editable before adding images.");
      return;
    }
    rememberSelection();
    void uploadImages(files);
  }

  function selectMode(next: EditorMode) {
    if (disabledRef.current || next === mode) return;
    if (next === "preview") rememberSelection();
    setMode(next);
    if (next === "write") {
      const saved = selectionRef.current;
      focusTextarea(saved?.start, saved?.end);
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    let next: EditorMode | null = null;
    if (event.key === "ArrowRight" || event.key === "End") next = "preview";
    if (event.key === "ArrowLeft" || event.key === "Home") next = "write";
    if (!next) return;
    event.preventDefault();
    selectMode(next);
    const tabId = next === "write" ? writeTabId : previewTabId;
    requestAnimationFrame(() => {
      document.getElementById(tabId)?.focus();
    });
  }

  const tabs: { mode: EditorMode; label: string; tabId: string; panelId: string }[] = [
    { mode: "write", label: "Write", tabId: writeTabId, panelId: writePanelId },
    {
      mode: "preview",
      label: "Preview",
      tabId: previewTabId,
      panelId: previewPanelId,
    },
  ];
  const hasValue = value.trim().length > 0;

  return (
    <div
      aria-disabled={disabled}
      className={cn(
        "overflow-hidden rounded-[var(--cb-panel-editor-radius)] border border-[color:var(--cb-panel-border-soft)] bg-transparent text-[color:var(--cb-white)] shadow-none transition-colors focus-within:border-[color:var(--cb-focus-border)] dark:focus-within:border-[color:var(--cb-focus-border)]",
        isDragging &&
          "border-[color:var(--cb-focus-border)] ring-2 ring-[color:var(--cb-focus-glow)]",
        disabled && "opacity-60",
        className,
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="flex min-h-[49px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[color:var(--cb-panel-border-soft)] px-3 py-2">
        <div
          role="tablist"
          aria-label="Description view"
          aria-orientation="horizontal"
          className="flex items-center gap-1 rounded-[8px] bg-[color:var(--cb-panel-field-bg)] p-0.5"
        >
          {tabs.map((tab) => {
            const selected = mode === tab.mode;
            return (
              <button
                key={tab.mode}
                id={tab.tabId}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={tab.panelId}
                tabIndex={selected ? 0 : -1}
                disabled={disabled}
                onClick={() => selectMode(tab.mode)}
                onKeyDown={handleTabKeyDown}
                className={cn(
                  "h-7 rounded-[6px] px-2.5 text-[12px] font-medium leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50",
                  selected
                    ? "bg-[color:var(--cb-selected-fill)] text-[color:var(--cb-p200)]"
                    : "text-[color:var(--cb-w60)] hover:text-[color:var(--cb-white)]",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {mode === "write" ? (
          <div
            role="toolbar"
            aria-label="Markdown formatting"
            className="flex flex-wrap items-center gap-1"
          >
            <ToolbarButton
              label="Heading"
              disabled={disabled}
              onClick={() => handleLineMark("heading")}
            >
              <Heading2 aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Bold"
              disabled={disabled}
              onClick={() => handleWrap("**", "**")}
            >
              <Bold aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Italic"
              disabled={disabled}
              onClick={() => handleWrap("*", "*")}
            >
              <Italic aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Strikethrough"
              disabled={disabled}
              onClick={() => handleWrap("~~", "~~")}
            >
              <Strikethrough aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
            <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[color:var(--cb-panel-border-soft)]" />
            <ToolbarButton
              label="Bullet list"
              disabled={disabled}
              onClick={() => handleLineMark("bullet")}
            >
              <List aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Numbered list"
              disabled={disabled}
              onClick={() => handleLineMark("ordered")}
            >
              <ListOrdered aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
            <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[color:var(--cb-panel-border-soft)]" />
            <ToolbarButton
              label="Insert link"
              disabled={disabled}
              onClick={handleLink}
            >
              <Link2 aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Insert image"
              disabled={disabled}
              onClick={handleFilePicker}
            >
              <ImagePlus aria-hidden="true" className="h-4 w-4" />
            </ToolbarButton>
          </div>
        ) : null}
      </div>
      {mode === "write" ? (
        <div
          id={writePanelId}
          role="tabpanel"
          aria-labelledby={writeTabId}
        >
          <textarea
            ref={textareaRef}
            value={value}
            onChange={handleChange}
            onSelect={rememberSelection}
            onKeyUp={rememberSelection}
            onClick={rememberSelection}
            onBlur={rememberSelection}
            onPaste={handlePaste}
            disabled={disabled}
            aria-label="Task description in Markdown"
            placeholder="Write Markdown here. Type **bold**, *italic*, or - lists. Paste or drop an image to upload and insert it at your cursor."
            spellCheck
            className="block min-h-[102px] w-full resize-y bg-transparent px-4 py-3.5 font-mono text-[14px] leading-[22px] text-[color:var(--cb-w75)] placeholder:text-[color:var(--cb-w40)] focus:outline-none disabled:cursor-not-allowed"
          />
        </div>
      ) : (
        <div
          id={previewPanelId}
          role="tabpanel"
          aria-labelledby={previewTabId}
          className="min-h-[102px] px-4 py-3.5"
        >
          {hasValue ? (
            <TaskDescription
              content={value}
              className="text-[14px] leading-[22px] text-[color:var(--cb-w75)] [&_a]:!text-[color:var(--cb-p200)]"
            />
          ) : (
            <p className="text-[13px] leading-5 text-[color:var(--cb-w40)]">
              Nothing to preview yet. Switch to Write and add a description.
            </p>
          )}
        </div>
      )}
      {uploadingCount > 0 || error ? (
        <div className="space-y-1.5 border-t border-[color:var(--cb-panel-border-soft)] px-4 py-2.5">
          {uploadingCount > 0 ? (
            <p
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 text-[12px] leading-4 text-[color:var(--cb-w60)]"
            >
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin"
              />
              {uploadingCount === 1
                ? "Uploading image..."
                : `Uploading ${uploadingCount} images...`}
            </p>
          ) : null}
          {error ? (
            <div className="flex items-start justify-between gap-2">
              <p
                role="alert"
                className="min-w-0 break-words text-[12px] leading-4 text-[color:var(--cb-panel-danger-text)]"
              >
                {error}
              </p>
              <button
                type="button"
                aria-label="Dismiss upload error"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setError(null)}
                className="shrink-0 rounded p-0.5 text-[color:var(--cb-w40)] transition-colors hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        className="hidden"
        onChange={handleFileInputChange}
      />
    </div>
  );
}
