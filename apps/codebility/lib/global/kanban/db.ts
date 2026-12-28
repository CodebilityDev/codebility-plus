import pg from "pg";

const globalForKanban = globalThis as unknown as {
  kanbanPgPool?: pg.Pool;
};

function needsSsl(connectionString: string) {
  return !/sslmode=disable/i.test(connectionString) &&
    !/@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(connectionString);
}

export function getKanbanPool(): pg.Pool {
  if (!globalForKanban.kanbanPgPool) {
    const connectionString = process.env.CONNECTION_STRING;

    if (!connectionString) {
      throw new Error("CONNECTION_STRING is required for Kanban queue access.");
    }

    const ssl = needsSsl(connectionString)
      ? { rejectUnauthorized: false }
      : undefined;

    const pool = new pg.Pool({
      connectionString,
      ssl,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    });

    pool.on("error", (error) => {
      console.error("[kanban-db] idle postgres client error", error);
    });

    globalForKanban.kanbanPgPool = pool;
  }

  return globalForKanban.kanbanPgPool;
}

export async function closeKanbanPool(): Promise<void> {
  const pool = globalForKanban.kanbanPgPool;
  globalForKanban.kanbanPgPool = undefined;
  if (pool) await pool.end();
}
