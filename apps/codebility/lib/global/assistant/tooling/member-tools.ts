import type { AssistantToolSet } from "@/lib/global/assistant/contracts";
import type {
  AssistantToolContext,
} from "@/lib/global/assistant/tooling/contracts";
import { buildReadTools } from "@/lib/global/assistant/tooling/read-tools";
import { buildWriteTools } from "@/lib/global/assistant/tooling/write-tools";
import { createAssistantScope } from "@/lib/global/assistant/tooling/scope";

export async function buildMemberTools(context: {
  identity: AssistantToolContext["identity"];
  conversationId: string;
  pathname?: string;
}): Promise<AssistantToolSet> {
  const scope = await createAssistantScope(context.identity);
  const toolContext: AssistantToolContext = {
    identity: context.identity,
    scope,
    conversationId: context.conversationId,
    pathname: context.pathname,
  };

  const readTools = buildReadTools(toolContext);
  const writeTools = buildWriteTools(toolContext);
  const allowed = new Set<string>([
    "whoami",
    "getPreferences",
    "setPreferences",
  ]);

  if (scope.permissions.projects || scope.permissions.kanban) {
    allowed.add("listProjects");
    allowed.add("getProjectContext");
    allowed.add("listSprints");
    allowed.add("getActivity");
  }

  if (scope.permissions.kanban) {
    allowed.add("getBoard");
    allowed.add("searchTasks");
    allowed.add("getMyWork");
    allowed.add("getTask");
  }

  if (scope.permissions.kanban) {
    allowed.add("createTask");
    allowed.add("updateTask");
    allowed.add("moveTask");
    allowed.add("addComment");
    allowed.add("addChecklistItem");
    allowed.add("toggleChecklistItem");
    allowed.add("bulkApply");
    allowed.add("executeProposal");
  }

  return Object.fromEntries(
    Object.entries({ ...readTools, ...writeTools }).filter(([name]) =>
      allowed.has(name),
    ),
  );
}
