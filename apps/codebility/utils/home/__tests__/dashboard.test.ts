/* eslint-disable codebility/route-scope */
import { describe, expect, it } from "vitest";

import {
  buildTaskHref,
  buildWelcomeSummary,
  deriveProjectBadge,
  formatAnnouncementMeta,
  formatProjectPeriod,
  formatProjectProgress,
  formatRelativeActivityTime,
  formatShortDate,
  formatTaskDueLabel,
  getActivityActionText,
  getAvatarColor,
  getInitials,
  isDoneColumn,
  normalizeTaskStatus,
  selectCurrentSprint,
  stripHtmlToText,
} from "@/utils/home/dashboard";

const NOW = new Date("2026-12-29T10:00:00.000Z");

describe("home project helpers", () => {
  it("derives project badges from codes, acronyms, and single words", () => {
    expect(deriveProjectBadge("Codebility Portal", "cbp")).toBe("CBP");
    expect(deriveProjectBadge("UI / UX", null)).toBe("UIUX");
    expect(deriveProjectBadge("Agenstly", null)).toBe("AGE");
    expect(deriveProjectBadge("", null)).toBe("PRJ");
  });

  it("formats project periods across days, months, years, and missing dates", () => {
    expect(formatProjectPeriod("2026-11-17T00:00:00Z", "2026-12-12T00:00:00Z")).toBe("Nov 17 – Dec 12");
    expect(formatProjectPeriod("2026-04-28T04:49:52Z", "2026-04-28T04:49:52Z")).toBe("Apr 28");
    expect(formatProjectPeriod("2025-12-28", "2026-01-05")).toBe("Dec 28, 2025 – Jan 5, 2026");
    expect(formatProjectPeriod(null, "2026-01-05")).toBe("Jan 5");
    expect(formatProjectPeriod(null, null)).toBe("");
  });

  it("computes bounded progress and subtitles", () => {
    expect(formatProjectProgress(2, 10)).toEqual({
      progress: 20,
      subtitle: "20% · 2 of 10 tasks done",
    });
    expect(formatProjectProgress(1, 1)).toEqual({
      progress: 100,
      subtitle: "100% · 1 of 1 task done",
    });
    expect(formatProjectProgress(9, 4)).toEqual({
      progress: 100,
      subtitle: "100% · 4 of 4 tasks done",
    });
    expect(formatProjectProgress(0, 0)).toEqual({
      progress: 0,
      subtitle: "No tasks yet",
    });
    expect(formatProjectProgress(0, 0, false)).toEqual({
      progress: 0,
      subtitle: "No board yet",
    });
  });

  it("picks the active sprint, otherwise the latest sprint", () => {
    const sprints = [
      { id: "old", start_at: "2025-01-01T00:00:00Z", end_at: "2025-01-10T00:00:00Z" },
      { id: "active", start_at: "2026-12-20T00:00:00Z", end_at: "2027-01-05T00:00:00Z" },
      { id: "latest", start_at: "2026-11-01T00:00:00Z", end_at: "2026-11-10T00:00:00Z" },
    ];

    expect(selectCurrentSprint(sprints, NOW)?.id).toBe("active");
    expect(
      selectCurrentSprint(
        sprints.filter((sprint) => sprint.id !== "active"),
        NOW,
      )?.id,
    ).toBe("latest");
    expect(selectCurrentSprint([], NOW)).toBeNull();
  });
});

describe("home task helpers", () => {
  it("normalizes task column names into labels and tones", () => {
    expect(normalizeTaskStatus("DONE")).toEqual({ label: "Done", tone: "done" });
    expect(normalizeTaskStatus("Completed")).toEqual({ label: "Done", tone: "done" });
    expect(normalizeTaskStatus("IN REVIEW")).toEqual({
      label: "In Review",
      tone: "review",
    });
    expect(normalizeTaskStatus("SHERWIN REVIEW")).toEqual({
      label: "In Review",
      tone: "review",
    });
    expect(normalizeTaskStatus("In Progress")).toEqual({
      label: "In Progress",
      tone: "todo",
    });
    expect(normalizeTaskStatus("Todo")).toEqual({ label: "To Do", tone: "todo" });
    expect(normalizeTaskStatus("Backlog")).toEqual({
      label: "Backlog",
      tone: "todo",
    });
    expect(normalizeTaskStatus("test")).toEqual({ label: "test", tone: "todo" });
    expect(normalizeTaskStatus(null)).toEqual({ label: "To Do", tone: "todo" });
    expect(isDoneColumn(" done ")).toBe(true);
    expect(isDoneColumn("DONE")).toBe(true);
    expect(isDoneColumn("In Review")).toBe(false);
  });

  it("formats due labels relative to today", () => {
    expect(formatTaskDueLabel("2026-12-27", NOW)).toBe("Overdue · Dec 27");
    expect(formatTaskDueLabel("2026-12-29", NOW)).toBe("Due today");
    expect(formatTaskDueLabel("2026-12-30", NOW)).toBe("Due tomorrow");
    expect(formatTaskDueLabel("2027-01-04", NOW)).toBe("Due Jan 4");
    expect(formatTaskDueLabel(null, NOW)).toBe("No due date");
  });

  it("builds task links for sprint boards or project board lists", () => {
    expect(buildTaskHref("p1", "s1")).toBe("/home/kanban/p1/s1");
    expect(buildTaskHref("p1", null)).toBe("/home/kanban/p1");
    expect(buildTaskHref(null, "s1")).toBeNull();
  });
});

describe("home activity helpers", () => {
  const columns = new Map([
    ["c1", "Backlog"],
    ["c2", "In Progress"],
    ["c3", "Done"],
  ]);

  it("builds readable activity sentences from event data", () => {
    expect(
      getActivityActionText(
        "assistant_task_moved",
        "Driver dashboard",
        { columnId: "c1" },
        { columnId: "c2" },
        columns,
      ),
    ).toBe('moved "Driver dashboard" from Backlog to In Progress');
    expect(
      getActivityActionText("task_moved", "Task", {}, { columnId: "c3" }, columns),
    ).toBe('moved "Task" to Done');
    expect(
      getActivityActionText("task_moved", "Task", { columnId: "c1" }, { columnId: "c1" }, columns),
    ).toBe('reordered "Task" in Backlog');
    expect(getActivityActionText("task_created", "New", null, null, columns)).toBe(
      'created "New"',
    );
    expect(getActivityActionText("task_updated", "Edit", null, null, columns)).toBe(
      'updated "Edit"',
    );
    expect(getActivityActionText("assistant_comment_added", "Talk", null, null, columns)).toBe(
      'commented on "Talk"',
    );
  });

  it("formats relative times and actor identity", () => {
    expect(formatRelativeActivityTime("2026-12-29T09:59:40Z", NOW)).toBe("Just now");
    expect(formatRelativeActivityTime("2026-12-29T09:45:00Z", NOW)).toBe("15m ago");
    expect(formatRelativeActivityTime("2026-12-29T07:00:00Z", NOW)).toBe("3h ago");
    expect(formatRelativeActivityTime("2026-12-28T07:00:00Z", NOW)).toBe("Yesterday");
    expect(formatRelativeActivityTime("2026-12-26T07:00:00Z", NOW)).toBe("3d ago");
    expect(formatRelativeActivityTime("2026-12-01T07:00:00Z", NOW)).toBe("Dec 1");
    expect(formatRelativeActivityTime(null, NOW)).toBe("");
    expect(getInitials("Kailah", "Laron")).toBe("KL");
    expect(getInitials("", null)).toBe("?");
    expect(getAvatarColor("actor-1")).toMatch(/^bg-/);
  });
});

describe("home announcement and summary helpers", () => {
  it("strips HTML, decodes entities, and truncates excerpts", () => {
    expect(
      stripHtmlToText("<h2>Hello&nbsp;<strong>world</strong></h2><p>A &amp; B</p>"),
    ).toBe("Hello world A & B");
    expect(stripHtmlToText("<p>One</p><script>alert(1)</script>")).toBe("One");
    expect(stripHtmlToText("<p>" + "word ".repeat(60) + "</p>", 50)).toMatch(/…$/);
    expect(stripHtmlToText(null)).toBe("");
  });

  it("formats announcement category and date metadata", () => {
    expect(formatAnnouncementMeta("whats-new", "2026-03-25T13:57:02Z")).toBe(
      "What's new · Mar 25",
    );
    expect(formatAnnouncementMeta("under-maintenance", null)).toBe("Maintenance");
    expect(formatAnnouncementMeta("custom-category", null)).toBe("Custom Category");
    expect(formatShortDate("2026-12-29T10:00:00Z")).toBe("Dec 29");
  });

  it("builds the welcome summary from real counts", () => {
    expect(
      buildWelcomeSummary({
        projectCount: 3,
        applicantsWaiting: 8,
        tasksDueSoon: 4,
      }),
    ).toBe(
      "You're part of 3 projects this week with 8 applicants waiting and 4 tasks due soon. Here's your week at a glance.",
    );
    expect(
      buildWelcomeSummary({
        projectCount: 1,
        applicantsWaiting: null,
        tasksDueSoon: 1,
      }),
    ).toBe(
      "You're part of 1 project this week with 1 task due soon. Here's your week at a glance.",
    );
    expect(
      buildWelcomeSummary({
        projectCount: 0,
        applicantsWaiting: 1,
        tasksDueSoon: 0,
      }),
    ).toBe(
      "You're getting started this week with 1 applicant waiting. Here's your week at a glance.",
    );
    expect(
      buildWelcomeSummary({
        projectCount: 2,
        applicantsWaiting: 0,
        tasksDueSoon: 0,
      }),
    ).toBe("You're part of 2 projects this week. Here's your week at a glance.");
  });
});
