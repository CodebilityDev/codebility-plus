import { readFileSync } from "node:fs";

const [pr, file, kind] = process.argv.slice(2);
const token = process.env.GITHUB_TOKEN?.trim() ?? "";
const repo = process.env.GITHUB_REPOSITORY?.trim() ?? "";
const api = (process.env.GITHUB_API_URL?.trim() || "https://api.github.com").replace(/\/$/, "");
const MAX_BODY = 65000;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!pr || !file || !kind) fail("Usage: node github-comment.mjs <pr> <file> <kind>");
if (!/^\d{1,7}$/.test(pr)) fail("Invalid PR number: " + pr);
if (!token || !repo) fail("GITHUB_TOKEN and GITHUB_REPOSITORY are required");

let content = "";
try {
  content = readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim();
} catch {
  fail("Could not read comment file: " + file);
}
if (!content) fail("Comment file is empty: " + file);

const marker = "<!-- pr-agent:" + kind + " -->";
let body = content.includes(marker) ? content : marker + "\n" + content;
if (body.length > MAX_BODY) {
  body = body.slice(0, MAX_BODY - 30).trimEnd() + "\n\n_(truncated)_\n" + marker;
}

const headers = {
  authorization: "Bearer " + token,
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
  "user-agent": "codebility-pr-agent-comment",
  "content-type": "application/json",
};

async function request(path, init = {}) {
  const response = await fetch(api + path, { ...init, headers: { ...headers, ...init.headers } });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error("GitHub HTTP " + response.status + ": " + detail);
  }
  return response.status === 204 ? null : response.json();
}

let existing = null;
for (let page = 1; page <= 10 && !existing; page += 1) {
  const comments = await request(
    "/repos/" + repo + "/issues/" + pr + "/comments?per_page=100&page=" + page,
  );
  if (!Array.isArray(comments) || comments.length === 0) break;
  existing = comments.find(
    (comment) =>
      typeof comment.body === "string" &&
      comment.body.includes(marker) &&
      comment.user?.login === "github-actions[bot]",
  );
  if (comments.length < 100) break;
}

let result;
if (existing) {
  result = await request("/repos/" + repo + "/issues/comments/" + existing.id, {
    method: "PATCH",
    body: JSON.stringify({ body }),
  });
  console.log("Updated PR comment: " + result.html_url);
} else {
  result = await request("/repos/" + repo + "/issues/" + pr + "/comments", {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  console.log("Created PR comment: " + result.html_url);
}
