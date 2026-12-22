import { searchKnowledge } from "../lib/global/assistant/knowledge/search";
import { loadEnv } from "./load-env";

function parseArgs(argv: string[]): {
  query: string;
  count: number;
  threshold?: number;
} {
  let count = 5;
  let threshold: number | undefined;
  const queryParts: string[] = [];

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] ?? "";

    if (arg === "--count") {
      count = Number(argv[index + 1]);
      index += 1;
      continue;
    }

    if (arg === "--threshold") {
      threshold = Number(argv[index + 1]);
      index += 1;
      continue;
    }

    queryParts.push(arg);
  }

  return {
    query: queryParts.join(" ").trim(),
    count: Number.isFinite(count) ? Math.min(Math.max(Math.trunc(count), 1), 20) : 5,
    threshold: threshold !== undefined && Number.isFinite(threshold) ? threshold : undefined,
  };
}

async function main(): Promise<void> {
  loadEnv();

  const { query, count, threshold } = parseArgs(process.argv.slice(2));

  if (query.length === 0) {
    console.error("Usage: pnpm knowledge:search \"your question\" [--count 5] [--threshold 0.3]");
    process.exitCode = 1;
    return;
  }

  const result = await searchKnowledge(query, { matchCount: count, threshold });

  if (result.passages.length === 0) {
    console.log("No passages matched.");
    return;
  }

  result.passages.forEach((passage, index) => {
    console.log(
      "\n[" +
        (index + 1) +
        "] " +
        passage.documentTitle +
        " > " +
        passage.heading +
        "\n    score=" +
        passage.score.toFixed(4) +
        " similarity=" +
        passage.similarity.toFixed(4) +
        " keyword=" +
        passage.keywordRank.toFixed(4) +
        "\n    " +
        passage.content.slice(0, 600).replace(/\n/g, " ") +
        "\n    sources: " +
        passage.sources.join(", "),
    );
  });

  console.log("\nSources: " + result.sources.map((source) => source.label + " (" + source.href + ")").join(", "));
}

await main();
