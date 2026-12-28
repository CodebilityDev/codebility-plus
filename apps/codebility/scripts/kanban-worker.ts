import { closeKanbanPool } from "../lib/global/kanban/db";
import { runKanbanWorker } from "../lib/global/kanban/worker";
import { loadEnv } from "./load-env";

loadEnv();

const controller = new AbortController();
const stop = () => controller.abort();

process.once("SIGINT", stop);
process.once("SIGTERM", stop);

console.info("[kanban-worker] polling kanban_commands");

try {
  await runKanbanWorker({ signal: controller.signal });
} catch (error) {
  console.error("[kanban-worker] fatal error", error);
  process.exitCode = 1;
} finally {
  process.off("SIGINT", stop);
  process.off("SIGTERM", stop);
  await closeKanbanPool();
  console.info("[kanban-worker] stopped");
}
