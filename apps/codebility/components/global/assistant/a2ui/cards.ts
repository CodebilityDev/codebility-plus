import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import type { ProcessableMessagePayload } from "@a2ui/web_core";

import { A2UI_LINK_ACTION } from "@/components/global/assistant/a2ui/links";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";

export interface AssistantA2UIProfile {
  id?: string;
  name: string;
  role: string;
  imageUrl?: string | null;
  href: string;
  skills?: string[];
  available?: boolean;
  reason?: string;
}

export interface AssistantA2UIKnowledge {
  question: string;
  answer: string;
  sources: { label: string; href: string }[];
  person?: AssistantA2UIProfile | null;
}

type Component = Record<string, unknown>;

function action(href: string): Component {
  return {
    event: {
      name: A2UI_LINK_ACTION,
      context: { href },
    },
  };
}

function safeHref(href: string): string | null {
  const target = resolveAssistantLinkHref(href);
  return target?.href ?? null;
}

function profileComponents(
  prefix: string,
  profile: AssistantA2UIProfile,
): Component[] {
  const href = safeHref(profile.href);
  if (!href) return [];

  const ids = {
    card: prefix + "Card",
    content: prefix + "Content",
    header: prefix + "Header",
    avatar: prefix + "Avatar",
    info: prefix + "Info",
    name: prefix + "Name",
    role: prefix + "Role",
    skills: prefix + "Skills",
    reason: prefix + "Reason",
    available: prefix + "Available",
    button: prefix + "Button",
    buttonLabel: prefix + "ButtonLabel",
  };

  const components: Component[] = [];
  const infoChildren: string[] = [ids.name, ids.role];

  if (profile.imageUrl) {
    components.push({
      id: ids.avatar,
      component: "Image",
      url: profile.imageUrl,
      description: profile.name,
      variant: "avatar",
    });
  }

  if (profile.skills && profile.skills.length > 0) {
    infoChildren.push(ids.skills);
  }

  if (profile.available) {
    infoChildren.push(ids.available);
  }

  components.push(
    { id: ids.name, component: "Text", text: profile.name },
    { id: ids.role, component: "Text", text: profile.role, variant: "caption" },
  );

  if (profile.skills && profile.skills.length > 0) {
    components.push({
      id: ids.skills,
      component: "Text",
      text: profile.skills.slice(0, 4).join(" · "),
      variant: "caption",
    });
  }

  if (profile.available) {
    components.push({
      id: ids.available,
      component: "Text",
      text: "Available now",
      variant: "caption",
    });
  }

  if (profile.reason) {
    infoChildren.push(ids.reason);
    components.push({
      id: ids.reason,
      component: "Text",
      text: profile.reason,
      variant: "caption",
    });
  }

  if (profile.imageUrl) {
    components.push({
      id: ids.header,
      component: "Row",
      children: [ids.avatar, ids.info],
    });
  } else {
    components.push({
      id: ids.header,
      component: "Column",
      children: [ids.info],
    });
  }

  components.push(
    { id: ids.info, component: "Column", children: infoChildren },
    {
      id: ids.button,
      component: "Button",
      variant: "primary",
      child: ids.buttonLabel,
      action: action(href),
    },
    { id: ids.buttonLabel, component: "Text", text: "View profile" },
    {
      id: ids.card,
      component: "Card",
      child: ids.content,
    },
    {
      id: ids.content,
      component: "Column",
      children: [ids.header, ids.button],
    },
  );

  return components;
}

function knowledgeComponents(knowledge: AssistantA2UIKnowledge): Component[] {
  const prefix = "knowledge";
  const ids = {
    card: prefix + "Card",
    content: prefix + "Content",
    question: prefix + "Question",
    answer: prefix + "Answer",
    sources: prefix + "Sources",
    sourceButton: prefix + "Source",
    sourceLabel: prefix + "SourceLabel",
  };

  const components: Component[] = [
    { id: ids.question, component: "Text", text: knowledge.question },
    { id: ids.answer, component: "Text", text: knowledge.answer },
  ];

  const validSources = knowledge.sources
    .map((source) => ({ ...source, href: safeHref(source.href) }))
    .filter((source): source is { label: string; href: string } =>
      Boolean(source.href),
    );

  const sourceButtons: string[] = [];

  validSources.slice(0, 3).forEach((source, index) => {
    const buttonId = ids.sourceButton + index;
    const labelId = ids.sourceLabel + index;
    sourceButtons.push(buttonId);
    components.push(
      {
        id: buttonId,
        component: "Button",
        variant: "borderless",
        child: labelId,
        action: action(source.href),
      },
      { id: labelId, component: "Text", text: source.label, variant: "caption" },
    );
  });

  if (sourceButtons.length > 0) {
    components.push({
      id: ids.sources,
      component: "Row",
      children: sourceButtons,
    });
  }

  components.push(
    { id: ids.card, component: "Card", child: ids.content },
    {
      id: ids.content,
      component: "Column",
      children: [ids.question, ids.answer, ...(sourceButtons.length > 0 ? [ids.sources] : [])],
    },
  );

  return components;
}

function surface(
  surfaceId: string,
  components: Component[],
): ProcessableMessagePayload {
  return [
    {
      version: "1.0",
      createSurface: {
        surfaceId,
        catalogId: basicCatalog.id,
        components,
      },
    },
  ] as ProcessableMessagePayload;
}

export function buildProfileSurfaceMessages(
  surfaceId: string,
  profiles: AssistantA2UIProfile[],
): ProcessableMessagePayload {
  const components: Component[] = [];
  const cardIds: string[] = [];

  profiles.slice(0, 5).forEach((profile, index) => {
    const prefix = "profile" + index;
    const cardComponents = profileComponents(prefix, profile);
    if (cardComponents.length === 0) return;

    cardIds.push(prefix + "Card");
    components.push(...cardComponents);
  });

  components.unshift({
    id: "root",
    component: "Column",
    children: cardIds,
  });

  return surface(surfaceId, components);
}

export function buildKnowledgeSurfaceMessages(
  surfaceId: string,
  knowledge: AssistantA2UIKnowledge,
): ProcessableMessagePayload {
  const components: Component[] = [];
  const cardIds: string[] = ["knowledgeCard"];
  const knowledgeParts = knowledgeComponents(knowledge);

  components.push(...knowledgeParts);

  if (knowledge.person) {
    const personPrefix = "knowledgePerson";
    const personParts = profileComponents(personPrefix, knowledge.person);
    if (personParts.length > 0) {
      cardIds.push(personPrefix + "Card");
      components.push(...personParts);
    }
  }

  components.unshift({
    id: "root",
    component: "Column",
    children: cardIds,
  });

  return surface(surfaceId, components);
}
