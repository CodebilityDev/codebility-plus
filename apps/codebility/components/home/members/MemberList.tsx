import Link from "next/link";

import { Avatar, AvatarFallback, AvatarImage } from "@codevs/ui/avatar";
import { Badge } from "@codevs/ui/badge";

import EmptyState from "@/components/global/feedback/EmptyState";
import type {
  MemberListItem,
  MemberListPage,
} from "@/types/home/members/members";
import { buildMembersHref } from "@/utils/home/members/members";

function MemberRow({ member }: { member: MemberListItem }) {
  const initials =
    member.firstName.charAt(0).toUpperCase() +
    member.lastName.charAt(0).toUpperCase();

  return (
    <Link
      href={"/home/members/" + member.id}
      className="grid grid-cols-1 gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:border-customBlue-300 hover:bg-gray-50 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_8rem_7rem] sm:items-center dark:border-gray-800 dark:bg-gray-900 dark:hover:border-customBlue-700 dark:hover:bg-gray-800/70"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar className="h-10 w-10 shrink-0">
          <AvatarImage
            src={member.imageUrl ?? undefined}
            alt={member.firstName + " " + member.lastName}
          />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-medium text-gray-900 dark:text-white">
            {member.firstName} {member.lastName}
          </p>
          <p className="truncate text-sm text-gray-500 dark:text-gray-400">
            {member.email}
          </p>
        </div>
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm text-gray-700 dark:text-gray-300">
          {member.displayPosition ?? "No display position"}
        </p>
        <p className="truncate text-xs text-gray-500 dark:text-gray-400">
          {member.roleName ?? "No role"}
        </p>
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400">
        {member.projectCount} project{member.projectCount === 1 ? "" : "s"}
        <span className="block text-xs text-gray-500 dark:text-gray-500">
          {member.points.toLocaleString()} pts
        </span>
      </div>
      <div className="flex items-center gap-2 sm:justify-end">
        <Badge variant={member.isActive ? "secondary" : "outline"}>
          {member.isActive ? "Active" : "Inactive"}
        </Badge>
      </div>
    </Link>
  );
}

export default function MemberList({ data }: { data: MemberListPage }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2 text-sm text-gray-600 dark:text-gray-400">
        <span>{data.counts.active} active</span>
        <span aria-hidden="true">/</span>
        <span>{data.counts.inactive} inactive</span>
        <span aria-hidden="true">/</span>
        <span>{data.counts.all} matching members</span>
      </div>

      {data.members.length === 0 ? (
        <EmptyState
          title="No members found"
          description="Try clearing the search or changing the status, role, or project filter."
        />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_8rem_7rem] px-4 text-xs font-medium uppercase tracking-wide text-gray-500 sm:grid dark:text-gray-400">
            <span>Member</span>
            <span>Role / position</span>
            <span>Projects</span>
            <span className="text-right">Status</span>
          </div>
          {data.members.map((member) => (
            <MemberRow key={member.id} member={member} />
          ))}
        </div>
      )}

      <nav
        aria-label="Member pagination"
        className="flex items-center justify-between gap-4 border-t border-gray-200 pt-4 text-sm dark:border-gray-800"
      >
        <p className="text-gray-500 dark:text-gray-400">
          {data.total === 0
            ? "No results"
            : "Showing " +
              ((data.page - 1) * data.pageSize + 1) +
              " to " +
              Math.min(data.page * data.pageSize, data.total) +
              " of " +
              data.total}
        </p>
        <div className="flex gap-2">
          {data.page > 1 ? (
            <Link
              href={buildMembersHref(data.filters, data.page - 1)}
              className="rounded-md border border-gray-200 px-3 py-2 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
            >
              Previous
            </Link>
          ) : null}
          {data.page < data.totalPages ? (
            <Link
              href={buildMembersHref(data.filters, data.page + 1)}
              className="rounded-md border border-gray-200 px-3 py-2 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
            >
              Next
            </Link>
          ) : null}
        </div>
      </nav>
    </div>
  );
}