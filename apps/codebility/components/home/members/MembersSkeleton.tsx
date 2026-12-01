export default function MembersSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="h-24 animate-pulse rounded-xl bg-gray-200 dark:bg-gray-800" />
      <div className="h-12 animate-pulse rounded-xl bg-gray-200 dark:bg-gray-800" />
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="h-20 animate-pulse rounded-xl bg-gray-200 dark:bg-gray-800"
        />
      ))}
    </div>
  );
}
