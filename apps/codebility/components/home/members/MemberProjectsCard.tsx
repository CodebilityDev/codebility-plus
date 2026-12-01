import Link from "next/link";

import { Badge } from "@codevs/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@codevs/ui/card";

import type { MemberProjectLink } from "@/types/home/members/members";

function formatRole(value: string) {
  return value === "team_leader" ? "Team leader" : "Member";
}

export default function MemberProjectsCard({
  projects,
}: {
  projects: MemberProjectLink[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Projects</CardTitle>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Project membership is added or removed on the project page. Opening a
          project here keeps the task cleanup and confirmation flow in one
          place.
        </p>
      </CardHeader>
      <CardContent>
        {projects.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This member is not assigned to a project yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {projects.map((project) => (
              <li key={project.id}>
                <Link
                  href={"/home/projects/" + project.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 px-4 py-3 transition-colors hover:border-customBlue-300 hover:bg-gray-50 dark:border-gray-800 dark:hover:border-customBlue-700 dark:hover:bg-gray-800"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-gray-900 dark:text-white">
                      {project.name}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {project.status ?? "No project status"}
                    </span>
                  </span>
                  <Badge variant="outline">{formatRole(project.role)}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
