# PR Agent and Telegram Integration

PR-Agent reviews pull requests with the OpenCode Go model, posts results on the pull request and sends them to Telegram, and accepts commands from an allowlisted Telegram user.

## Architecture

- `.github/workflows/pr-agent-summary.yml` runs on same-repository pull requests (opened, reopened, synchronize) and calls the reusable command workflow with `describe`.
- `.github/workflows/pr-agent-command.yml` runs PR-Agent from the CLI, formats the result, posts it on the pull request, and sends it to Telegram. It can be called by the summary workflow or dispatched manually from Telegram through the bridge.
- `.github/pr-agent-bridge/` is a small Vercel serverless project. It receives Telegram webhook updates, validates the webhook secret and allowed user, dispatches the command workflow, and acknowledges the request in Telegram.
- `.github/scripts/pr-agent-format.mjs` turns describe/ask JSON and review Markdown into readable text.
- `.github/scripts/telegram-notify.mjs` sends text to Telegram in chunks under the message size limit.
- `.github/scripts/github-comment.mjs` creates or updates the persistent review comment on a pull request.
- `.github/pr-agent-requirements.txt` pins PR-Agent and its key dependencies.

Publishing is enabled for pull request comments only. `CONFIG__PUBLISH_OUTPUT=true` and `PR_DESCRIPTION__PUBLISH_DESCRIPTION_AS_COMMENT=true` make describe post and update a persistent PR comment, and ask post its answer as a PR comment. Review uses `--output` so PR-Agent does not publish an inline review; the workflow posts the rendered Markdown as a persistent comment instead. PR titles and descriptions are not overwritten, and labels are not published. Progress comments stay off.

## Telegram commands

Send these to the bot in a private chat:

- `/describe <pr>` - summarize the pull request.
- `/review <pr>` - review the pull request.
- `/ask <pr> <question>` - ask about the pull request.
- `/improve <pr>` - alias for `/review`; PR-Agent 0.51.0 merged improve into review.
- `/help` - list commands.

`<pr>` accepts a number or a full GitHub pull request URL. The bot only accepts commands from `TELEGRAM_ALLOWED_USER_ID`.

## Pull request summaries

Summaries run for pull requests whose head branch is in `CodebilityDev/codebility-plus`, skipping drafts and Dependabot. Fork pull requests are skipped because GitHub does not provide Actions secrets to them. Use a Telegram command or a manual `workflow_dispatch` for fork pull requests.

Each summary is sent as `New PR #<number> summary` and posted as a persistent comment on the pull request. The workflow checks out the default branch for scripts, so PRs opened before the integration or from stale branches still get summaries. A change to the PR-Agent scripts only takes effect after it is merged to `master`.

## Model configuration

PR-Agent uses its native OpenCode Go provider:

- Model: `opencode_go/deepseek-v4.1-flash`
- Key: existing `OPENCODE_API_KEY`
- `CONFIG__REASONING_EFFORT=none`
- `LITELLM__ADD_SESSION_ID_TO_REQUESTS=true` adds the required `x-opencode-session` header
- `CONFIG__FALLBACK_MODELS=[]` prevents unexpected fallback providers

These values live in the workflow environment, not in `.pr_agent.toml`. Do not add a base URL for the native provider.

## Secrets

GitHub Actions repository secrets:

| Secret | Used by |
|---|---|
| `OPENCODE_API_KEY` | PR-Agent model calls |
| `TELEGRAM_BOT_TOKEN` | Telegram notifications |
| `TELEGRAM_CHAT_ID` | Telegram destination chat |

Vercel bridge environment variables:

| Variable | Value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Bot token |
| `TELEGRAM_CHAT_ID` | Destination chat ID |
| `TELEGRAM_ALLOWED_USER_ID` | Numeric Telegram user ID allowed to command the bot |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret passed to Telegram `setWebhook` |
| `PR_AGENT_DISPATCH_TOKEN` | Classic GitHub PAT with `repo` scope, used only to dispatch workflows |
| `GITHUB_OWNER` | `CodebilityDev` |
| `GITHUB_REPO` | `codebility-plus` |
| `WORKFLOW_FILE` | `pr-agent-command.yml` |
| `WORKFLOW_REF` | `master` |

The dispatch PAT is not stored in GitHub Actions. Workflows use the built-in `GITHUB_TOKEN` with `contents: read`, `issues: write`, and `pull-requests: write` permissions so PR-Agent can post comments.

Local values live in untracked `apps/codebility/.env` under `CHAT_ID`, `USER_ID`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, and `PR_AGENT_DISPATCH_TOKEN`. Never commit that file.

## Local setup checklist

1. Create a bot with BotFather. Send it `/start`.
2. Read `chat.id` and `from.id` from the bot's `getUpdates` response.
3. Generate `TELEGRAM_WEBHOOK_SECRET` with `openssl rand -hex 32` or `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
4. Create a classic personal access token with `repo` scope. Authorize it for the organization SSO if prompted.
5. Set the three GitHub Actions secrets.

## Deploying the bridge

The bridge is a standalone Vercel project linked to `.github/pr-agent-bridge`. It is not connected to GitHub for automatic deployments.

```bash
cd .github/pr-agent-bridge
vercel link --yes --project pr-agent-telegram-bridge
vercel env add TELEGRAM_BOT_TOKEN production --sensitive
vercel env add TELEGRAM_CHAT_ID production --sensitive
vercel env add TELEGRAM_ALLOWED_USER_ID production --sensitive
vercel env add TELEGRAM_WEBHOOK_SECRET production --sensitive
vercel env add PR_AGENT_DISPATCH_TOKEN production --sensitive
vercel env add GITHUB_OWNER production
vercel env add GITHUB_REPO production
vercel env add WORKFLOW_FILE production
vercel env add WORKFLOW_REF production
vercel deploy --prod --yes
```

Set the Telegram webhook once, using the production URL and the same secret:

```bash
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -H "content-type: application/json" \
  -d "{\"url\":\"https://pr-agent-telegram-bridge.vercel.app/api/webhook\",\"secret_token\":\"$TELEGRAM_WEBHOOK_SECRET\",\"allowed_updates\":[\"message\"],\"drop_pending_updates\":true}"
```

Verify the webhook:

```bash
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"
```

## Updating the dispatch token

When the classic PAT expires or is replaced:

1. Update `PR_AGENT_DISPATCH_TOKEN` in `apps/codebility/.env`.
2. Update the Vercel production variable:

```bash
cd .github/pr-agent-bridge
vercel env add PR_AGENT_DISPATCH_TOKEN production --force --sensitive
vercel deploy --prod --yes
```

No workflow or webhook changes are needed.

## Operations and limits

- PR summary runs send one Telegram message per trigger. Editing a PR title does not trigger a summary; pushing commits does.
- Pip install is cached by `actions/setup-python`. The command workflow has a 30-minute timeout and retries a failed or empty PR-Agent run once.
- PR-Agent review may log a schema validation warning while still writing the Markdown output and exiting 0. Review treats output file existence as success.
- Long messages are split under Telegram's 4096-character limit.
- If the dispatch PAT is invalid, the bridge replies with a GitHub HTTP error. Update the token and redeploy the bridge.
- If the Telegram webhook returns 409 when reading updates, remove the webhook first; `getUpdates` and webhooks cannot run at the same time.
- To rotate the bot token, update it in GitHub Actions secrets and the Vercel bridge, then redeploy the bridge. No webhook change is needed.
- To remove the integration, delete the webhook, remove the two workflows and scripts, and remove the Vercel project.

## Verification

- `pnpm --filter codebility lint` and `pnpm codebility:build` for the app.
- `workflow_dispatch` `pr-agent-command.yml` with `describe`, `review`, or `ask` for a known PR; confirm the Telegram message and that the PR has no new comments or reviews.
- Send `/help`, `/describe <pr>`, `/review <pr>`, and `/ask <pr> <question>` to the bot; confirm acknowledgement and results.
- Open a same-repository pull request and confirm the summary arrives in Telegram.
