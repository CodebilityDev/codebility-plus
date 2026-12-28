import { createHash, timingSafeEqual } from "node:crypto";

const COMMANDS = new Set(["describe", "review", "ask"]);
const ALIASES = { summary: "describe", improve: "review" };
const HELP = [
  "PR Agent commands:",
  "/describe <pr> - summarize a PR",
  "/review <pr> - review a PR (also accepts /improve)",
  "/ask <pr> <question> - ask about a PR",
  "/help - show this message",
].join("\n");

function safeEqual(left, right) {
  const a = createHash("sha256").update(String(left)).digest();
  const b = createHash("sha256").update(String(right)).digest();
  return timingSafeEqual(a, b);
}

function parseBody(body) {
  if (body && typeof body === "object" && !Buffer.isBuffer(body)) return body;
  const raw = Buffer.isBuffer(body) ? body.toString("utf8") : String(body ?? "");
  return raw ? JSON.parse(raw) : null;
}

function parsePr(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (/^#?\d{1,6}$/.test(text)) return text.replace(/^#/, "");
  const match = /\/pull\/(\d{1,6})(?:\b|$)/.exec(text);
  return match ? match[1] : null;
}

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

async function sendTelegram(token, chatId, text) {
  for (const chunk of splitText(text, 3900)) {
    let response;
    try {
      response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: chunk, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      throw new Error("Telegram request failed: " + (error?.name ?? "network error"));
    }
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error("Telegram sendMessage failed with HTTP " + response.status + ": " + detail);
    }
  }
}

async function dispatchCommand(config, input) {
  const endpoint =
    config.githubApi +
    "/repos/" +
    encodeURIComponent(config.owner) +
    "/" +
    encodeURIComponent(config.repo) +
    "/actions/workflows/" +
    encodeURIComponent(config.workflow) +
    "/dispatches";
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: "Bearer " + config.pat,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "codebility-pr-agent-bridge",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        ref: config.ref,
        inputs: { command: input.command, pr: input.pr, args: input.args },
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    return { ok: false, status: 0, detail: error?.name ?? "network error" };
  }
  if (!response.ok) {
    let detail = "";
    try {
      detail = (await response.text()).slice(0, 300);
    } catch {}
    return { ok: false, status: response.status, detail };
  }
  return { ok: true, status: response.status };
}

function readConfig() {
  return {
    token: process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "",
    chatId: process.env.TELEGRAM_CHAT_ID?.trim() ?? "",
    secret: process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "",
    allowedUserId: process.env.TELEGRAM_ALLOWED_USER_ID?.trim() ?? "",
    pat: process.env.PR_AGENT_DISPATCH_TOKEN?.trim() ?? "",
    owner: process.env.GITHUB_OWNER?.trim() ?? "",
    repo: process.env.GITHUB_REPO?.trim() ?? "",
    workflow: process.env.WORKFLOW_FILE?.trim() ?? "pr-agent-command.yml",
    ref: process.env.WORKFLOW_REF?.trim() ?? "master",
    githubApi: (process.env.GITHUB_API_URL?.trim() ?? "https://api.github.com").replace(/\/$/, ""),
  };
}

function missingConfig(config) {
  const required = ["token", "chatId", "secret", "allowedUserId", "pat", "owner", "repo"];
  return required.filter((key) => !config[key]);
}

async function handleMessage(config, message) {
  if (!message || message.from?.is_bot) return;
  if (String(message.from?.id ?? "") !== config.allowedUserId) return;

  const text = typeof message.text === "string" ? message.text.trim() : "";
  if (!text) return;

  if (!text.startsWith("/")) {
    await sendTelegram(config.token, config.chatId, "Send /help to see the PR Agent commands.");
    return;
  }

  const match = /^\/([A-Za-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/.exec(text);
  if (!match) {
    await sendTelegram(config.token, config.chatId, HELP);
    return;
  }

  const raw = match[1].toLowerCase();
  const command = ALIASES[raw] ?? raw;
  const rest = (match[2] ?? "").trim();

  if (raw === "start" || command === "help") {
    await sendTelegram(config.token, config.chatId, HELP);
    return;
  }

  if (!COMMANDS.has(command)) {
    await sendTelegram(config.token, config.chatId, "Unknown command.\n\n" + HELP);
    return;
  }

  const tokens = rest ? rest.split(/\s+/) : [];
  const pr = parsePr(tokens[0]);
  const args = tokens.slice(1).join(" ");

  if (!pr) {
    const suffix = command === "ask" ? " <question>" : "";
    await sendTelegram(config.token, config.chatId, "Usage: /" + raw + " <pr number or PR URL>" + suffix);
    return;
  }

  if (command === "ask" && !args) {
    await sendTelegram(config.token, config.chatId, "Usage: /ask <pr> <question>");
    return;
  }

  const result = await dispatchCommand(config, {
    command,
    pr,
    args: command === "ask" ? args : "",
  });

  if (!result.ok) {
    console.error("GitHub dispatch failed", result.status);
    await sendTelegram(
      config.token,
      config.chatId,
      "Could not queue /" + command + " for PR #" + pr + ": GitHub HTTP " + (result.status || "network error") + ".",
    );
    return;
  }

  await sendTelegram(
    config.token,
    config.chatId,
    "Queued /" + command + " for PR #" + pr + ". I will post the result here when it finishes.",
  );
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    res.status(200).send("ok");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ ok: false });
    return;
  }

  const config = readConfig();
  const missing = missingConfig(config);
  if (missing.length > 0) {
    console.error("Bridge configuration missing:", missing.join(", "));
    res.status(500).json({ ok: false });
    return;
  }

  const provided = String(req.headers["x-telegram-bot-api-secret-token"] ?? "");
  if (!safeEqual(provided, config.secret)) {
    res.status(401).json({ ok: false });
    return;
  }

  let update;
  try {
    update = parseBody(req.body);
  } catch {
    res.status(400).json({ ok: false });
    return;
  }

  try {
    await handleMessage(config, update?.message);
  } catch (error) {
    console.error("Bridge handler error:", error instanceof Error ? error.message : "unknown");
  }

  res.status(200).json({ ok: true });
}
