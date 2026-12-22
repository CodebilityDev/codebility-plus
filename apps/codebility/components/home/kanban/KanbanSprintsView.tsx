"use client";

import Link from "next/link";

import H1 from "@/components/global/layout/H1";
import pathsConfig from "@/constants/global/paths";
import { useModal } from "@/hooks/global/use-modal";
import type { SprintListItem } from "@/types/home/kanban/kanban";

import KanbanSprintsTable from "./KanbanSprintsTable";
import { SprintsSummaryStrip } from "./SprintSummaryStrip";
import SprintCreateDrawer from "./SprintCreateDrawer";

interface KanbanSprintsViewProps {
  projectId?: string;
  projectTitle?: string;
}

const PLACEHOLDER_SPRINTS = [
  {
    id: "side-sprint",
    name: "Side Sprint",
    startAt: "2026-11-02",
    endAt: "2026-11-13",
    hasBoard: true,
  },
  {
    id: "main-sprint",
    name: "Main Sprint",
    startAt: "2026-11-16",
    endAt: "2026-12-18",
    hasBoard: true,
  },
] as SprintListItem[];

export function KanbanSprintsView({
  projectId = "codebility-portal",
  projectTitle = "Codebility Portal",
}: KanbanSprintsViewProps) {
  const { onOpen } = useModal();

  return (
    <div className="mx-auto flex w-full max-w-[var(--cb-container-max)] flex-col gap-[var(--cb-space-24)] px-[var(--cb-space-24)] pt-[var(--cb-space-24)] pb-[var(--cb-space-48)] sm:px-[var(--cb-space-32)] lg:px-[var(--cb-space-40)]">
      <header className="flex flex-col gap-[var(--cb-space-12)]">
        <nav
          aria-label="Breadcrumb"
          className="text-[12px] text-[color:var(--cb-text-muted)]"
        >
          <Link
            href={pathsConfig.app.kanban}
            className="rounded-[var(--cb-radius-8)] transition-colors hover:text-[color:var(--cb-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
          >
            Kanban
          </Link>
          <span className="mx-[var(--cb-space-8)]" aria-hidden>
            /
          </span>
          <span className="text-[color:var(--cb-text-secondary)]">
            {projectTitle}
          </span>
        </nav>

        <div className="flex flex-col justify-between gap-[var(--cb-space-16)] sm:flex-row sm:items-center">
          <div className="flex flex-col gap-[var(--cb-space-8)]">
            <H1 className="text-[32px] font-bold leading-tight tracking-[-0.025em] text-[color:var(--cb-text)] sm:text-[40px]">
              {projectTitle}
            </H1>
            <p className="text-[14px] leading-[1.5] text-[color:var(--cb-text-muted)]">
              Sprints for {projectTitle} — each one runs on its own board;
              create a new sprint when scope is set.
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpen("sprintCreateDrawer", { projectId, canCreate: true })
            }
            className="inline-flex h-[var(--cb-size-40)] shrink-0 items-center justify-center rounded-[var(--cb-radius-12)] bg-[color:var(--cb-primary)] px-[var(--cb-space-20)] text-[14px] font-semibold text-[color:var(--cb-text-on-action)] transition-colors duration-[var(--cb-motion-duration)] hover:bg-[color:var(--cb-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-bg)] motion-reduce:transition-none"
          >
            New sprint
          </button>
        </div>
      </header>

      <SprintsSummaryStrip />
      <KanbanSprintsTable projectId={projectId} sprints={PLACEHOLDER_SPRINTS} />
      <SprintCreateDrawer />
    </div>
  );
}