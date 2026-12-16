import LeftSidebarClient from "@/components/home/LeftSidebarClient";

interface SidebarLink {
  route: string;
  label: string;
  imgURL: string;
  permission: string;
}

interface SidebarSection {
  id: string;
  title: string;
  links: SidebarLink[];
}

const mockSidebarData: SidebarSection[] = [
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
        imgURL: "", // gamitin ang Lucide Archive icon
        permission: "applicants",
      },
      {
        route: "/home/projects",
        label: "Projects",
        imgURL: "", // gamitin ang Lucide Folder icon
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
