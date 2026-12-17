interface Activity {
  id: string;
  actor: string;
  action: string;
  time: string;
  initials: string;
  avatarColor: string;
}

const mockActivity: Activity[] = [
  {
    id: "1",
    actor: "Kailah Laron",
    action: 'moved "Driver dashboard empty states" to In Progress',
    time: "2h ago · Rent-A-Driver SG",
    initials: "KL",
    avatarColor: "bg-purple-600",
  },
  {
    id: "2",
    actor: "Hallen Corpuz",
    action: 'moved "Member dashboard layout" to Review',
    time: "Yesterday · Codebility Portal",
    initials: "HC",
    avatarColor: "bg-blue-600",
  },
  {
    id: "3",
    actor: "Jeff Somera",
    action: 'opened a PR: "Task filters"',
    time: "Yesterday · Pawmed AI",
    initials: "JS",
    avatarColor: "bg-pink-600",
  },
  {
    id: "4",
    actor: "Cloud Nine Baptista",
    action: "joined the UI / UX sprint",
    time: "Nov 19 · UI / UX",
    initials: "CN",
    avatarColor: "bg-cyan-600",
  },
];

export function TeamActivitySection() {
  return (
    <div className="flex h-full flex-col">
      {/* Card wrapper — header inside the card, h-full to match My Tasks height */}
      <div
        className="flex h-full flex-col rounded-2xl border border-gray-200/60 bg-white p-4 dark:border-gray-800/60 dark:bg-[#0f0f12]"
        role="region"
        aria-labelledby="team-activity-heading"
      >
        {/* Header inside the card */}
        <div className="mb-3">
          <h2
            id="team-activity-heading"
            className="text-base font-semibold text-gray-900 dark:text-white"
          >
            Team activity
          </h2>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            From your projects
          </p>
        </div>

        {/* Activity feed */}
        <ul className="space-y-3" role="list">
          {mockActivity.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-3 border-b border-gray-100 pb-3 last:border-b-0 last:pb-0 dark:border-gray-800/60"
            >
              <div
                aria-hidden
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white ${item.avatarColor}`}
              >
                {item.initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-gray-700 dark:text-gray-300">
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {item.actor}
                  </span>{" "}
                  {item.action}
                </p>
                <p className="mt-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                  {item.time}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
