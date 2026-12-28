import { readFileSync, writeFileSync } from "node:fs";

const [command, inputPath, outputPath] = process.argv.slice(2);

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!command || !inputPath || !outputPath) {
  fail("Usage: node pr-agent-format.mjs <describe|review|ask> <input-file> <output-file>");
}

let raw = "";
try {
  raw = readFileSync(inputPath, "utf8");
} catch {
  fail("Could not read input file: " + inputPath);
}

function stripAnsi(text) {
  return text.replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, "");
}

function decodeEntities(text) {
  const entities = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&#x27;": "'",
    "&rsquo;": "'",
    "&lsquo;": "'",
    "&ldquo;": '"',
    "&rdquo;": '"',
    "&mdash;": "-",
    "&ndash;": "-",
  };
  return text.replace(/&[a-zA-Z0-9#]+;/g, (entity) => entities[entity] ?? entity);
}

function htmlToText(text) {
  return decodeEntities(
    stripAnsi(text)
      .replace(/\r\n/g, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(tr|p|div|li|h[1-6]|details|summary|table)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "- ")
      .replace(/<\/t[dh]>/gi, " ")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, index, lines) => line !== "" || (index > 0 && lines[index - 1] !== ""))
    .join("\n")
    .trim();
}

function cleanLine(value) {
  return decodeEntities(stripAnsi(String(value ?? "")))
    .replace(/\s+/g, " ")
    .trim();
}

function cleanBlock(value) {
  return decodeEntities(stripAnsi(String(value ?? "")))
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function formatDescribe(data) {
  const lines = [];
  const title = cleanLine(data.title);
  if (title) lines.push("Title: " + title);
  const types = Array.isArray(data.type) ? data.type.map(cleanLine).filter(Boolean) : [cleanLine(data.type)].filter(Boolean);
  if (types.length > 0) lines.push("Type: " + types.join(", "));
  const description = cleanBlock(data.description);
  if (description) lines.push("", "Summary:", description);
  if (Array.isArray(data.pr_files) && data.pr_files.length > 0) {
    lines.push("", "Files:");
    for (const file of data.pr_files) {
      if (!file || typeof file !== "object") continue;
      const filename = cleanLine(file.filename);
      const changesTitle = cleanLine(file.changes_title);
      const changesSummary = cleanBlock(file.changes_summary);
      if (!filename && !changesTitle && !changesSummary) continue;
      lines.push("- " + (filename || "file") + (changesTitle ? " - " + changesTitle : ""));
      if (changesSummary) {
        for (const part of changesSummary.split("\n")) {
          const line = part.replace(/^-\s*/, "").trim();
          if (line) lines.push("  " + line);
        }
      }
    }
  }
  return lines.join("\n").trim();
}

function formatAsk(data) {
  const lines = [];
  const question = cleanLine(data.question);
  if (question) lines.push("Question: " + question, "");
  const answer = cleanBlock(data.answer);
  if (answer) lines.push(answer);
  return lines.join("\n").trim();
}

let output = "";
if (command === "describe" || command === "ask") {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    fail("Invalid JSON from PR-Agent for " + command);
  }
  output = command === "describe" ? formatDescribe(data) : formatAsk(data);
  if (!output) fail("PR-Agent returned an empty " + command + " result");
} else if (command === "review") {
  output = htmlToText(raw);
  if (!output) fail("PR-Agent returned an empty review result");
} else {
  fail("Unsupported format command: " + command);
}

writeFileSync(outputPath, output + "\n", "utf8");
