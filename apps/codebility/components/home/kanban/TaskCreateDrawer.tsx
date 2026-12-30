"use client";

import type { ChangeEvent, FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

import dynamic from "next/dynamic";

import {
  addTaskChecklistItem,
  deleteTaskChecklistItem,
  updateTaskChecklistItem,
} from "@/actions/home/kanban/checklist";
import { getTaskPanelData } from "@/actions/home/kanban/task-panel";
import {
  deleteTaskAttachment,
  uploadTaskAttachment,
} from "@/actions/home/kanban/task-assets";
import { assignTaskToSelf } from "@/actions/home/kanban/tasks";
import TaskAttachmentsSection from "@/components/home/kanban/TaskAttachmentsSection";
import TaskChecklistSection from "@/components/home/kanban/TaskChecklistSection";
import type {
  ChecklistActionResult,
  DrawerChecklistItem,
} from "@/components/home/kanban/TaskChecklistSection";
import TaskPanelSkeleton, {
  TaskPanelEditorSkeleton,
  TaskPanelPickerSkeleton,
} from "@/components/home/kanban/TaskPanelSkeleton";
import {
  getTaskCardColorBackground,
  getTaskCardColorLabel,
  normalizeTaskCardColor,
  TASK_CARD_COLORS,
} from "@/constants/home/kanban/card-colors";
import {
  DIFFICULTY_LEVELS,
  DIFFICULTY_POINTS,
  PRIORITY_LEVELS,
  TASK_TYPES,
} from "@/constants/home/kanban/kanban";
import { useModal } from "@/hooks/global/use-modal";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";
import type {
  AssigneeOption,
  KanbanAttachmentItem,
  KanbanChecklistItem,
  KanbanTask,
  NewTaskChecklistInput,
  SkillCategoryOption,
  TaskCardColor,
  TaskPanelData,
  TaskVariant,
} from "@/types/home/kanban/kanban";
import type { TaskFields } from "@/types/home/kanban/optimistic";
import { descriptionToDraft } from "@/utils/home/kanban/task-description";
import {
  clearTaskPanelRequest,
  getCachedTaskPanel,
  getTaskPanelRequest,
  invalidateTaskPanel,
  setCachedTaskPanel,
  setTaskPanelRequest,
  TASK_PANEL_CREATE_KEY,
  updateCachedTaskPanel,
} from "@/utils/home/kanban/task-panel-cache";

import { cn } from "@codevs/ui";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@codevs/ui/drawer";
import { Input } from "@codevs/ui/input";
import { Label } from "@codevs/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@codevs/ui/select";
import { Check, Loader2, X } from "lucide-react";

const FIELD_LABEL_CLASS =
  "text-[13px] font-normal leading-4 text-[color:var(--cb-w75)]";
const FIELD_CONTROL_CLASS =
  "h-[var(--cb-panel-field-height)] rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-[15px] py-0 text-[14px] leading-5 text-[color:var(--cb-white)] placeholder:text-[color:var(--cb-w40)] focus-visible:border-[color:var(--cb-focus-border)] focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-glow)] focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:!opacity-100 lg:text-[14px]";
const SELECT_TRIGGER_CLASS =
  "h-[var(--cb-panel-field-height)] rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-[15px] py-0 text-[14px] leading-5 text-[color:var(--cb-white)] [&_[data-placeholder]]:text-[color:var(--cb-w40)] [&>svg]:h-[14px] [&>svg]:w-[14px] [&>svg]:stroke-[color:var(--cb-w40)] focus:ring-2 focus:ring-[color:var(--cb-focus-glow)] focus:ring-offset-0 data-[state=open]:border-[color:var(--cb-focus-border)] disabled:cursor-not-allowed disabled:!opacity-100";
const SELECT_CONTENT_CLASS =
  "border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-bg)] text-[color:var(--cb-white)]";
const SELECT_ITEM_CLASS =
  "focus:bg-[color:var(--cb-glass-hover)] focus:text-[color:var(--cb-white)]";
const REQUIRED_MARK_CLASS = "text-[color:var(--cb-panel-danger-text)]";
const OPTIONAL_MARK_CLASS = "text-[12px] font-normal text-[color:var(--cb-w40)]";
const ACTION_BUTTON_CLASS =
  "inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-[var(--cb-panel-radius)] border text-[13px] font-medium leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] disabled:cursor-not-allowed disabled:opacity-50";

const KanbanMarkdownEditor = dynamic(
  () => import("@/components/home/kanban/KanbanMarkdownEditor"),
  { ssr: false, loading: () => <TaskPanelEditorSkeleton /> },
);

const TaskAssigneePicker = dynamic(
  () => import("@/components/home/kanban/TaskAssigneePicker"),
  { ssr: false, loading: () => <TaskPanelPickerSkeleton /> },
);

function readId(data: unknown, key: string): string | null {
  if (typeof data !== "object" || data === null) return null;

  const value = (data as Record<string, unknown>)[key];

  return typeof value === "string" && value.length > 0 ? value : null;
}

function toDateInput(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function taskBaselineFields(task: KanbanTask): TaskFields {
  const taskVariant = task.taskVariant;
  const prLink = (task.prLink ?? "").trim();

  return {
    title: task.title.trim(),
    description: descriptionToDraft(task.description),
    priority: task.priority ?? "",
    difficulty: task.difficulty ?? "",
    points: DIFFICULTY_POINTS[task.difficulty ?? ""] ?? 0,
    type: task.type ?? "",
    skillCategoryId: task.skillCategoryId ?? "",
    deadline: toDateInput(task.deadline) || undefined,
    codevId: task.codevId?.length ? task.codevId : undefined,
    sidekickIds: task.sidekickIds.length > 0 ? task.sidekickIds : undefined,
    taskVariant,
    cardColor: normalizeTaskCardColor(task.cardColor),
    prLink: taskVariant === "developer" && prLink ? prLink : null,
  };
}

function sameTaskFieldValue(a: unknown, b: unknown): boolean {
  if (!Array.isArray(a) || !Array.isArray(b)) return a === b;

  return (
    a.length === b.length && a.every((value, index) => value === b[index])
  );
}

function changedTaskFields(
  fields: TaskFields,
  baseline: TaskFields,
): TaskFields {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([key, value]) =>
        !sameTaskFieldValue(value, baseline[key as keyof TaskFields]),
    ),
  );
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export default function TaskCreateDrawer({
  canManage,
  currentUserId,
}: {
  canManage: boolean;
  currentUserId: string | null;
}) {
  const isOpen = useModal((state) => state.isOpen);
  const onClose = useModal((state) => state.onClose);
  const onOpen = useModal((state) => state.onOpen);
  const api = useKanbanStoreApi();
  const columnId = useModal((state) => readId(state.data, "columnId"));
  const taskId = useModal((state) => readId(state.data, "taskId"));
  const task = useKanbanStore((state) =>
    taskId ? state.tasksById[taskId] : undefined,
  );
  const projectId = useKanbanStore((state) => state.projectId);
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const columnsById = useKanbanStore((state) => state.columnsById);
  const resolvedColumnId = task ? task.columnId : columnId;
  const columnName = useKanbanStore((state) =>
    resolvedColumnId ? state.columnsById[resolvedColumnId]?.name : undefined,
  );
  const isCreateMode = !taskId;

  const cacheKey = taskId ?? TASK_PANEL_CREATE_KEY;
  const [cachedPanel] = useState<TaskPanelData | null>(() =>
    getCachedTaskPanel(cacheKey, task?.updatedAt),
  );
  const cachedTask = cachedPanel?.task ?? task;
  const hasStoredTaskRef = useRef(Boolean(task));
  const baselineRef = useRef<TaskFields | null>(
    cachedPanel?.task ? taskBaselineFields(cachedPanel.task) : null,
  );
  const [title, setTitle] = useState(() => cachedTask?.title ?? "");
  const [priority, setPriority] = useState(() => cachedTask?.priority ?? "");
  const [difficulty, setDifficulty] = useState(
    () => cachedTask?.difficulty ?? "",
  );
  const [type, setType] = useState(() => cachedTask?.type ?? "");
  const [skillCategoryId, setSkillCategoryId] = useState(
    () => cachedTask?.skillCategoryId ?? "",
  );
  const [deadline, setDeadline] = useState(() =>
    toDateInput(cachedTask?.deadline ?? null),
  );
  const [codevId, setCodevId] = useState(() => cachedTask?.codevId ?? "");
  const [sidekickIds, setSidekickIds] = useState<string[]>(
    () => cachedTask?.sidekickIds ?? [],
  );
  const [taskVariant, setTaskVariant] = useState<TaskVariant>(
    () => cachedTask?.taskVariant ?? "regular",
  );
  const [cardColor, setCardColor] = useState<TaskCardColor>(() =>
    normalizeTaskCardColor(cachedTask?.cardColor),
  );
  const [prLink, setPrLink] = useState(() => cachedTask?.prLink ?? "");
  const [description, setDescription] = useState(
    () => cachedPanel?.task?.description ?? "",
  );
  const [skillCategories, setSkillCategories] = useState<SkillCategoryOption[]>(
    () => cachedPanel?.skillCategories ?? [],
  );
  const [loading, setLoading] = useState(!cachedPanel);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [checklist, setChecklist] = useState<KanbanChecklistItem[]>(
    () => cachedPanel?.checklist ?? [],
  );
  const persistedHashesRef = useRef<Record<string, string>>(
    Object.fromEntries(
      (cachedPanel?.checklist ?? []).map((item) => [
        item.id,
        (item.commitHash ?? "").trim(),
      ]),
    ),
  );
  const [attachments, setAttachments] = useState<KanbanAttachmentItem[]>(
    () => cachedPanel?.attachments ?? [],
  );
  const [assignees, setAssignees] = useState<AssigneeOption[]>(() => {
    if (cachedPanel) return cachedPanel.assignees;
    return task?.assignee
      ? [{ ...task.assignee, username: null }]
      : [];
  });
  const isAssigned = currentUserId
    ? task
      ? task.codevId === currentUserId ||
        task.sidekickIds.includes(currentUserId)
      : codevId === currentUserId || sidekickIds.includes(currentUserId)
    : false;
  const canEditTask = isCreateMode ? canManage : canManage || isAssigned;
  const canAssignSelf = Boolean(
    task && !canManage && !isAssigned && currentUserId,
  );
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [movingColumn, setMovingColumn] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen || cachedPanel) return;

    let active = true;
    const pending =
      getTaskPanelRequest(cacheKey) ??
      (() => {
        const request = getTaskPanelData(taskId);
        setTaskPanelRequest(cacheKey, request);
        return request;
      })();

    setLoading(true);
    setLoadError(null);

    pending
      .then((data) => {
        if (!active) return;

        if (!data) {
          setLoadError("This task is no longer available.");
          setLoading(false);
          return;
        }

        setCachedTaskPanel(cacheKey, data);

        if (data.task) {
          setDescription(data.task.description ?? "");
          baselineRef.current = taskBaselineFields(data.task);

          if (!hasStoredTaskRef.current) {
            setTitle(data.task.title);
            setPriority(data.task.priority ?? "");
            setDifficulty(data.task.difficulty ?? "");
            setType(data.task.type ?? "");
            setSkillCategoryId(data.task.skillCategoryId ?? "");
            setDeadline(toDateInput(data.task.deadline));
            setCodevId(data.task.codevId ?? "");
            setSidekickIds(data.task.sidekickIds);
            setTaskVariant(data.task.taskVariant);
            setCardColor(normalizeTaskCardColor(data.task.cardColor));
            setPrLink(data.task.prLink ?? "");
          }
        }

        setSkillCategories(data.skillCategories);
        setChecklist(data.checklist);
        setAttachments(data.attachments);
        setAssignees(data.assignees);
        persistedHashesRef.current = Object.fromEntries(
          data.checklist.map((item) => [
            item.id,
            (item.commitHash ?? "").trim(),
          ]),
        );
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;

        setLoadError(
          "Could not load task details. Try again.",
        );
        setLoading(false);
      })
      .finally(() => {
        clearTaskPanelRequest(cacheKey, pending);
      });

    return () => {
      active = false;
    };
  }, [cacheKey, cachedPanel, isOpen, reloadKey, taskId]);

  useEffect(() => {
    if (!isOpen) return;

    void import("@/components/home/kanban/KanbanMarkdownEditor").catch(
      () => undefined,
    );
    void import("@/components/home/kanban/TaskAssigneePicker").catch(
      () => undefined,
    );
  }, [isOpen]);

  useEffect(() => {
    if (!taskId || loading || loadError) return;

    updateCachedTaskPanel(taskId, {
      checklist,
      attachments,
      assignees,
    });
  }, [assignees, attachments, checklist, loadError, loading, taskId]);

  useEffect(() => {
    if (!taskId || loading || loadError) return;

    api.applyChecklistProgress(
      taskId,
      checklist.filter((item) => item.done).length,
      checklist.length,
    );
  }, [api, checklist, loadError, loading, taskId]);

  function restoreChecklistItem(
    entry: KanbanChecklistItem | undefined,
    index: number,
  ) {
    if (!entry) return;

    setChecklist((previous) => {
      if (previous.some((item) => item.id === entry.id)) return previous;

      const next = [...previous];

      next.splice(Math.max(0, index), 0, entry);

      return next;
    });
  }

  async function handleAddChecklistItem(
    label: string,
  ): Promise<ChecklistActionResult> {
    if (!task) {
      setChecklist((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          taskId: "",
          label,
          done: false,
          commitHash: null,
          position: previous.length * 1000,
        },
      ]);
      return { ok: true };
    }

    try {
      const result = await addTaskChecklistItem({ taskId: task.id, label });

      if (!result.ok) return { ok: false, error: result.error };

      persistedHashesRef.current[result.item.id] = (
        result.item.commitHash ?? ""
      ).trim();
      setChecklist((previous) => [...previous, result.item]);

      return { ok: true };
    } catch {
      return { ok: false, error: "Could not add the subtask. Try again." };
    }
  }

  async function handleToggleChecklistItem(
    item: DrawerChecklistItem,
    done: boolean,
  ): Promise<ChecklistActionResult> {
    const hash = (item.commitHash ?? "").trim();

    if (done && taskVariant === "developer" && !hash) {
      return {
        ok: false,
        error: "Add a commit hash before checking this subtask.",
      };
    }

    if (!task) {
      setChecklist((previous) =>
        previous.map((entry) =>
          entry.id === item.id
            ? { ...entry, done, commitHash: hash || null }
            : entry,
        ),
      );
      return { ok: true };
    }

    if (
      done &&
      !hash &&
      taskVariant === "regular" &&
      task.taskVariant === "developer"
    ) {
      const variantResult = await api.updateTask(task.id, {
        taskVariant: "regular",
      });

      if (!variantResult.ok) {
        return {
          ok: false,
          error:
            variantResult.error ??
            "Could not switch this task to regular. Try again.",
        };
      }
    }

    const previousEntry = checklist.find((entry) => entry.id === item.id);

    setChecklist((previous) =>
      previous.map((entry) =>
        entry.id === item.id
          ? { ...entry, done, commitHash: hash || null }
          : entry,
      ),
    );

    try {
      const result = await updateTaskChecklistItem({
        itemId: item.id,
        done,
        commitHash: hash || null,
      });

      if (!result.ok) {
        setChecklist((previous) =>
          previous.map((entry) =>
            entry.id === item.id && previousEntry ? previousEntry : entry,
          ),
        );
        return { ok: false, error: result.error };
      }

      persistedHashesRef.current[item.id] = hash;
      setChecklist((previous) =>
        previous.map((entry) =>
          entry.id === item.id ? result.item : entry,
        ),
      );

      return { ok: true };
    } catch {
      setChecklist((previous) =>
        previous.map((entry) =>
          entry.id === item.id && previousEntry ? previousEntry : entry,
        ),
      );
      return { ok: false, error: "Could not update the subtask. Try again." };
    }
  }

  function handleChecklistHashChange(itemId: string, value: string) {
    setChecklist((previous) =>
      previous.map((entry) =>
        entry.id === itemId ? { ...entry, commitHash: value } : entry,
      ),
    );
  }

  async function handleChecklistHashCommit(
    item: DrawerChecklistItem,
  ): Promise<ChecklistActionResult> {
    const hash = (item.commitHash ?? "").trim();

    if (!task) return { ok: true };
    if ((persistedHashesRef.current[item.id] ?? "") === hash) {
      return { ok: true };
    }

    try {
      const result = await updateTaskChecklistItem({
        itemId: item.id,
        commitHash: hash || null,
      });

      if (!result.ok) return { ok: false, error: result.error };

      persistedHashesRef.current[item.id] = hash;
      setChecklist((previous) =>
        previous.map((entry) =>
          entry.id === item.id ? result.item : entry,
        ),
      );

      return { ok: true };
    } catch {
      return { ok: false, error: "Could not save the commit hash. Try again." };
    }
  }

  async function handleDeleteChecklistItem(
    item: DrawerChecklistItem,
  ): Promise<ChecklistActionResult> {
    const index = checklist.findIndex((entry) => entry.id === item.id);
    const previousEntry = index >= 0 ? checklist[index] : undefined;

    setChecklist((previous) =>
      previous.filter((entry) => entry.id !== item.id),
    );

    if (!task) return { ok: true };

    delete persistedHashesRef.current[item.id];

    try {
      const result = await deleteTaskChecklistItem({ itemId: item.id });

      if (!result.ok) {
        restoreChecklistItem(previousEntry, index);
        return { ok: false, error: result.error };
      }

      return { ok: true };
    } catch {
      restoreChecklistItem(previousEntry, index);
      return { ok: false, error: "Could not remove the subtask. Try again." };
    }
  }

  async function handleAttachmentFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);

    event.target.value = "";

    if (files.length === 0) return;

    setAttachmentError(null);
    setUploadingAttachment(true);

    try {
      for (const file of files) {
        try {
          const attachment = await uploadTaskAttachment(
            file,
            task?.id ?? null,
          );
          setAttachments((previous) => [...previous, attachment]);
        } catch (caught) {
          setAttachmentError(
            caught instanceof Error && caught.message
              ? caught.message
              : `Could not upload ${file.name}.`
          );
        }
      }
    } finally {
      setUploadingAttachment(false);
    }
  }

  async function handleRemoveAttachment(attachment: KanbanAttachmentItem) {
    const index = attachments.findIndex((entry) => entry.id === attachment.id);

    setAttachmentError(null);
    setAttachments((previous) =>
      previous.filter((entry) => entry.id !== attachment.id),
    );

    function restore() {
      setAttachments((previous) => {
        if (previous.some((entry) => entry.id === attachment.id)) return previous;

        const next = [...previous];

        next.splice(Math.max(0, index), 0, attachment);

        return next;
      });
    }

    try {
      const result = await deleteTaskAttachment(attachment.id);

      if (!result.ok) {
        restore();
        setAttachmentError(result.error);
      }
    } catch {
      restore();
      setAttachmentError("Could not remove the attachment. Try again.");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!canEditTask) return;

    const trimmed = title.trim();

    if (!trimmed) {
      setError("Task title is required.");
      return;
    }
    if (!priority) {
      setError("Priority is required.");
      return;
    }
    if (!difficulty) {
      setError("Difficulty is required.");
      return;
    }
    if (!type) {
      setError("Task type is required.");
      return;
    }
    if (!skillCategoryId) {
      setError("Skill category is required.");
      return;
    }

    const trimmedPrLink = prLink.trim();

    if (
      taskVariant === "developer" &&
      trimmedPrLink &&
      !isValidHttpUrl(trimmedPrLink)
    ) {
      setError("PR link must be a valid http(s) URL.");
      return;
    }

    if (!task && !columnId) return;

    onClose();

    const fields = {
      title: trimmed,
      description: task ? description : description || undefined,
      priority,
      difficulty,
      points: DIFFICULTY_POINTS[difficulty] ?? 0,
      type,
      skillCategoryId,
      deadline: deadline || undefined,
      codevId: codevId || undefined,
      sidekickIds: sidekickIds.length > 0 ? sidekickIds : undefined,
      taskVariant,
      cardColor,
      prLink:
        taskVariant === "developer" && trimmedPrLink ? trimmedPrLink : null,
    };

    if (task) {
      invalidateTaskPanel(task.id);
      void api.updateTask(
        task.id,
        changedTaskFields(
          fields,
          baselineRef.current ?? taskBaselineFields(task),
        ),
      );
      return;
    }

    if (!columnId) return;

    const checklistItems: NewTaskChecklistInput[] = checklist.flatMap((item) => {
      const label = item.label.trim();

      if (!label) return [];

      const commitHash = (item.commitHash ?? "").trim();

      return [
        {
          label,
          done: item.done,
          ...(commitHash ? { commitHash } : {}),
        },
      ];
    });

    void api.createTask({
      columnId,
      ...fields,
      checklistItems,
      attachmentIds: attachments.map((attachment) => attachment.id),
    });
  }

  function handleDelete() {
    if (!task) return;

    const taskId = task.id;

    invalidateTaskPanel(taskId);

    onOpen("deleteWarningModal", undefined, undefined, () => {
      void api.deleteTask(taskId);
    });
  }

  async function handleAssignToSelf() {
    if (!task || assigning) return;

    setError(null);
    setAssigning(true);

    try {
      const result = await assignTaskToSelf({ taskId: task.id });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      api.applyTaskPatch({ tasks: [result.task] });
      setAssignees((previous) =>
        previous.some((assignee) => assignee.id === result.assignee.id)
          ? previous.map((assignee) =>
              assignee.id === result.assignee.id ? result.assignee : assignee,
            )
          : [...previous, result.assignee],
      );
      setCodevId(result.task.codevId ?? "");
      setSidekickIds(result.task.sidekickIds);
      const base = baselineRef.current ?? taskBaselineFields(task);
      baselineRef.current = {
        ...base,
        codevId: result.task.codevId?.length ? result.task.codevId : undefined,
        sidekickIds:
          result.task.sidekickIds.length > 0
            ? result.task.sidekickIds
            : undefined,
      };
      invalidateTaskPanel(task.id);
    } catch {
      setError("Could not assign this task. Try again.");
    } finally {
      setAssigning(false);
    }
  }

  async function handleColumnChange(nextColumnId: string) {
    if (!task || !canEditTask || movingColumn) return;
    if (!nextColumnId || nextColumnId === task.columnId) return;

    setError(null);
    setMovingColumn(true);

    const firstTaskId =
      api.getState().taskIdsByColumn[nextColumnId]?.[0] ?? null;

    try {
      const result = await api.moveTask({
        taskId: task.id,
        toColumnId: nextColumnId,
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: firstTaskId,
      });

      if (!result.ok) {
        setError(result.error ?? "Could not move the task. Try again.");
        return;
      }

      invalidateTaskPanel(task.id);
    } catch {
      setError("Could not move the task. Try again.");
    } finally {
      setMovingColumn(false);
    }
  }

  function retryLoad() {
    invalidateTaskPanel(cacheKey);
    setLoadError(null);
    setLoading(true);
    setReloadKey((count) => count + 1);
  }

  if (!resolvedColumnId || !projectId || (!taskId && !canManage)) return null;

  return (
    <Drawer
      direction="right"
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DrawerContent
        side="right"
        className="h-full w-full gap-0 border-l border-[color:var(--cb-border)] !bg-[color:var(--cb-panel-bg)] p-0 [box-shadow:var(--cb-panel-shadow)] sm:!w-[var(--cb-panel-width)] sm:!max-w-[var(--cb-panel-width)]"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          aria-label="Upload attachments"
          disabled={loading || uploadingAttachment || !canEditTask}
          onChange={(event) => void handleAttachmentFiles(event)}
        />
        <DrawerHeader className="mx-4 mt-4 !flex h-[30px] shrink-0 flex-row items-center justify-between !gap-4 !p-0 !text-left sm:mx-7 sm:mt-7">
          <div className="flex min-w-0 items-center gap-2">
            <DrawerTitle className="truncate !text-[20px] font-semibold !leading-[25px] tracking-tight text-[color:var(--cb-white)]">
              {task ? "Edit Task" : "Add New Task"}
            </DrawerTitle>
          </div>
          <DrawerClose asChild>
            <button
              type="button"
              aria-label="Close"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[color:var(--cb-panel-field-border)] bg-transparent text-[color:var(--cb-w60)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] sm:h-[30px] sm:w-[30px]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </DrawerClose>
        </DrawerHeader>
        <form
          onSubmit={handleSubmit}
          noValidate
          aria-busy={loading}
          className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-4 pb-0 pt-5 sm:px-7 sm:pt-6"
        >
          <DrawerDescription className="flex h-8 w-[299px] max-w-full items-center rounded-[var(--cb-panel-radius)] bg-[color:var(--cb-selected-fill)] px-[14px]">
            <span className="truncate text-[13px] leading-4 text-[color:var(--cb-p200)]">
              {task
                ? `${canEditTask ? "Editing" : "View only"}: ${task.title}`
                : `Adding to: ${columnName ?? "this column"}`}
            </span>
          </DrawerDescription>
          {error ? (
            <p
              role="alert"
              className="text-[13px] leading-5 text-[color:var(--cb-panel-danger-text)]"
            >
              {error}
            </p>
          ) : null}
          {loading && !task ? (
            <TaskPanelSkeleton />
          ) : loadError ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-danger-border)] bg-[color:var(--cb-panel-danger-bg)] p-4"
            >
              <p className="text-[13px] leading-5 text-[color:var(--cb-panel-danger-text)]">
                {loadError}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={retryLoad}
                  className="inline-flex h-8 items-center justify-center rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-glass-hover)] px-3 text-[12px] font-medium leading-4 text-[color:var(--cb-w75)] transition-colors hover:bg-[color:var(--cb-glass-b)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                >
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {task ? (
              <div className="flex flex-col gap-2 sm:col-span-2">
                <Label htmlFor="task-column" className={FIELD_LABEL_CLASS}>
                  Column
                </Label>
                <Select
                  value={task.columnId}
                  onValueChange={(next) => void handleColumnChange(next)}
                  disabled={!canEditTask || loading || movingColumn}
                >
                  <SelectTrigger
                    id="task-column"
                    className={SELECT_TRIGGER_CLASS}
                  >
                    <SelectValue placeholder="Select column" />
                  </SelectTrigger>
                  <SelectContent className={SELECT_CONTENT_CLASS}>
                    {columnOrder.map((id) => {
                      const column = columnsById[id];
                      if (!column) return null;

                      return (
                        <SelectItem
                          key={id}
                          value={id}
                          className={SELECT_ITEM_CLASS}
                        >
                          {column.name}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <Label htmlFor="task-title" className={FIELD_LABEL_CLASS}>
                Task Title <span className={REQUIRED_MARK_CLASS}>*</span>
              </Label>
              <Input
                id="task-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Enter task title"
                disabled={!canEditTask}
                autoFocus
                className={FIELD_CONTROL_CLASS}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="task-points" className={FIELD_LABEL_CLASS}>
                Points (Based on Difficulty)
              </Label>
              <Input
                id="task-points"
                value={
                  difficulty ? String(DIFFICULTY_POINTS[difficulty] ?? 0) : "0"
                }
                readOnly
                disabled
                placeholder="0"
                className={cn(
                  FIELD_CONTROL_CLASS,
                  "text-[color:var(--cb-white)] disabled:!opacity-100",
                )}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="task-priority" className={FIELD_LABEL_CLASS}>
                Priority <span className={REQUIRED_MARK_CLASS}>*</span>
              </Label>
              <Select
                value={priority}
                onValueChange={setPriority}
                disabled={!canEditTask}
              >
                <SelectTrigger
                  id="task-priority"
                  className={SELECT_TRIGGER_CLASS}
                >
                  <SelectValue placeholder="Select priority" />
                </SelectTrigger>
                <SelectContent className={SELECT_CONTENT_CLASS}>
                  {PRIORITY_LEVELS.map((level) => (
                    <SelectItem
                      key={level}
                      value={level}
                      className={SELECT_ITEM_CLASS}
                    >
                      {capitalize(level)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="task-difficulty" className={FIELD_LABEL_CLASS}>
                Difficulty <span className={REQUIRED_MARK_CLASS}>*</span>
              </Label>
              <Select
                value={difficulty}
                onValueChange={setDifficulty}
                disabled={!canEditTask}
              >
                <SelectTrigger
                  id="task-difficulty"
                  className={SELECT_TRIGGER_CLASS}
                >
                  <SelectValue placeholder="Select difficulty" />
                </SelectTrigger>
                <SelectContent className={SELECT_CONTENT_CLASS}>
                  {DIFFICULTY_LEVELS.map((level) => (
                    <SelectItem
                      key={level}
                      value={level}
                      className={SELECT_ITEM_CLASS}
                    >
                      {capitalize(level)} - {DIFFICULTY_POINTS[level]} pts
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="task-type" className={FIELD_LABEL_CLASS}>
                Task Type <span className={REQUIRED_MARK_CLASS}>*</span>
              </Label>
              <Select
                value={type}
                onValueChange={setType}
                disabled={!canEditTask}
              >
                <SelectTrigger id="task-type" className={SELECT_TRIGGER_CLASS}>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent className={SELECT_CONTENT_CLASS}>
                  {TASK_TYPES.map((taskType) => (
                    <SelectItem
                      key={taskType}
                      value={taskType}
                      className={SELECT_ITEM_CLASS}
                    >
                      {capitalize(taskType.toLowerCase())}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label
                htmlFor="task-skill-category"
                className={FIELD_LABEL_CLASS}
              >
                Skill Category <span className={REQUIRED_MARK_CLASS}>*</span>
              </Label>
              <Select
                value={skillCategoryId}
                onValueChange={setSkillCategoryId}
                disabled={!canEditTask || loading}
              >
                <SelectTrigger
                  id="task-skill-category"
                  className={SELECT_TRIGGER_CLASS}
                >
                  <SelectValue placeholder="Select skill category" />
                </SelectTrigger>
                <SelectContent className={SELECT_CONTENT_CLASS}>
                  {skillCategories.map((category) => (
                    <SelectItem
                      key={category.id}
                      value={category.id}
                      className={SELECT_ITEM_CLASS}
                    >
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="task-deadline" className={FIELD_LABEL_CLASS}>
                Deadline
              </Label>
              <Input
                id="task-deadline"
                type="date"
                value={deadline}
                onChange={(event) => setDeadline(event.target.value)}
                onPointerUp={(event) => {
                  const input = event.currentTarget;

                  if (input.disabled || input.readOnly) return;

                  try {
                    input.showPicker();
                  } catch {
                    return;
                  }
                }}
                disabled={!canEditTask}
                className={cn(
                  FIELD_CONTROL_CLASS,
                  "text-[color:var(--cb-w60)] [color-scheme:dark]",
                )}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="task-variant" className={FIELD_LABEL_CLASS}>
                Task Variant
              </Label>
              <Select
                value={taskVariant}
                onValueChange={(value) =>
                  setTaskVariant(value === "developer" ? "developer" : "regular")
                }
                disabled={!canEditTask}
              >
                <SelectTrigger
                  id="task-variant"
                  className={SELECT_TRIGGER_CLASS}
                >
                  <SelectValue placeholder="Select variant" />
                </SelectTrigger>
                <SelectContent className={SELECT_CONTENT_CLASS}>
                  <SelectItem value="regular" className={SELECT_ITEM_CLASS}>
                    Regular
                  </SelectItem>
                  <SelectItem value="developer" className={SELECT_ITEM_CLASS}>
                    Developer
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {taskVariant === "developer" ? (
              <div className="flex flex-col gap-2 sm:col-span-2">
                <Label htmlFor="task-pr-link" className={FIELD_LABEL_CLASS}>
                  PR Link{" "}
                  <span className={OPTIONAL_MARK_CLASS}>(Optional)</span>
                </Label>
                <Input
                  id="task-pr-link"
                  type="url"
                  value={prLink}
                  onChange={(event) => setPrLink(event.target.value)}
                  placeholder="https://github.com/org/repo/pull/123"
                  disabled={!canEditTask}
                  className={FIELD_CONTROL_CLASS}
                />
                <p className="text-[12px] leading-4 text-[color:var(--cb-w40)]">
                  Must be a valid http(s) URL.
                </p>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:col-span-2">
              <Label className={cn(FIELD_LABEL_CLASS, "shrink-0")}>
                Card Color
              </Label>
              <div
                role="radiogroup"
                aria-label="Card color"
                className="flex shrink-0 items-center gap-2"
              >
                {TASK_CARD_COLORS.map((option) => {
                  const selected = cardColor === option.id;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`${option.label} card color`}
                      title={option.label}
                      disabled={!canManage}
                      onClick={() => setCardColor(option.id)}
                      style={{
                        background: getTaskCardColorBackground(option.id),
                      }}
                      className={cn(
                        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:cursor-not-allowed",
                        selected
                          ? "border-[color:var(--cb-white)] ring-2 ring-[color:var(--cb-focus-border)] ring-offset-2 ring-offset-[color:var(--cb-panel-bg)]"
                          : "border-[color:var(--cb-panel-field-border)]",
                      )}
                    >
                      {selected ? (
                        <Check
                          aria-hidden="true"
                          className="h-3.5 w-3.5 text-[color:var(--cb-white)]"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <span className="min-w-0 truncate text-[12px] leading-4 text-[color:var(--cb-w60)]">
                {getTaskCardColorLabel(cardColor)}
              </span>
              {!canManage ? (
                <span className="ml-auto min-w-0 truncate text-[11px] leading-4 text-[color:var(--cb-w40)]">
                  Admins and project leads only
                </span>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label className={FIELD_LABEL_CLASS}>
                Primary Assignee{" "}
                <span className={OPTIONAL_MARK_CLASS}>(Optional)</span>
              </Label>
              <TaskAssigneePicker
                label="primary assignee"
                multiple={false}
                projectId={projectId}
                disabledIds={sidekickIds}
                value={codevId ? [codevId] : []}
                initialAssignees={assignees}
                onChange={(ids) => setCodevId(ids[0] ?? "")}
                disabled={!canManage || loading}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label className={FIELD_LABEL_CLASS}>
                Sidekick Helpers{" "}
                <span className={OPTIONAL_MARK_CLASS}>(Optional)</span>
              </Label>
              <TaskAssigneePicker
                label="sidekick helper"
                multiple
                projectId={projectId}
                disabledIds={codevId ? [codevId] : []}
                value={sidekickIds}
                initialAssignees={assignees}
                onChange={setSidekickIds}
                disabled={!canManage || loading}
              />
            </div>
          </div>
          <TaskChecklistSection
            items={checklist}
            taskVariant={taskVariant}
            loading={loading}
            disabled={!canEditTask}
            onAdd={handleAddChecklistItem}
            onToggle={handleToggleChecklistItem}
            onHashChange={handleChecklistHashChange}
            onHashCommit={handleChecklistHashCommit}
            onDelete={handleDeleteChecklistItem}
          />
          <div className="flex flex-col gap-2">
            <Label className={FIELD_LABEL_CLASS}>Description</Label>
            {loading ? (
              <TaskPanelEditorSkeleton />
            ) : (
              <KanbanMarkdownEditor
                value={description}
                onChange={setDescription}
                disabled={!canEditTask}
              />
            )}
          </div>
          <TaskAttachmentsSection
            attachments={attachments}
            attaching={uploadingAttachment}
            loading={loading}
            disabled={!canEditTask || loading}
            error={attachmentError}
            onAttachFile={() => fileInputRef.current?.click()}
            onRemove={handleRemoveAttachment}
          />
            </>
          )}
          <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex shrink-0 flex-wrap items-center justify-end gap-[10px] bg-[color:var(--cb-panel-bg)] px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:-mx-7 sm:flex-nowrap sm:px-7 sm:pb-[22px]">
            {task && canManage ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={loading || Boolean(loadError)}
                className={cn(
                  ACTION_BUTTON_CLASS,
                  "w-[108px] border-[color:var(--cb-panel-danger-border)] bg-[color:var(--cb-panel-danger-bg)] px-3 text-[color:var(--cb-panel-danger-text)] hover:brightness-110",
                )}
              >
                Delete task
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className={cn(
                ACTION_BUTTON_CLASS,
                "w-[82px] border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-glass-hover)] px-3 text-[color:var(--cb-w75)] hover:bg-[color:var(--cb-glass-b)] hover:text-[color:var(--cb-white)]",
              )}
            >
              Cancel
            </button>
            {canAssignSelf ? (
              <button
                type="button"
                onClick={() => void handleAssignToSelf()}
                disabled={assigning || loading || Boolean(loadError)}
                aria-busy={assigning}
                className={cn(
                  ACTION_BUTTON_CLASS,
                  "w-[108px] border-transparent bg-[color:var(--cb-violet)] px-3 text-[color:var(--cb-on-action)] hover:bg-[color:var(--cb-violet-hover)]",
                )}
              >
                {assigning ? (
                  <>
                    <Loader2
                      aria-hidden="true"
                      className="mr-2 h-4 w-4 animate-spin"
                    />
                    Assigning...
                  </>
                ) : (
                  "Assign to me"
                )}
              </button>
            ) : null}
            {canEditTask ? (
              <button
                type="submit"
                disabled={
                  loading || Boolean(loadError) || assigning || movingColumn
                }
                className={cn(
                  ACTION_BUTTON_CLASS,
                  "min-w-[74px] border-transparent bg-[color:var(--cb-violet)] px-[15px] text-[color:var(--cb-on-action)] hover:bg-[color:var(--cb-violet-hover)]",
                )}
              >
                {task ? "Save" : "Create Task"}
              </button>
            ) : null}
          </div>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
