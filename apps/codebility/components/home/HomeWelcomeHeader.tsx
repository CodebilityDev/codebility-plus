import H1 from "@/components/global/layout/H1";
import { getCurrentCodev } from "@/lib/global/current-codev";
import { getAccess } from "@/lib/global/permissions";
import { getHomeWelcomeStats } from "@/lib/home/dashboard-cached";
import { buildWelcomeSummary } from "@/utils/home/dashboard";

export default async function HomeWelcomeHeader() {
  const [currentUser, access] = await Promise.all([
    getCurrentCodev(),
    getAccess(),
  ]);
  const canViewApplicants =
    access.permissions.applicants || access.hasFullAccess;
  const stats = currentUser
    ? await getHomeWelcomeStats(currentUser.id, canViewApplicants)
    : null;
  const summary = stats
    ? buildWelcomeSummary(stats)
    : "Here's your week at a glance.";

  return (
    <div>
      <H1 className="mb-1 text-2xl font-bold tracking-tight">
        Welcome back{currentUser?.first_name ? `, ${currentUser.first_name}` : ""}
      </H1>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        {summary}
      </p>
    </div>
  );
}
