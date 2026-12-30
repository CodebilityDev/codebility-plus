import { describe, expect, it } from "vitest";

import {
  getMobilePageTitle,
  isKanbanBoardDetailPath,
  normalizeMobilePath,
} from "@/utils/home/mobile-navigation";

describe("normalizeMobilePath", () => {
  it("strips trailing slashes and keeps the root", () => {
    expect(normalizeMobilePath("/home/kanban/")).toBe("/home/kanban");
    expect(normalizeMobilePath("/home/kanban///")).toBe("/home/kanban");
    expect(normalizeMobilePath("/home")).toBe("/home");
    expect(normalizeMobilePath("/")).toBe("/");
    expect(normalizeMobilePath("")).toBe("/");
  });
});

describe("getMobilePageTitle", () => {
  it.each([
    ["/home", "Home"],
    ["/home/", "Home"],
    ["/home/kanban", "Kanban"],
    ["/home/kanban/", "Kanban"],
    ["/home/kanban/project-1/sprint-1", "Codebility Board"],
    ["/home/kanban/project-1/sprint-1/", "Codebility Board"],
    ["/home/kanban/project-1/sprint-1/tasks/42", "Codebility Board"],
    ["/home/applicants", "Applicants"],
    ["/home/projects", "Projects"],
    ["/home/members", "Members"],
    ["/home/account-settings", "Account settings"],
    ["/home/kanban/project-1", "Codebility"],
    ["/home/unknown", "Codebility"],
    ["/", "Codebility"],
  ])("maps %s to %s", (pathname, expected) => {
    expect(getMobilePageTitle(pathname)).toBe(expected);
  });
});

describe("isKanbanBoardDetailPath", () => {
  it.each([
    "/home/kanban/project-1/sprint-1",
    "/home/kanban/project-1/sprint-1/",
    "/home/kanban/project-1/sprint-1/task/CBP-1",
  ])("detects a board detail route for %s", (pathname) => {
    expect(isKanbanBoardDetailPath(pathname)).toBe(true);
  });

  it.each([
    "/",
    "/home",
    "/home/kanban",
    "/home/kanban/",
    "/home/kanban/project-1",
    "/home/applicants",
    "/home/projects/project-1",
    "/home/kanban//sprint-1",
    "/home/other/project-1/sprint-1",
    "/other/kanban/project-1/sprint-1",
  ])("rejects a non-board route for %s", (pathname) => {
    expect(isKanbanBoardDetailPath(pathname)).toBe(false);
  });
});
