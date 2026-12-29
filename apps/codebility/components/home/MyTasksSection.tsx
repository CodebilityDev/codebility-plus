import { Suspense } from "react";
import Link from "next/link";

import { Card } from "@codevs/ui/card";

import { TaskRowsSkeleton } from "@/components/home/DashboardSkeletons";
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

      <Card className="rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]">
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
    return (
      <p className="py-2 text-sm text-gray-500 dark:text-gray-400">
        No tasks assigned to you yet.
      </p>
    );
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
