import { Avatar, AvatarFallback, AvatarImage } from "@codevs/ui/avatar";
import { Badge } from "@codevs/ui/badge";
import { Card, CardContent } from "@codevs/ui/card";

import type { MemberProfile } from "@/types/home/members/members";

function formatDate(value: string | null) {
  if (!value) return "Not recorded";

  return new Date(value).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

export default function MemberProfileHeader({
  member,
}: {
  member: MemberProfile;
}) {
  const initials =
    member.firstName.charAt(0).toUpperCase() +
    member.lastName.charAt(0).toUpperCase();

  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className="h-16 w-16">
            <AvatarImage
              src={member.imageUrl ?? undefined}
              alt={member.firstName + " " + member.lastName}
            />
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-gray-900 dark:text-white">
              {member.firstName} {member.lastName}
            </p>
            <p className="truncate text-sm text-gray-500 dark:text-gray-400">
              {member.email}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant={member.isActive ? "secondary" : "outline"}>
                {member.isActive ? "Active" : "Inactive"}
              </Badge>
              <Badge variant="outline">
                {member.roleName ?? "No system role"}
              </Badge>
              {member.displayPosition ? (
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {member.displayPosition}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">
              Points
            </dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
              {member.points.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">
              Active tasks
            </dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
              {member.activeTaskCount}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">
              Done tasks
            </dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
              {member.doneTaskCount}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">
              Projects
            </dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
              {member.projects.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-gray-500">
              Joined
            </dt>
            <dd className="mt-1 text-sm font-medium text-gray-900 dark:text-white">
              {formatDate(member.dateJoined)}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}