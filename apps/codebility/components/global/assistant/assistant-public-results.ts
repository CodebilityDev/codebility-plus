import type {
  AssistantA2UIKnowledge,
  AssistantA2UIProfile,
} from "@/components/global/assistant/a2ui/cards";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function outputData(output: unknown): Record<string, unknown> | null {
  if (!isRecord(output)) return null;
  if (isRecord(output.data)) return output.data;
  return output;
}

function readProfile(value: unknown): AssistantA2UIProfile | null {
  if (!isRecord(value)) return null;

  const name = typeof value.name === "string" ? value.name.trim() : "";
  const role = typeof value.role === "string" ? value.role.trim() : "";
  const href = typeof value.href === "string" ? value.href.trim() : "";

  if (!name || !role || !href) return null;

  const target = resolveAssistantLinkHref(href);
  if (target?.kind !== "internal") return null;

  return {
    id: typeof value.id === "string" ? value.id : undefined,
    name,
    role,
    imageUrl: typeof value.imageUrl === "string" ? value.imageUrl : null,
    href: target.href,
    skills: Array.isArray(value.skills)
      ? value.skills.filter((skill): skill is string => typeof skill === "string").slice(0, 5)
      : [],
    available: value.available === true,
    reason: typeof value.reason === "string" ? value.reason : undefined,
  };
}

function readProfiles(value: unknown): AssistantA2UIProfile[] {
  if (!Array.isArray(value)) return [];

  return value
    .map(readProfile)
    .filter((profile): profile is AssistantA2UIProfile => Boolean(profile))
    .slice(0, 5);
}

export function readCodevSearchOutput(output: unknown): AssistantA2UIProfile[] {
  const data = outputData(output);
  return data ? readProfiles(data.profiles) : [];
}

export function readRecommendationOutput(output: unknown): AssistantA2UIProfile[] {
  const data = outputData(output);
  return data ? readProfiles(data.recommendations) : [];
}

export function readKnowledgeOutput(output: unknown): AssistantA2UIKnowledge | null {
  const data = outputData(output);
  if (!data) return null;

  const answer = typeof data.answer === "string" ? data.answer.trim() : "";
  const question = typeof data.question === "string" ? data.question.trim() : "";
  if (!answer) return null;

  const sources = Array.isArray(data.sources)
    ? data.sources
        .map((source) => {
          if (!isRecord(source)) return null;
          const label = typeof source.label === "string" ? source.label.trim() : "";
          const href = typeof source.href === "string" ? source.href.trim() : "";
          if (!label || !href) return null;

          const target = resolveAssistantLinkHref(href);
          return target ? { label, href: target.href } : null;
        })
        .filter((source): source is { label: string; href: string } => Boolean(source))
        .slice(0, 4)
    : [];

  const person = readProfile(data.person);

  return {
    question: question || "Codebility",
    answer,
    sources,
    person,
  };
}
