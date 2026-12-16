import LeftSidebarClient from "@/components/home/LeftSidebarClient";
import type { Sidebar } from "@/types/home/home";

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
];

export default function HomeSidebar() {
  return <LeftSidebarClient sidebarData={mockSidebarData} />;
}
