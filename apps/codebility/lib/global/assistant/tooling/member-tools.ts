import type { AssistantToolSet } from "@/lib/global/assistant/contracts";
import { buildNavigationTools } from "@/lib/global/assistant/navigation/open-page-tool";
import { buildPublicInfoTools } from "@/lib/global/assistant/public-tools";
import type { AssistantToolContext } from "@/lib/global/assistant/tooling/contracts";
import { buildReadTools } from "@/lib/global/assistant/tooling/read-tools";
import { createAssistantScope } from "@/lib/global/assistant/tooling/scope";
import { buildWriteTools } from "@/lib/global/assistant/tooling/write-tools";

export type MemberToolMode =
  | "full"
  | "read_only"
  | "preference_only"
  | "off";

export interface MemberToolOptions {
  toolMode?: MemberToolMode;
}

const WRITE_ONLY_TOOLS = new Set([
  "createTask",
  "updateTask",
  "moveTask",
  "addComment",
  "addChecklistItem",
  "toggleChecklistItem",
  "bulkApply",
  "executeProposal",
  "setPreferences",
]);

const PREFERENCE_TOOLS = new Set([
  "whoami",
  "getPreferences",
  "setPreferences",
]);

function selectTools(
  tools: AssistantToolSet,
  toolMode: MemberToolMode,
): AssistantToolSet {
  if (toolMode === "full") {
    return tools;
  }

  if (toolMode === "off") {
    return {};
  }

  const entries = Object.entries(tools);

  if (toolMode === "preference_only") {
    return Object.fromEntries(
      entries.filter(([name]) => PREFERENCE_TOOLS.has(name)),
    );
  }

  return Object.fromEntries(
    entries.filter(([name]) => !WRITE_ONLY_TOOLS.has(name)),
  );
}

export async function buildMemberTools(
  context: {
    identity: AssistantToolContext["identity"];
    conversationId: string;
    pathname?: string;
  },
  options: MemberToolOptions = {},
): Promise<AssistantToolSet> {
  const scope = await createAssistantScope(context.identity);
  const toolContext: AssistantToolContext = {
    identity: context.identity,
    scope,
    conversationId: context.conversationId,
    pathname: context.pathname,
  };

  const readTools = buildReadTools(toolContext);
  const writeTools = buildWriteTools(toolContext);
  const navigationTools = buildNavigationTools(toolContext);
  const publicInfoTools = buildPublicInfoTools();
  const allowed = new Set<string>([
    "whoami",
    "getPreferences",
    "setPreferences",
    "openPage",
    "presentLinks",
    "navigatePublicPage",
    "searchCodevs",
    "recommendCodevs",
    "searchCodebilityInfo",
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

  if (scope.hasFullAccess && scope.permissions.applicants) {
    allowed.add("listApplicants");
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

  const permitted = Object.fromEntries(
    Object.entries({
      ...readTools,
      ...writeTools,
      ...navigationTools,
      ...publicInfoTools,
    }).filter(([name]) => allowed.has(name)),
  ) as AssistantToolSet;

  return selectTools(permitted, options.toolMode ?? "full");
}
