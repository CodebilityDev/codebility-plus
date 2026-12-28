import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

import { parseKnowledgeMarkdown } from "../lib/global/assistant/knowledge/chunk-markdown";
import { embedTexts } from "../lib/global/assistant/knowledge/embeddings";
import type { KnowledgeDocumentDraft } from "../lib/global/assistant/knowledge/types";
import type { Database } from "../types/global/supabase";
import { loadEnv } from "./load-env";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const knowledgeDirectory = join(appRoot, "docs", "knowledge");

function findMarkdownFiles(directory: string): string[] {
  const entries = readdirSync(directory, { withFileTypes: true }).sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  const files: string[] = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...findMarkdownFiles(path));
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md") {
      files.push(path);
    }
  }

  return files;
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(name + " is not configured");
  }

  return value;
}

async function ingestDocument(
  supabase: SupabaseClient<Database> | null,
  draft: KnowledgeDocumentDraft,
  contentHash: string,
  options: { dryRun: boolean; force: boolean },
): Promise<"ingested" | "skipped" | "dry-run"> {
  const { meta, chunks } = draft;

  if (options.dryRun) {
    console.log(
      "[dry-run] " +
        meta.id +
        " audience=" +
        meta.audience +
        " chunks=" +
        chunks.length +
        " chars=" +
        chunks.reduce((total, chunk) => total + chunk.content.length, 0),
    );

    return "dry-run";
  }

  if (!supabase) {
    throw new Error("Supabase client is not configured");
  }

  const { data: existing, error: existingError } = await supabase
    .from("knowledge_documents")
    .select("content_hash")
    .eq("id", meta.id)
    .maybeSingle();

  if (existingError) throw existingError;

  if (!options.force && existing?.content_hash === contentHash) {
    console.log("[skip] " + meta.id + " unchanged");
    return "skipped";
  }

  const inputs = chunks.map((chunk) => chunk.heading + "\n\n" + chunk.content);
  const embeddings = await embedTexts(inputs);

  if (embeddings.length !== chunks.length) {
    throw new Error("Embedding count mismatch for " + meta.id);
  }

  const { error: documentError } = await supabase.from("knowledge_documents").upsert(
    {
      id: meta.id,
      title: meta.title,
      audience: meta.audience,
      owner: meta.owner,
      updated_on: meta.updated,
      source_urls: meta.sources,
      tags: meta.tags,
      content_hash: contentHash,
      ingested_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );

  if (documentError) throw documentError;

  const { error: deleteError } = await supabase
    .from("knowledge_chunks")
    .delete()
    .eq("document_id", meta.id);

  if (deleteError) throw deleteError;

  const rows = chunks.map((chunk, index) => ({
    document_id: meta.id,
    chunk_index: chunk.index,
    heading: chunk.heading,
    content: chunk.content,
    token_count: chunk.tokenCount,
    audience: meta.audience,
    embedding: embeddings[index] ?? [],
  }));

  const { error: insertError } = await supabase.from("knowledge_chunks").insert(rows);

  if (insertError) throw insertError;

  console.log(
    "[ingested] " +
      meta.id +
      " audience=" +
      meta.audience +
      " chunks=" +
      chunks.length +
      " chars=" +
      chunks.reduce((total, chunk) => total + chunk.content.length, 0),
  );

  return "ingested";
}

async function main(): Promise<void> {
  loadEnv();

  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const force = args.has("--force");
  const files = findMarkdownFiles(knowledgeDirectory);

  if (files.length === 0) {
    throw new Error("No knowledge markdown files found in " + knowledgeDirectory);
  }

  let supabase: SupabaseClient<Database> | null = null;

  if (!dryRun) {
    supabase = createClient<Database>(
      requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
      process.env.SERVICE_ROLE_KEY ?? requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  const counts = { ingested: 0, skipped: 0, "dry-run": 0 };
  let failures = 0;

  for (const file of files) {
    const label = relative(appRoot, file);

    try {
      const raw = readFileSync(file, "utf8");
      const draft = parseKnowledgeMarkdown(raw);
      const contentHash = createHash("sha256").update(raw).digest("hex");
      const outcome = await ingestDocument(supabase, draft, contentHash, {
        dryRun,
        force,
      });

      counts[outcome] += 1;
      if (dryRun) console.log("  " + label);
    } catch (error) {
      failures += 1;
      console.error("[failed] " + label + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }

  console.log(
    "Done. ingested=" +
      counts.ingested +
      " skipped=" +
      counts.skipped +
      " dry-run=" +
      counts["dry-run"] +
      " failed=" +
      failures,
  );

  if (failures > 0) process.exitCode = 1;
}

await main();
