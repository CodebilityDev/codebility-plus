"use client";

import type { ReactNode } from "react";

import dynamic from "next/dynamic";

import { Card, CardContent } from "@codevs/ui/card";
import type { MemberProfile } from "@/types/home/members/members";

function EditorSkeleton() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5">
        <div className="h-6 w-32 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
        <div className="h-10 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
        <div className="h-24 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
        <div className="h-10 w-32 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
      </CardContent>
    </Card>
  );
}

const MemberProfileForm = dynamic(
  () =>
    import("@/components/home/members/MemberProfileForm").then(
      (module) => module.default,
    ),
  { ssr: false, loading: EditorSkeleton },
);

const MemberAccessCard = dynamic(
  () =>
    import("@/components/home/members/MemberAccessCard").then(
      (module) => module.default,
    ),
  { ssr: false, loading: EditorSkeleton },
);

export default function MemberDetailEditor({
  member,
  projects,
  audit,
}: {
  member: MemberProfile;
  projects: ReactNode;
  audit: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
      <div className="flex flex-col gap-6">
        <MemberProfileForm member={member} />
        {projects}
      </div>
      <div className="flex flex-col gap-6">
        <MemberAccessCard member={member} />
        {audit}
      </div>
    </div>
  );
}
