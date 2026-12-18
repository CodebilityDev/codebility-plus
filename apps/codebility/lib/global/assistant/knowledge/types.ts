export type KnowledgeAudience = "public" | "member" | "admin";

export interface KnowledgeDocumentMeta {
  id: string;
  title: string;
  audience: KnowledgeAudience;
  owner: string;
  updated: string;
  sources: string[];
  tags: string[];
}

export interface KnowledgeChunkDraft {
  index: number;
  heading: string;
  content: string;
  tokenCount: number;
}

export interface ParsedKnowledgeDocument {
  meta: KnowledgeDocumentMeta;
  body: string;
}

export interface KnowledgeDocumentDraft {
  meta: KnowledgeDocumentMeta;
  chunks: KnowledgeChunkDraft[];
}

export interface KnowledgePassage {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  heading: string;
  content: string;
  similarity: number;
  keywordRank: number;
  score: number;
  sources: string[];
}
