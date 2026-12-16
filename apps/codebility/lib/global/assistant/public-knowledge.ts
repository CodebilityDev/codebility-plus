import "server-only";

export interface PublicKnowledgeSource {
  label: string;
  href: string;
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

export function isFounderQuestion(query: string): boolean {
  return /\b(founder|co-?founder|founded|ceo|owner|who (started|runs|leads|created) codebility)\b/i.test(
    query,
  );
}

export function fallbackKnowledge(): PublicKnowledgeResult {
  return {
    question: "Codebility information",
    answer:
      "I could not find that in Codebility's public information. You can browse the FAQ, contact the team, or book a call for a direct answer.",
    sources: [
      { label: "FAQ", href: "/faq" },
      { label: "Contact", href: "/#contact" },
    ],
  };
}
