import MembersSkeleton from "@/components/home/members/MembersSkeleton";

export default function MemberDetailSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="h-28 animate-pulse rounded-xl bg-gray-200 dark:bg-gray-800" />
      <MembersSkeleton />
    </div>
  );
}
