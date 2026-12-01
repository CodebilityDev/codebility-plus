import MembersSkeleton from "@/components/home/members/MembersSkeleton";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-screen-xl px-4 py-6">
      <div className="mb-6 h-8 w-52 animate-pulse rounded bg-gray-200 dark:bg-gray-800" />
      <MembersSkeleton />
    </div>
  );
}
