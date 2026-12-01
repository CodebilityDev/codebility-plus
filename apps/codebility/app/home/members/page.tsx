import { Suspense } from "react";

import { notFound } from "next/navigation";

import H1 from "@/components/global/layout/H1";
import MemberFilters from "@/components/home/members/MemberFilters";
import MemberList from "@/components/home/members/MemberList";
import MembersSkeleton from "@/components/home/members/MembersSkeleton";
import { getAccess } from "@/lib/global/permissions";
import { getMembersPage } from "@/lib/home/members/members";
import type {
  MemberListFilters,
  MemberStatusFilter,
} from "@/types/home/members/members";

interface MembersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function readParam(
  value: string | string[] | undefined,
  fallback: string,
): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

function parseFilters(
  params: Record<string, string | string[] | undefined>,
): MemberListFilters {
  const statusValue = readParam(params.status, "active");
  const status: MemberStatusFilter =
    statusValue === "inactive" || statusValue === "all"
      ? statusValue
      : "active";
  const roleValue = Number.parseInt(readParam(params.role, ""), 10);
  const pageValue = Number.parseInt(readParam(params.page, "1"), 10);
  const projectId = readParam(params.project, "");

  return {
    q: readParam(params.q, "").slice(0, 100),
    status,
    roleId: Number.isFinite(roleValue) ? roleValue : null,
    projectId: projectId.length > 0 ? projectId : null,
    page: Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1,
  };
}

async function MembersContent({ searchParams }: MembersPageProps) {
  const { roleId, hasFullAccess } = await getAccess();

  if (!hasFullAccess || roleId !== 1) notFound();

  const filters = parseFilters(await searchParams);
  const data = await getMembersPage(filters);

  return (
    <div className="flex flex-col gap-5">
      <MemberFilters
        filters={data.filters}
        roles={data.roles}
        projects={data.projects}
      />
      <MemberList data={data} />
    </div>
  );
}

export default function MembersPage({ searchParams }: MembersPageProps) {
  return (
    <div className="mx-auto w-full max-w-screen-xl px-4 py-6">
      <H1>Members</H1>
      <p className="mb-6 max-w-2xl text-sm text-gray-600 dark:text-gray-400">
        View member profiles, assign roles, manage active status, and open a
        member&apos;s projects.
      </p>
      <Suspense fallback={<MembersSkeleton />}>
        <MembersContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}