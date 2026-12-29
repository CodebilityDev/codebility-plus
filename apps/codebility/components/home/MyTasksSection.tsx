import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, ListChecks } from "lucide-react";

import { Card } from "@codevs/ui/card";

import { TaskRowsSkeleton } from "@/components/home/DashboardSkeletons";
import pathsConfig from "@/constants/global/paths";
import { getCurrentCodev } from "@/lib/global/current-codev";
import { getHomeTasks } from "@/lib/home/dashboard-cached";
import type { HomeTaskItem, TaskStatusTone } from "@/types/home/dashboard";

const STATUS_CLASSES: Record<TaskStatusTone, string> = {
  todo: "bg-blue-500/15 text-blue-400",
  review: "bg-yellow-500/15 text-yellow-400",
  done: "bg-green-500/15 text-green-400",
};

const PROJECT_CHIP_COLORS = [
  "text-cyan-400 bg-cyan-500/10",
  "text-purple-400 bg-purple-500/10",
  "text-pink-400 bg-pink-500/10",
  "text-blue-400 bg-blue-500/10",
];

function projectChipColor(projectId: string | null): string {
  let hash = 0;
  for (const character of projectId ?? "project") {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return PROJECT_CHIP_COLORS[hash % PROJECT_CHIP_COLORS.length] ?? "";
}

export function MyTasksSection() {
  return (
    <div
      className="flex flex-col"
      role="region"
      aria-labelledby="my-tasks-heading"
    >
      <h2
        id="my-tasks-heading"
        className="mb-3 text-base font-semibold text-gray-900 dark:text-white"
      >
        My tasks
      </h2>

      <Card className="flex flex-col rounded-2xl border-gray-200/60 bg-white p-4 shadow-none has-[.home-tasks-empty]:flex-1 dark:border-gray-800/60 dark:bg-[#0f0f12]">
        <Suspense fallback={<TaskRowsSkeleton />}>
          <TaskList />
        </Suspense>
      </Card>
    </div>
  );
}

async function TaskList() {
  const currentUser = await getCurrentCodev();
  const tasks = currentUser ? await getHomeTasks(currentUser.id) : [];

  if (tasks.length === 0) {
    return <EmptyTasks />;
  }

  return (
    <ul
      className="flex flex-col space-y-2"
      role="list"
      aria-labelledby="my-tasks-heading"
    >
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} />
      ))}
    </ul>
  );
}

function EmptyTasks() {
  return (
    <div className="home-tasks-empty relative flex min-h-[220px] flex-1 flex-col items-center justify-center overflow-hidden rounded-xl px-4 py-8 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(151,71,255,0.12),transparent_70%)]"
      />
      <div className="relative flex max-w-sm flex-col items-center">
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-purple-500/10 text-purple-600 ring-1 ring-purple-500/20 dark:text-purple-300">
          <ListChecks className="h-5 w-5" aria-hidden="true" />
        </span>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
          No tasks assigned yet
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          Once you&apos;re assigned work, it will show up here with its due date
          and status.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link
            href={pathsConfig.app.kanban}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#9747ff] px-4 text-xs font-medium text-white transition-colors hover:bg-[#8435ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0f0f12]"
          >
            Open Kanban
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            href={pathsConfig.app.projects}
            className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-4 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300 dark:hover:bg-white/[0.06]"
          >
            View projects
          </Link>
        </div>
      </div>
    </div>
  );
}

function TaskRow({ task }: { task: HomeTaskItem }) {
  return (
    <li className="flex items-start gap-3 border-b border-gray-100 pb-3 last:border-b-0 last:pb-0 dark:border-gray-800/60">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
          {task.href ? (
            <Link
              href={task.href}
              className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
            >
              {task.title}
            </Link>
          ) : (
            task.title
          )}
        </p>
        <p className="mt-1 flex items-center gap-2 text-[11px]">
          <span
            className={`rounded-full px-2 py-0.5 font-medium ${projectChipColor(task.projectId)}`}
          >
            {task.projectName}
          </span>
          <span className="text-gray-500 dark:text-gray-400">
            {task.dueLabel}
          </span>
        </p>
      </div>

      <span
        className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_CLASSES[task.statusTone]}`}
        aria-label={`Status: ${task.statusLabel}`}
      >
        {task.statusLabel}
      </span>
    </li>
  );
}
