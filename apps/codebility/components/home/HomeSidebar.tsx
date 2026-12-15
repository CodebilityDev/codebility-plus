import LeftSidebarClient from "@/components/home/LeftSidebarClient";
import type { Sidebar } from "@/types/home/home";

// Static mock data — no data fetching (UI placeholders only)
const mockSidebarData: Sidebar[] = [
  {
    id: "menu",
    title: "Menu",
    links: [
      {
        route: "/home",
        label: "Home",
        imgURL: "/assets/svgs/home.svg",
        permission: "dashboard",
      },
    ],
  },
  {
    id: "work",
    title: "Work",
    links: [
      {
        route: "/home/kanban",
        label: "Kanban",
        imgURL: "/assets/svgs/kanban.svg",
        permission: "kanban",
      },
    ],
  },
  {
    id: "management",
    title: "Management",
    links: [
      {
        route: "/home/applicants",
        label: "Applicants",
        imgURL: "/assets/svgs/applicants.svg",
        permission: "applicants",
      },
      {
        route: "/home/projects",
        label: "Projects",
        imgURL: "/assets/svgs/projects.svg",
        permission: "projects",
      },
      {
        route: "/home/members",
        label: "Members",
        imgURL: "/assets/svgs/members.svg",
        permission: "orgchart",
      },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    links: [
      {
        route: "/home/settings",
        label: "Settings",
        imgURL: "/assets/svgs/settings.svg",
        permission: "settings",
      },
    ],
  },
];

export default function HomeSidebar() {
  return <LeftSidebarClient sidebarData={mockSidebarData} />;
}
