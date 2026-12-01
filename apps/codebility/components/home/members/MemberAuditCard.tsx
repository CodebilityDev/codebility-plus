import { Card, CardContent, CardHeader, CardTitle } from "@codevs/ui/card";

import type { MemberAuditEntry } from "@/types/home/members/members";

const ACTION_LABELS: Record<string, string> = {
  profile_update: "Profile updated",
  role_change: "Role changed",
  status_change: "Status changed",
  project_member_remove: "Removed from project",
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  });
}

export default function MemberAuditCard({
  entries,
}: {
  entries: MemberAuditEntry[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Recent admin activity</CardTitle>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          The latest ten changes made from the member management tools.
        </p>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            No admin changes recorded yet.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800"
              >
                <p className="font-medium text-gray-900 dark:text-white">
                  {ACTION_LABELS[entry.action] ?? entry.action}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {entry.actorName ?? "Admin"} · {formatDate(entry.createdAt)}
                </p>
                {entry.reason ? (
                  <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                    {entry.reason}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
