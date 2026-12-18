interface Announcement {
  id: string;
  title: string;
  description: string;
  author: string;
}

const mockAnnouncements: Announcement[] = [
  {
    id: "1",
    title: "Sprint 3 kickoff — Monday 10am",
    description:
      "Bring your Sprint 2 retro notes. Board link will be posted here.",
    author: "Posted by you · Today",
  },
  {
    id: "2",
    title: "New: Members page is live",
    description:
      "Browse the directory, see who's on which project, and say hi.",
    author: "Posted by you · Nov 18",
  },
];

export function AnnouncementsSection() {
  return (
    <div className="w-full">
      {/* Card wrapper — header inside the card */}
      <div
        className="flex flex-col gap-3 rounded-2xl border border-gray-200/60 bg-white p-4 dark:border-gray-800/60 dark:bg-[#0f0f12]"
        role="region"
        aria-labelledby="announcements-heading"
      >
        {/* Header inside the card */}
        <h2
          id="announcements-heading"
          className="text-base font-semibold text-gray-900 dark:text-white"
        >
          Announcements
        </h2>

        {/* Announcement list */}
        <ul className="space-y-2" role="list">
          {mockAnnouncements.map((item) => (
            <li
              key={item.id}
              className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3"
            >
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {item.description}
              </p>
              <p className="mt-2 text-[10px] text-gray-400 dark:text-neutral-500">
                {item.author}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
