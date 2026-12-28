export type ProjectStatusBucket = "in_progress" | "pending" | "completed";

export interface ProjectStatusMeta {
  bucket: ProjectStatusBucket;
  label: string;
  className: string;
}

export const PROJECT_STATUS_LABELS: Record<ProjectStatusBucket, string> = {
  in_progress: "In progress",
  pending: "Pending",
  completed: "Completed",
};

export const PROJECT_STATUS_ORDER: Record<ProjectStatusBucket, number> = {
  in_progress: 0,
  pending: 1,
  completed: 2,
};

const NEUTRAL_CLASS =
  "border-gray-200 bg-gray-50 text-gray-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-300";
const STATUS_CLASSES: Record<ProjectStatusBucket, string> = {
  in_progress:
    "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-200",
  pending: NEUTRAL_CLASS,
  completed:
    "border-green-200 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-500/15 dark:text-green-300",
};

export function getProjectStatusMeta(status: string | null): ProjectStatusMeta {
  const label = status?.trim();
  if (!label) {
    return {
      bucket: "pending",
      label: PROJECT_STATUS_LABELS.pending,
      className: STATUS_CLASSES.pending,
    };
  }

  const normalized = label.toLowerCase().replace(/[\s_-]+/g, "");

  if (normalized === "inprogress" || normalized === "active") {
    return {
      bucket: "in_progress",
      label: PROJECT_STATUS_LABELS.in_progress,
      className: STATUS_CLASSES.in_progress,
    };
  }

  if (normalized === "completed" || normalized === "done") {
    return {
      bucket: "completed",
      label: PROJECT_STATUS_LABELS.completed,
      className: STATUS_CLASSES.completed,
    };
  }

  if (normalized === "pending") {
    return {
      bucket: "pending",
      label: PROJECT_STATUS_LABELS.pending,
      className: STATUS_CLASSES.pending,
    };
  }

  return { bucket: "pending", label, className: NEUTRAL_CLASS };
}

export function getProjectStatusCounts(
  projects: { status: string | null }[],
): Record<ProjectStatusBucket, number> {
  const counts: Record<ProjectStatusBucket, number> = {
    in_progress: 0,
    pending: 0,
    completed: 0,
  };

  for (const project of projects) {
    counts[getProjectStatusMeta(project.status).bucket] += 1;
  }

  return counts;
}
