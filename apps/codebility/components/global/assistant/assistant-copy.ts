export type AssistantVariant = "public" | "member";

export interface AssistantSuggestion {
  label: string;
  prompt: string;
  inputPrefix?: string;
}

export interface AssistantCopy {
  greeting: string;
  suggestions: AssistantSuggestion[];
}

const publicSuggestions: AssistantSuggestion[] = [
  { label: "Services", prompt: "What services does Codebility offer?" },
  { label: "FAQ", prompt: "What should I know before working with Codebility?" },
  { label: "CoDevs", prompt: "How are CoDevs vetted and matched to a project?" },
  { label: "Book a meeting", prompt: "Book me a meeting with Codebility." },
];

const memberSuggestions: AssistantSuggestion[] = [
  { label: "My tasks", prompt: "My tasks" },
  { label: "Due today", prompt: "Due today" },
  { label: "Overdue", prompt: "Overdue" },
  { label: "My projects", prompt: "My projects" },
  { label: "Recent activity", prompt: "Recent activity" },
  { label: "My access", prompt: "My access" },
  {
    label: "Search tasks",
    prompt: "search task ",
    inputPrefix: "search task ",
  },
];

function publicGreeting(pathname: string) {
  if (pathname.startsWith("/services")) {
    return "Ask about any service we build, from web apps to AI integrations.";
  }

  if (
    pathname.startsWith("/codevs") ||
    pathname.startsWith("/profiles") ||
    pathname.startsWith("/hire-a-codev")
  ) {
    return "Ask about our CoDevs, how they are vetted, and how hiring works.";
  }

  if (pathname.startsWith("/faq")) {
    return "Ask anything about pricing, process, timelines, or how Codebility works.";
  }

  if (pathname.startsWith("/bookacall") || pathname.startsWith("/contact")) {
    return "Ask what to prepare for the call, or book a meeting right here.";
  }

  if (pathname.startsWith("/careers")) {
    return "Ask about careers, the applicant flow, and what we look for.";
  }

  return "Ask about services, CoDevs, or book a 30-minute call right here.";
}

function memberGreeting(pathname: string) {
  if (pathname.startsWith("/home/applicants")) {
    return "Ask what you can access, or find a project you are part of.";
  }

  if (pathname.startsWith("/home/projects")) {
    return "Ask about projects, sprints, and who is working on what.";
  }

  if (pathname.startsWith("/home/kanban")) {
    return "Ask about the board. I can move or update tasks after you approve.";
  }

  if (pathname.startsWith("/home/account-settings")) {
    return "Ask about your profile, email, password, or two-factor setup.";
  }

  return 'Ask about applicants, projects, the kanban board, or your account. Short commands like "My tasks" answer instantly.';
}

export function getAssistantCopy(
  variant: AssistantVariant,
  pathname: string,
): AssistantCopy {
  const isMember = variant === "member";

  return {
    greeting: isMember ? memberGreeting(pathname) : publicGreeting(pathname),
    suggestions: isMember ? memberSuggestions : publicSuggestions,
  };
}