import { afterEach, describe, expect, it, vi } from "vitest";

import {
  embedText,
  embedTexts,
  KNOWLEDGE_EMBEDDING_DIMENSIONS,
} from "@/lib/global/assistant/knowledge/embeddings";

function embedding(index: number): number[] {
  return Array.from({ length: KNOWLEDGE_EMBEDDING_DIMENSIONS }, () => index);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function readJsonBody(body: RequestInit["body"]): unknown {
  if (typeof body !== "string") return null;

  return JSON.parse(body);
}

describe("knowledge embeddings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends inputs to the gateway embeddings endpoint", async () => {
    vi.stubEnv("OPENCODE_API_KEY", "test-key");
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(jsonResponse({ data: [{ index: 0, embedding: embedding(1) }] })),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await embedText("What is Codebility?");

    expect(result).toHaveLength(KNOWLEDGE_EMBEDDING_DIMENSIONS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0];
    expect(call?.[0]).toBe("https://opencode.ai/inference/go/openai/v1/embeddings");
    expect(call?.[1]?.method).toBe("POST");
    expect(readJsonBody(call?.[1]?.body)).toEqual({
      model: "text-embedding-3-small",
      input: ["What is Codebility?"],
    });
  });

  it("orders results by index and batches large inputs", async () => {
    vi.stubEnv("OPENCODE_API_KEY", "test-key");
    vi.stubEnv("ASSISTANT_EMBEDDING_MODEL_ID", "custom-embedding-model");
    const inputs = Array.from({ length: 33 }, (_, index) => "chunk " + index);
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      const body = readJsonBody(init?.body) as { input: string[] } | null;
      const batch = body?.input ?? [];
      const data = batch
        .map((_value, index) => ({
          index,
          embedding: embedding(index),
        }))
        .reverse();

      return Promise.resolve(jsonResponse({ data }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await embedTexts(inputs);

    expect(result).toHaveLength(33);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = readJsonBody(fetchMock.mock.calls[0]?.[1]?.body) as {
      input: string[];
      model: string;
    };
    expect(firstBody.input).toHaveLength(32);
    expect(firstBody.model).toBe("custom-embedding-model");
    expect(result[0]?.[0]).toBe(0);
  });

  it("rejects missing keys, bad responses and wrong dimensions", async () => {
    vi.stubEnv("OPENCODE_API_KEY", "");
    await expect(embedText("hello")).rejects.toThrow("OPENCODE_API_KEY");

    vi.stubEnv("OPENCODE_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(jsonResponse({ error: { message: "bad model" } }, 400)),
      ),
    );
    await expect(embedText("hello")).rejects.toThrow("bad model");

    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(jsonResponse({ data: [{ index: 0, embedding: [1, 2, 3] }] })),
      ),
    );
    await expect(embedText("hello")).rejects.toThrow(
      String(KNOWLEDGE_EMBEDDING_DIMENSIONS),
    );
  });
});
