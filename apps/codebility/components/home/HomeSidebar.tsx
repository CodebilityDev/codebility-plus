import LeftSidebarClient from "@/components/home/LeftSidebarClient";
import type { Sidebar } from "@/types/home/home";

// Static mock data — no data fetching (UI placeholders only)
const mockSidebarData: Sidebar[] = [
  {
    id: "main-menu",
    title: "Main Menu",
    links: [
      {
        route: "/home",
        label: "Home",
        imgURL: "/assets/svgs/home.svg",
      },
      {
        route: "/home/kanban",
        label: "Kanban",
        imgURL: "/assets/svgs/kanban.svg",
      },
      {
        route: "/home/tasks",
        label: "My Tasks",
        imgURL: "/assets/svgs/tasks.svg",
      },
      {
        route: "/home/inbox",
        label: "Inbox",
        imgURL: "/assets/svgs/inbox.svg",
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
      },
      {
        route: "/home/projects",
        label: "Projects",
        imgURL: "/assets/svgs/projects.svg",
      },
      {
        route: "/home/members",
        label: "Members",
        imgURL: "/assets/svgs/members.svg",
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
      },
    ],
  },
];

export default function HomeSidebar() {
  return <LeftSidebarClient sidebarData={mockSidebarData} />;
}
