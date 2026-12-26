import { readFileSync } from "node:fs";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
const chatId = process.env.TELEGRAM_CHAT_ID?.trim() ?? "";
const file = process.argv[2];
const title = process.argv[3] || "PR Agent result";

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!token || !chatId) fail("Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID");
if (!file) fail("Usage: node telegram-notify.mjs <file> [title]");

let content = "";
try {
  content = readFileSync(file, "utf8");
} catch {
  fail("Could not read output file: " + file);
}

content = content
  .replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, "")
  .replace(/\r\n/g, "\n")
  .trim();

if (!content) content = "(no output)";

function splitText(text, limit) {
  const chunks = [];
  let current = "";
  for (const line of text.split("\n")) {
    const parts = line.length > limit ? line.match(new RegExp(".{1," + limit + "}", "g")) ?? [line] : [line];
    for (const part of parts) {
      const candidate = current ? current + "\n" + part : part;
      if (candidate.length > limit) {
        if (current) chunks.push(current);
        current = part;
      } else {
        current = candidate;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const text = title + "\n\n" + content;
const chunks = splitText(text, 3900);

for (let index = 0; index < chunks.length; index += 1) {
  const prefix = chunks.length > 1 ? "(" + (index + 1) + "/" + chunks.length + ") " : "";
  let response;
  try {
    response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: prefix + chunks[index],
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    fail("Telegram request failed: " + (error?.name ?? "network error"));
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    fail("Telegram sendMessage failed with HTTP " + response.status + ": " + detail);
  }
}
