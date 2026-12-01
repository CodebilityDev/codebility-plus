import { Suspense } from "react";

import Link from "next/link";
import { notFound } from "next/navigation";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
} from "@codevs/ui/breadcrumb";

import H1 from "@/components/global/layout/H1";
import MemberAuditCard from "@/components/home/members/MemberAuditCard";
import MemberDetailEditor from "@/components/home/members/MemberDetailEditor";
import MemberDetailSkeleton from "@/components/home/members/MemberDetailSkeleton";
import MemberProfileHeader from "@/components/home/members/MemberProfileHeader";
import MemberProjectsCard from "@/components/home/members/MemberProjectsCard";
import pathsConfig from "@/constants/global/paths";
import { getAccess } from "@/lib/global/permissions";
import { getMemberDetail } from "@/lib/home/members/members";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface MemberDetailPageProps {
  params: Promise<{ id: string }>;
}

async function MemberDetailContent({ params }: MemberDetailPageProps) {
  const { roleId, hasFullAccess } = await getAccess();

  if (!hasFullAccess || roleId !== 1) notFound();

  const { id } = await params;

  if (!UUID_PATTERN.test(id)) notFound();

  const member = await getMemberDetail(id);

  if (!member) notFound();

  return (
    <>
      <H1>
        {member.firstName} {member.lastName}
      </H1>
      <div className="flex flex-col gap-6">
        <MemberProfileHeader member={member} />
        <MemberDetailEditor
          member={member}
          projects={<MemberProjectsCard projects={member.projects} />}
          audit={<MemberAuditCard entries={member.audit} />}
        />
      </div>
    </>
  );
}

export default function MemberDetailPage({ params }: MemberDetailPageProps) {
  return (
    <div className="mx-auto w-full max-w-screen-xl px-4 py-6">
      <Breadcrumb className="mb-3">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={pathsConfig.app.members}>Members</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <Suspense fallback={<MemberDetailSkeleton />}>
        <MemberDetailContent params={params} />
      </Suspense>
    </div>
  );
}