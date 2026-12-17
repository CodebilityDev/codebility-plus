interface Task {
  id: string;
  title: string;
  project: string;
  projectColor: string;
  due: string;
  status: "To Do" | "In Review" | "Done";
}

const mockTasks: Task[] = [
  {
    id: "1",
    title: "Review 8 new applicants",
    project: "Hiring",
    projectColor: "text-cyan-400 bg-cyan-500/10",
    due: "Before Monday",
    status: "To Do",
  },
  {
    id: "2",
    title: "Sign off sprint retro board template",
    project: "UI/UX",
    projectColor: "text-purple-400 bg-purple-500/10",
    due: "From Hallen",
    status: "In Review",
  },
  {
    id: "3",
    title: "Mentor check-in: Pawmed AI interns",
    project: "Pawmed AI",
    projectColor: "text-pink-400 bg-pink-500/10",
    due: "Dec 14",
    status: "To Do",
  },
  {
    id: "4",
    title: "Publish Members page announcement",
    project: "Codebility Portal",
    projectColor: "text-blue-400 bg-blue-500/10",
    due: "Done Nov 18",
    status: "Done",
  },
];

const statusColors: Record<Task["status"], string> = {
  "To Do": "bg-blue-500/15 text-blue-400",
  "In Review": "bg-yellow-500/15 text-yellow-400",
  Done: "bg-green-500/15 text-green-400",
};

export function MyTasksSection() {
  return (
    <div className="flex h-full flex-col">
      {/* Section title */}
      <h2
        id="my-tasks-heading"
        className="mb-3 text-base font-semibold text-gray-900 dark:text-white"
      >
        My tasks
      </h2>

      {/* Task list inside a card — h-full to match Team Activity height */}
      <ul
        className="flex h-full flex-col space-y-2 rounded-2xl border border-gray-200/60 bg-white p-4 dark:border-gray-800/60 dark:bg-[#0f0f12]"
        role="list"
        aria-labelledby="my-tasks-heading"
      >
        {mockTasks.map((task) => (
          <li
            key={task.id}
            className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3 last:border-b-0 last:pb-0 dark:border-gray-800/60"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                {task.title}
              </p>
              <p className="mt-1 flex items-center gap-2 text-[11px]">
                <span
                  className={`rounded-full px-2 py-0.5 font-medium ${task.projectColor}`}
                >
                  {task.project}
                </span>
                <span className="text-gray-500 dark:text-gray-400">
                  {task.due}
                </span>
              </p>
            </div>

            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusColors[task.status]}`}
              aria-label={`Status: ${task.status}`}
            >
              {task.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
