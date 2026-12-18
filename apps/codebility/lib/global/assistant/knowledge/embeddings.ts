import { OPENCODE_GO_BASE_URL, requireOpenCodeApiKey } from "../gateway";
import {
  KNOWLEDGE_EMBEDDING_MODEL_ENV,
  KNOWLEDGE_EMBEDDING_MODEL_ID,
} from "./config";

export const KNOWLEDGE_EMBEDDING_DIMENSIONS = 1536;
const EMBEDDING_BATCH_SIZE = 32;
const EMBEDDING_TIMEOUT_MS = 30_000;

interface EmbeddingApiItem {
  embedding?: number[];
  index?: number;
}

interface EmbeddingApiResponse {
  data?: EmbeddingApiItem[];
  error?: { message?: string };
}

function parseEmbedding(item: EmbeddingApiItem, index: number): number[] {
  const embedding = item.embedding;

  if (
    !Array.isArray(embedding) ||
    embedding.length !== KNOWLEDGE_EMBEDDING_DIMENSIONS ||
    embedding.some((value) => typeof value !== "number")
  ) {
    throw new Error(
      "Embedding " + index + " must contain " + KNOWLEDGE_EMBEDDING_DIMENSIONS + " numbers",
    );
  }

  return embedding;
}

async function requestBatch(
  input: string[],
  model: string,
  apiKey: string,
): Promise<number[][]> {
  const response = await fetch(OPENCODE_GO_BASE_URL + "/embeddings", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, input }),
    signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
  });

  let payload: EmbeddingApiResponse;

  try {
    payload = (await response.json()) as EmbeddingApiResponse;
  } catch {
    throw new Error("Embedding request returned invalid JSON");
  }

  if (!response.ok) {
    const detail = payload.error?.message ?? "unknown error";
    throw new Error("Embedding request failed (" + response.status + "): " + detail);
  }

  const data = payload.data;

  if (!Array.isArray(data) || data.length !== input.length) {
    throw new Error("Embedding response count does not match the input count");
  }

  return [...data]
    .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
    .map((item, index) => parseEmbedding(item, index));
}

export function getKnowledgeEmbeddingModelId(): string {
  const configured = process.env[KNOWLEDGE_EMBEDDING_MODEL_ENV]?.trim();

  return configured && configured.length > 0 ? configured : KNOWLEDGE_EMBEDDING_MODEL_ID;
}

export async function embedTexts(
  inputs: string[],
  options?: { model?: string },
): Promise<number[][]> {
  if (inputs.length === 0) return [];

  const model = options?.model ?? getKnowledgeEmbeddingModelId();
  const apiKey = requireOpenCodeApiKey();
  const embeddings: number[][] = [];

  for (let offset = 0; offset < inputs.length; offset += EMBEDDING_BATCH_SIZE) {
    const batch = inputs.slice(offset, offset + EMBEDDING_BATCH_SIZE);
    embeddings.push(...(await requestBatch(batch, model, apiKey)));
  }

  return embeddings;
}

export async function embedText(input: string): Promise<number[]> {
  const [embedding] = await embedTexts([input]);

  if (!embedding) {
    throw new Error("Embedding request returned no embedding");
  }

  return embedding;
}
