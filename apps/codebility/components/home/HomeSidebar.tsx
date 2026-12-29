import { getCurrentCodev } from "@/lib/global/current-codev";
import { readHomeAccess } from "@/lib/home/proxy-access";
import { getCachedSidebarData } from "@/lib/home/sidebar-cached";

import LeftSidebarClient from "@/components/home/LeftSidebarClient";

export default async function HomeSidebar() {
  const [currentUser, access] = await Promise.all([
    getCurrentCodev(),
    readHomeAccess(),
  ]);
  const sidebarData = await getCachedSidebarData(access);

  return (
    <LeftSidebarClient
      sidebarData={sidebarData}
      currentUser={currentUser}
      roleName={access?.roleName ?? null}
    />
  );
}
