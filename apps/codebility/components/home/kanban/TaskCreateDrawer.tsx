"use client";

import type { ChangeEvent, FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

import { getAssigneesByIds } from "@/actions/home/kanban/assignees";
import {
  addTaskChecklistItem,
  deleteTaskChecklistItem,
  getTaskChecklist,
  updateTaskChecklistItem,
} from "@/actions/home/kanban/checklist";
import { getTaskSkillCategories } from "@/actions/home/kanban/skill-categories";
import {
  deleteTaskAttachment,
  getTaskAttachments,
  uploadTaskAttachment,
} from "@/actions/home/kanban/task-assets";
import { getTaskDetail } from "@/actions/home/kanban/tasks";
import { Button } from "@/components/global/ui/button";
import KanbanMarkdownEditor from "@/components/home/kanban/KanbanMarkdownEditor";
import KanbanTaskDetailCard from "@/components/home/kanban/KanbanTaskDetailCard";
import TaskAssigneePicker from "@/components/home/kanban/TaskAssigneePicker";
import TaskAttachmentsSection from "@/components/home/kanban/TaskAttachmentsSection";
import TaskChecklistSection from "@/components/home/kanban/TaskChecklistSection";
import type {
  ChecklistActionResult,
  DrawerChecklistItem,
} from "@/components/home/kanban/TaskChecklistSection";
import {
  DIFFICULTY_LEVELS,
  DIFFICULTY_POINTS,
  PRIORITY_LEVELS,
  TASK_TYPES,
} from "@/constants/home/kanban/kanban";
import { useModal } from "@/hooks/global/use-modal";
import { useAssigneeCandidates } from "@/hooks/home/kanban/use-assignee-candidates";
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
  TaskVariant,
} from "@/types/home/kanban/kanban";
import {
  isHtmlDescription,
  legacyHtmlToMarkdown,
} from "@/utils/home/kanban/task-description";

import { Button as IconButton } from "@codevs/ui/button";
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
import { Loader2, X } from "lucide-react";

type DrawerViewMode = "edit" | "card";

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

function descriptionToDraft(value: string | null | undefined): string {
  if (!value) return "";
  return isHtmlDescription(value) ? legacyHtmlToMarkdown(value) : value;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

let skillCategoryCache: { rows: SkillCategoryOption[]; at: number } | null =
  null;
const SKILL_CATEGORY_TTL_MS = 5 * 60 * 1000;

const taskDetailCache = new Map<string, KanbanTask>();

function getCachedTaskDetail(
  taskId: string,
  task: KanbanTask | undefined,
): KanbanTask | null {
  const cached = taskDetailCache.get(taskId);

  if (!cached) return null;

  if (
    task?.updatedAt &&
    cached.updatedAt &&
    Date.parse(task.updatedAt) > Date.parse(cached.updatedAt)
  ) {
    taskDetailCache.delete(taskId);
    return null;
  }

  return cached;
}

export default function TaskCreateDrawer({
  canManage,
}: {
  canManage: boolean;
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
  const resolvedColumnId = task ? task.columnId : columnId;
  const columnName = useKanbanStore((state) =>
    resolvedColumnId ? state.columnsById[resolvedColumnId]?.name : undefined,
  );
  const { candidates: assigneeCandidates } = useAssigneeCandidates(
    "",
    projectId,
  );

  const [cachedDetail] = useState<KanbanTask | null>(() =>
    taskId ? getCachedTaskDetail(taskId, task) : null,
  );
  const [title, setTitle] = useState(
    () => (cachedDetail ?? task)?.title ?? "",
  );
  const [priority, setPriority] = useState(
    () => (cachedDetail ?? task)?.priority ?? "",
  );
  const [difficulty, setDifficulty] = useState(
    () => (cachedDetail ?? task)?.difficulty ?? "",
  );
  const [type, setType] = useState(() => (cachedDetail ?? task)?.type ?? "");
  const [skillCategoryId, setSkillCategoryId] = useState(
    () => (cachedDetail ?? task)?.skillCategoryId ?? "",
  );
  const [deadline, setDeadline] = useState(() =>
    toDateInput((cachedDetail ?? task)?.deadline ?? null),
  );
  const [codevId, setCodevId] = useState(
    () => (cachedDetail ?? task)?.codevId ?? "",
  );
  const [sidekickIds, setSidekickIds] = useState<string[]>(
    () => (cachedDetail ?? task)?.sidekickIds ?? [],
  );
  const [taskVariant, setTaskVariant] = useState<TaskVariant>(
    () => (cachedDetail ?? task)?.taskVariant ?? "regular",
  );
  const [prLink, setPrLink] = useState(
    () => (cachedDetail ?? task)?.prLink ?? "",
  );
  const [description, setDescription] = useState(() =>
    descriptionToDraft((cachedDetail ?? task)?.description),
  );
  const [skillCategories, setSkillCategories] = useState<SkillCategoryOption[]>(
    () => skillCategoryCache?.rows ?? [],
  );
  const [loading, setLoading] = useState(
    () => Boolean(taskId) && !cachedDetail,
  );
  const [error, setError] = useState<string | null>(null);
  const [viewState, setViewState] = useState<{
    key: string;
    mode: DrawerViewMode;
  }>(() => ({ key: taskId ?? "new", mode: "edit" }));
  const [checklist, setChecklist] = useState<KanbanChecklistItem[]>([]);
  const [checklistLoading, setChecklistLoading] = useState(Boolean(taskId));
  const [checklistLoadError, setChecklistLoadError] = useState<string | null>(
    null,
  );
  const persistedHashesRef = useRef<Record<string, string>>({});
  const [attachments, setAttachments] = useState<KanbanAttachmentItem[]>([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(
    Boolean(taskId),
  );
  const [attachmentsLoadError, setAttachmentsLoadError] = useState<
    string | null
  >(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [resolvedAssignees, setResolvedAssignees] = useState<
    Record<string, AssigneeOption>
  >({});

  const viewKey = taskId ?? "new";
  const viewMode = viewState.key === viewKey ? viewState.mode : "edit";
  const memberIds = Array.from(
    new Set([codevId, ...sidekickIds].filter(Boolean)),
  );
  const candidateById = new Map(
    assigneeCandidates.map((candidate) => [candidate.id, candidate]),
  );
  const missingMemberIds = memberIds.filter(
    (id) => !candidateById.has(id) && !resolvedAssignees[id],
  );
  const missingMemberIdsKey = missingMemberIds.join(",");

  useEffect(() => {
    if (
      skillCategoryCache &&
      Date.now() - skillCategoryCache.at < SKILL_CATEGORY_TTL_MS
    ) {
      return;
    }

    let active = true;

    getTaskSkillCategories()
      .then((rows) => {
        if (!active) return;
        skillCategoryCache = { rows, at: Date.now() };
        setSkillCategories(rows);
      })
      .catch(() => {
        if (active) {
          setSkillCategories([]);
          setError("Could not load skill categories. Reopen the drawer to try again.");
        }
      });

    return () => {
      active = false;
    };
  }, [taskId]);

  useEffect(() => {
    if (!taskId || cachedDetail) return;

    let active = true;

    getTaskDetail(taskId)
      .then((row) => {
        if (!active) return;

        if (row) taskDetailCache.set(taskId, row);

        if (row) {
          setTitle(row.title);
          setPriority(row.priority ?? "");
          setDifficulty(row.difficulty ?? "");
          setType(row.type ?? "");
          setSkillCategoryId(row.skillCategoryId ?? "");
          setDeadline(toDateInput(row.deadline));
          setCodevId(row.codevId ?? "");
          setSidekickIds(row.sidekickIds);
          setTaskVariant(row.taskVariant);
          setPrLink(row.prLink ?? "");
          setDescription(descriptionToDraft(row.description));
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [taskId, cachedDetail]);

  useEffect(() => {
    if (!taskId) return;

    let active = true;

    setChecklistLoading(true);
    setChecklistLoadError(null);
    setChecklist([]);

    getTaskChecklist(taskId)
      .then((items) => {
        if (!active) return;

        setChecklist(items);

        const hashes: Record<string, string> = {};

        for (const item of items) {
          hashes[item.id] = (item.commitHash ?? "").trim();
        }

        persistedHashesRef.current = hashes;
      })
      .catch(() => {
        if (active) {
          setChecklistLoadError(
            "Could not load the checklist. Reopen the drawer to try again.",
          );
        }
      })
      .finally(() => {
        if (active) setChecklistLoading(false);
      });

    return () => {
      active = false;
    };
  }, [taskId]);

  useEffect(() => {
    if (!taskId) return;

    let active = true;

    setAttachmentsLoading(true);
    setAttachmentsLoadError(null);
    setAttachments([]);

    getTaskAttachments(taskId)
      .then((items) => {
        if (active) setAttachments(items);
      })
      .catch(() => {
        if (active) {
          setAttachmentsLoadError(
            "Could not load attachments. Reopen the drawer to try again.",
          );
        }
      })
      .finally(() => {
        if (active) setAttachmentsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [taskId]);

  useEffect(() => {
    if (!projectId || !missingMemberIdsKey) return;

    let active = true;

    getAssigneesByIds(missingMemberIdsKey.split(","), projectId)
      .then((rows) => {
        if (!active || rows.length === 0) return;

        setResolvedAssignees((previous) => {
          const next = { ...previous };

          for (const row of rows) next[row.id] = row;

          return next;
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [missingMemberIdsKey, projectId]);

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
      prLink:
        taskVariant === "developer" && trimmedPrLink ? trimmedPrLink : null,
    };

    if (task) {
      void api.updateTask(task.id, fields);
      taskDetailCache.delete(task.id);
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

    onOpen("deleteWarningModal", undefined, undefined, () => {
      void api.deleteTask(taskId);
    });
  }

  if (!resolvedColumnId || !projectId || !canManage) return null;

  const skillCategoryName =
    skillCategories.find((category) => category.id === skillCategoryId)?.name ??
    null;
  const labels = Array.from(
    new Set(
      [
        skillCategoryName,
        ...(task?.labels ?? []),
        ...(cachedDetail?.labels ?? []),
      ].filter((label): label is string => Boolean(label)),
    ),
  );
  const members = memberIds.map((id) => {
    const person = candidateById.get(id) ?? resolvedAssignees[id];

    if (!person) {
      return { id, name: "Unassigned", role: null, imageUrl: null };
    }

    const name = `${person.firstName} ${person.lastName}`.trim();
    const displayName =
      name.length > 0
        ? name
        : person.username && person.username.length > 0
          ? person.username
          : "Unassigned";

    return {
      id,
      name: displayName,
      role: person.displayPosition,
      imageUrl: person.imageUrl,
    };
  });
  const showCard = Boolean(task) && viewMode === "card";

  return (
    <Drawer
      direction="right"
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DrawerContent side="right" className="h-full p-0">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          aria-label="Upload attachments"
          disabled={loading || uploadingAttachment}
          onChange={(event) => void handleAttachmentFiles(event)}
        />
        <DrawerHeader className="!flex shrink-0 flex-row items-start justify-between gap-4 border-b px-6 py-5 text-left">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <DrawerTitle className="text-xl font-bold">
                {task ? "Edit Task" : "Add New Task"}
              </DrawerTitle>
              {loading ? (
                <span
                  role="status"
                  aria-live="polite"
                  aria-label="Loading task"
                >
                  <Loader2
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin text-muted-foreground"
                  />
                </span>
              ) : null}
            </div>
            <DrawerDescription className="mt-2 rounded-md bg-customBlue-50 px-3 py-2 text-sm text-customBlue-700 dark:bg-customBlue-500/10 dark:text-customBlue-100">
              {task
                ? `Editing: ${task.title}`
                : `Adding to: ${columnName ?? "this column"}`}
            </DrawerDescription>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {task ? (
              <div
                role="group"
                aria-label="Task view"
                className="flex items-center gap-1 rounded-md border border-gray-200 p-1 dark:border-gray-700"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === "card" ? "default" : "ghost"}
                  className="h-7 w-auto px-2 text-xs lg:text-xs"
                  aria-pressed={viewMode === "card"}
                  onClick={() =>
                    setViewState({ key: viewKey, mode: "card" })
                  }
                >
                  Task card
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={viewMode === "edit" ? "default" : "ghost"}
                  className="h-7 w-auto px-2 text-xs lg:text-xs"
                  aria-pressed={viewMode === "edit"}
                  onClick={() =>
                    setViewState({ key: viewKey, mode: "edit" })
                  }
                >
                  Edit task
                </Button>
              </div>
            ) : null}
            <DrawerClose asChild>
              <IconButton
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close"
                className="h-8 w-8 shrink-0 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </IconButton>
            </DrawerClose>
          </div>
        </DrawerHeader>
        {showCard && task ? (
          <div
            aria-busy={loading}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5"
          >
            <KanbanTaskDetailCard
              title={title}
              description={description}
              labels={labels}
              skillCategoryName={skillCategoryName}
              deadline={deadline || null}
              taskVariant={taskVariant}
              members={members}
              checklist={checklist}
              attachments={attachments}
              onAttachFile={() => fileInputRef.current?.click()}
              attaching={uploadingAttachment}
              attachDisabled={loading}
            />
            {attachmentsLoading ? (
              <p
                role="status"
                className="flex items-center gap-2 text-sm text-muted-foreground"
              >
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                Loading attachments...
              </p>
            ) : null}
            {attachmentsLoadError ? (
              <p role="alert" className="text-sm text-destructive">
                {attachmentsLoadError}
              </p>
            ) : null}
            {attachmentError ? (
              <p role="alert" className="text-sm text-destructive">
                {attachmentError}
              </p>
            ) : null}
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            aria-busy={loading}
            className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5"
          >
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="task-title">
                  Task Title <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="task-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Enter task title"
                  disabled={loading}
                  autoFocus
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-points">Points (Based on Difficulty)</Label>
                <Input
                  id="task-points"
                  value={difficulty ? String(DIFFICULTY_POINTS[difficulty] ?? 0) : "0"}
                  readOnly
                  disabled
                  placeholder="0"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-priority">
                  Priority <span className="text-destructive">*</span>
                </Label>
                <Select value={priority} onValueChange={setPriority} disabled={loading}>
                  <SelectTrigger id="task-priority">
                    <SelectValue placeholder="Select priority" />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITY_LEVELS.map((level) => (
                      <SelectItem key={level} value={level}>
                        {capitalize(level)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-difficulty">
                  Difficulty <span className="text-destructive">*</span>
                </Label>
                <Select value={difficulty} onValueChange={setDifficulty} disabled={loading}>
                  <SelectTrigger id="task-difficulty">
                    <SelectValue placeholder="Select difficulty" />
                  </SelectTrigger>
                  <SelectContent>
                    {DIFFICULTY_LEVELS.map((level) => (
                      <SelectItem key={level} value={level}>
                        {capitalize(level)} - {DIFFICULTY_POINTS[level]} pts
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-type">
                  Task Type <span className="text-destructive">*</span>
                </Label>
                <Select value={type} onValueChange={setType} disabled={loading}>
                  <SelectTrigger id="task-type">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_TYPES.map((taskType) => (
                      <SelectItem key={taskType} value={taskType}>
                        {capitalize(taskType.toLowerCase())}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-skill-category">
                  Skill Category <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={skillCategoryId}
                  onValueChange={setSkillCategoryId}
                  disabled={loading}
                >
                  <SelectTrigger id="task-skill-category">
                    <SelectValue placeholder="Select skill category" />
                  </SelectTrigger>
                  <SelectContent>
                    {skillCategories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-deadline">Deadline</Label>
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
                  disabled={loading}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="task-variant">Task Variant</Label>
                <Select
                  value={taskVariant}
                  onValueChange={(value) =>
                    setTaskVariant(value === "developer" ? "developer" : "regular")
                  }
                  disabled={loading}
                >
                  <SelectTrigger id="task-variant">
                    <SelectValue placeholder="Select variant" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="regular">Regular</SelectItem>
                    <SelectItem value="developer">Developer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {taskVariant === "developer" ? (
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="task-pr-link">
                    PR Link{" "}
                    <span className="text-xs text-muted-foreground">
                      (Optional)
                    </span>
                  </Label>
                  <Input
                    id="task-pr-link"
                    type="url"
                    value={prLink}
                    onChange={(event) => setPrLink(event.target.value)}
                    placeholder="https://github.com/org/repo/pull/123"
                    disabled={loading}
                  />
                  <p className="text-xs text-muted-foreground">
                    Must be a valid http(s) URL.
                  </p>
                </div>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label>
                  Primary Assignee{" "}
                  <span className="text-xs text-muted-foreground">
                    (Optional)
                  </span>
                </Label>
                <TaskAssigneePicker
                  label="primary assignee"
                  multiple={false}
                  projectId={projectId}
                  disabledIds={sidekickIds}
                  value={codevId ? [codevId] : []}
                  onChange={(ids) => setCodevId(ids[0] ?? "")}
                  disabled={loading}
                />
              </div>
              <div className="space-y-2">
                <Label>
                  Sidekick Helpers{" "}
                  <span className="text-xs text-muted-foreground">
                    (Optional)
                  </span>
                </Label>
                <TaskAssigneePicker
                  label="sidekick helper"
                  multiple
                  projectId={projectId}
                  disabledIds={codevId ? [codevId] : []}
                  value={sidekickIds}
                  onChange={setSidekickIds}
                  disabled={loading}
                />
              </div>
            </div>
            <TaskChecklistSection
              items={checklist}
              taskVariant={taskVariant}
              loading={checklistLoading}
              disabled={loading}
              loadError={checklistLoadError}
              onAdd={handleAddChecklistItem}
              onToggle={handleToggleChecklistItem}
              onHashChange={handleChecklistHashChange}
              onHashCommit={handleChecklistHashCommit}
              onDelete={handleDeleteChecklistItem}
            />
            <div className="space-y-2">
              <Label>Description</Label>
              <KanbanMarkdownEditor
                value={description}
                onChange={setDescription}
                disabled={loading}
              />
            </div>
            <TaskAttachmentsSection
              attachments={attachments}
              attaching={uploadingAttachment}
              loading={attachmentsLoading}
              disabled={loading}
              loadError={attachmentsLoadError}
              error={attachmentError}
              onAttachFile={() => fileInputRef.current?.click()}
              onRemove={handleRemoveAttachment}
            />
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              {task ? (
                <Button
                  type="button"
                  variant="destructive"
                  className="w-auto"
                  onClick={handleDelete}
                  disabled={loading}
                >
                  Delete task
                </Button>
              ) : null}
              <Button
                type="button"
                variant="hollow"
                className="w-auto"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="w-auto"
                disabled={loading}
              >
                {task ? "Save" : "Create Task"}
              </Button>
            </div>
          </form>
        )}
      </DrawerContent>
    </Drawer>
  );
}
