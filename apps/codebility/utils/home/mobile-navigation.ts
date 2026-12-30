export const normalizeMobilePath = (pathname: string) => {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
};

export const isKanbanBoardDetailPath = (pathname: string) => {
  const segments = normalizeMobilePath(pathname).split("/").filter(Boolean);
  return (
    segments[0] === "home" &&
    segments[1] === "kanban" &&
    segments.length >= 4
  );
};

export const getMobilePageTitle = (pathname: string) => {
  const path = normalizeMobilePath(pathname);

  if (path === "/home") return "Home";
  if (path === "/home/kanban") return "Kanban";
  if (isKanbanBoardDetailPath(path)) return "Codebility Board";
  if (path.startsWith("/home/kanban/")) return "Sprints";
  if (path === "/home/applicants") return "Applicants";
  if (path === "/home/projects") return "Projects";
  if (path === "/home/members") return "Members";
  if (path === "/home/account-settings") return "Account settings";
  return "Codebility";
};
