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
        imgURL: "",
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
        imgURL: "/assets/svgs/icon-kanban.svg",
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
        imgURL: "",
        permission: "applicants",
      },
      {
        route: "/home/projects",
        label: "Projects",
        imgURL: "/assets/svgs/icon-projects.svg",
        permission: "projects",
      },
      {
        route: "/home/members",
        label: "Members",
        imgURL: "",
        permission: "orgchart",
      },
    ],
  },
];

export default function HomeSidebar() {
  return <LeftSidebarClient sidebarData={mockSidebarData} />;
}
