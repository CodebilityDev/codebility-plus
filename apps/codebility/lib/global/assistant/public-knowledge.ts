import "server-only";

import { faqDirectoryCategories } from "@/constants/global/faq-directory";

export interface PublicKnowledgeSource {
  label: string;
  href: string;
}

export interface PublicKnowledgeEntry {
  id: string;
  question: string;
  answer: string;
  source: PublicKnowledgeSource;
  tags?: string[];
}

export interface PublicKnowledgePassage {
  documentId: string;
  title: string;
  heading: string;
  content: string;
  similarity: number;
  sources: PublicKnowledgeSource[];
}

export interface PublicKnowledgeResult {
  question: string;
  answer: string;
  sources: PublicKnowledgeSource[];
  passages?: PublicKnowledgePassage[];
  person?: {
    id: string;
    name: string;
    role: string;
    imageUrl: string | null;
    href: string;
    skills: string[];
    available: boolean;
    reason?: string;
  };
}

const curatedEntries: PublicKnowledgeEntry[] = [
  {
    id: "what-is-codebility",
    question: "What is Codebility?",
    answer:
      "Codebility is a community and software services company that connects clients with vetted Filipino developers, designers and QA. Members grow through real client projects, mentorship and a structured CoDev program.",
    source: { label: "About Codebility", href: "/#people" },
    tags: ["about", "company", "what", "codebility", "mission"],
  },
  {
    id: "mission",
    question: "What is Codebility's mission?",
    answer:
      "Codebility helps Filipino developers, designers and QA build real-world experience through client work, mentorship and a community that prepares them for international opportunities.",
    source: { label: "CoDev program", href: "/codevs" },
    tags: ["mission", "vision", "community", "program", "about"],
  },
  {
    id: "services",
    question: "What services does Codebility offer?",
    answer:
      "Codebility builds web applications, mobile apps, CMS and storefronts, product design, AI integrations, and provides CoDev staff augmentation for client teams.",
    source: { label: "Services", href: "/services" },
    tags: ["services", "web", "mobile", "cms", "design", "ai", "staff", "augmentation"],
  },
  {
    id: "hiring",
    question: "How does hiring a CoDev work?",
    answer:
      "You book a discovery call, receive a shortlist of matching CoDevs, interview them, and choose who joins before work or payment starts. Engagements can be full-time or project-based, part-time or long-term.",
    source: { label: "Hire a CoDev", href: "/hire-a-codev" },
    tags: ["hire", "hiring", "interview", "shortlist", "process", "full-time", "part-time"],
  },
  {
    id: "pricing",
    question: "How much does a Codebility project cost?",
    answer:
      "Pricing depends on the role, scope, seniority, and engagement length. Book a free 30-minute call and the team will scope the right setup and quote for your project.",
    source: { label: "Book a call", href: "/#contact" },
    tags: ["price", "pricing", "cost", "budget", "rate", "quote"],
  },
  {
    id: "join-codev",
    question: "How do I join Codebility as a CoDev?",
    answer:
      "Start by creating an account through the CoDev sign-up flow. Accepted applicants move through onboarding and the applicant review process before joining the community.",
    source: { label: "Join the CoDev program", href: "/auth/sign-up" },
    tags: ["join", "apply", "application", "codev", "signup", "sign-up", "program"],
  },
  {
    id: "careers",
    question: "Does Codebility hire for internal or client roles?",
    answer:
      "Yes. Open roles are listed on the careers page, including engineering, operations, and client-facing positions. You can apply with your CV directly from the page.",
    source: { label: "Careers", href: "/careers" },
    tags: ["careers", "jobs", "roles", "apply", "work", "hiring"],
  },
  {
    id: "projects",
    question: "What projects has Codebility built?",
    answer:
      "Codebility has shipped web, mobile, CMS, design, and AI projects for clients in several industries. Browse the public portfolio to see selected work and live sites.",
    source: { label: "Our work", href: "/services" },
    tags: ["projects", "portfolio", "work", "case", "studies", "clients"],
  },
  {
    id: "ai",
    question: "Does Codebility build AI solutions?",
    answer:
      "Yes. Codebility builds AI integrations, automation pipelines, AI-assisted applications, and intelligent web products. The services page covers the approach and examples.",
    source: { label: "Services", href: "/services" },
    tags: ["ai", "automation", "machine", "learning", "integration", "intelligent"],
  },
  {
    id: "contact",
    question: "How do I contact Codebility?",
    answer:
      "You can email hello@codebility.tech, use the contact form on the landing page, or book a free 30-minute call right here in this chat.",
    source: { label: "Contact", href: "/#contact" },
    tags: ["contact", "email", "phone", "reach", "talk", "support"],
  },
  {
    id: "founder",
    question: "Who founded Codebility?",
    answer:
      "The founder and CEO is listed on the Codebility team. I can look up the public profile so you can view their role and background.",
    source: { label: "Team", href: "/#people" },
    tags: ["founder", "ceo", "owner", "who", "started", "leadership"],
  },
];

const faqEntries: PublicKnowledgeEntry[] = faqDirectoryCategories.flatMap(
  (category) =>
    category.entries.map((entry, index) => ({
      id: "faq-" + category.id + "-" + index,
      question: entry.question,
      answer: entry.answer,
      source: { label: category.label, href: "/faq" },
      tags: [category.label, ...category.id.split("-")],
    })),
);

const entries = [...curatedEntries, ...faqEntries];

const STOP_WORDS = new Set([
  "the",
  "and",
  "what",
  "who",
  "how",
  "does",
  "did",
  "for",
  "with",
  "your",
  "you",
  "our",
  "this",
  "that",
  "from",
  "about",
  "have",
  "has",
  "can",
  "are",
  "is",
  "it",
  "to",
  "of",
  "a",
  "an",
  "i",
  "we",
  "my",
  "do",
  "me",
  "much",
  "many",
]);

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token))
    .slice(0, 16);
}

function normalizePhrase(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreEntry(
  entry: PublicKnowledgeEntry,
  tokens: string[],
  phrase: string,
): number {
  if (tokens.length === 0) return 0;

  const question = entry.question.toLowerCase();
  const answer = entry.answer.toLowerCase();
  const tags = (entry.tags ?? []).join(" ").toLowerCase();
  const normalizedQuestion = normalizePhrase(entry.question);

  const phraseScore =
    normalizedQuestion === phrase
      ? 30
      : normalizedQuestion.includes(phrase) || phrase.includes(normalizedQuestion)
        ? 15
        : 0;

  return (
    phraseScore +
    tokens.reduce((score, token) => {
      if (question.includes(token)) return score + 4;
      if (tags.includes(token)) return score + 2;
      if (answer.includes(token)) return score + 1;
      return score;
    }, 0)
  );
}

export function isFounderQuestion(query: string): boolean {
  return /\b(founder|co-?founder|ceo|owner|who (started|runs|leads|created) codebility)\b/i.test(
    query,
  );
}

export function searchPublicKnowledge(query: string): {
  entry: PublicKnowledgeEntry;
  score: number;
} | null {
  const tokens = tokenize(query);
  const phrase = normalizePhrase(query);
  const scored = entries
    .map((entry) => {
      const score = scoreEntry(entry, tokens, phrase);

      return {
        entry,
        score: score > 0 && !entry.id.startsWith("faq-") ? score + 10 : score,
      };
    })
    .filter((result) => result.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.entry.question.localeCompare(right.entry.question),
    );

  return scored[0] ?? null;
}

export function fallbackKnowledge(): PublicKnowledgeResult {
  return {
    question: "Codebility information",
    answer:
      "I could not find that in the public Codebility site index. You can browse the FAQ, contact the team, or book a call for a direct answer.",
    sources: [
      { label: "FAQ", href: "/faq" },
      { label: "Contact", href: "/#contact" },
    ],
  };
}

export function toKnowledgeResult(
  entry: PublicKnowledgeEntry,
): PublicKnowledgeResult {
  return {
    question: entry.question,
    answer: entry.answer,
    sources: [entry.source],
  };
}
