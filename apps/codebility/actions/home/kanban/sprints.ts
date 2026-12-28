"use server";
import { authorize } from "@/lib/global/authorize";

import { updateTag } from "next/cache";
import { ensureBoardForSprint } from "@/actions/home/kanban/board";
import { CACHE_TAGS, kanbanSprintsTag } from "@/lib/global/cache-tags";
import { requireProjectAccess } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import { z } from "zod";

const createSprintInput = z
  .object({
    projectId: z.string().min(1),
    name: z.string().trim().min(1),
    startAt: z.string().min(1),
    endAt: z.string().min(1),
  })
  .refine((input) => input.endAt >= input.startAt, {
    message: "End date must be on or after the start date.",
    path: ["endAt"],
  });

export async function createSprint(input: {
  projectId: string;
  name: string;
  startAt: string;
  endAt: string;
}): Promise<{ sprintId: string }> {
  const { projectId, name, startAt, endAt } = createSprintInput.parse(input);

  await authorize("kanban");
  await requireProjectAccess(projectId, "team_leader");

  const supabase = await createClientServerComponent();

  const { data: sprint, error } = await supabase
    .from("kanban_sprints")
    .insert({
      project_id: projectId,
      name,
      start_at: startAt,
      end_at: endAt,
      board_id: null,
    })
    .select("id")
    .single();

  if (error) throw error;

  await ensureBoardForSprint(sprint.id);

  updateTag(kanbanSprintsTag(projectId));
  updateTag(CACHE_TAGS.kanbanProjects);

  return { sprintId: sprint.id };
}