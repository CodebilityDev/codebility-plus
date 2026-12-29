import { Suspense } from "react";

import { Card } from "@codevs/ui/card";

import { AnnouncementBlocksSkeleton } from "@/components/home/DashboardSkeletons";
import { getHomeAnnouncements } from "@/lib/home/dashboard-cached";
import type { HomeAnnouncementItem } from "@/types/home/dashboard";
import { formatAnnouncementMeta } from "@/utils/home/dashboard";

export function AnnouncementsSection() {
  return (
    <Card
      className="flex flex-col gap-3 rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]"
      role="region"
      aria-labelledby="announcements-heading"
    >
      <h2
        id="announcements-heading"
        className="text-base font-semibold text-gray-900 dark:text-white"
      >
        Announcements
      </h2>

      <Suspense fallback={<AnnouncementBlocksSkeleton />}>
        <AnnouncementList />
      </Suspense>
    </Card>
  );
}

async function AnnouncementList() {
  const announcements = await getHomeAnnouncements();

  if (announcements.length === 0) {
    return (
      <p className="py-2 text-sm text-gray-500 dark:text-gray-400">
        No announcements yet.
      </p>
    );
  }

  return (
    <ul className="space-y-2" role="list">
      {announcements.map((item) => (
        <AnnouncementRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

function AnnouncementRow({ item }: { item: HomeAnnouncementItem }) {
  return (
    <li className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
        {item.title}
      </h3>
      {item.description ? (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {item.description}
        </p>
      ) : null}
      <p className="mt-2 text-[10px] text-gray-400 dark:text-neutral-500">
        {formatAnnouncementMeta(item.category, item.updatedAt)}
      </p>
    </li>
  );
}
