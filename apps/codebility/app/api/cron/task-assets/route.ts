import { connection } from "next/server";

import { cleanupUnusedTaskAssets } from "@/lib/global/kanban-task-assets";

const NO_STORE = { "cache-control": "no-store" };

function readSecret(request: Request): string | null {
  const authorization = request.headers.get("authorization")?.trim();

  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    if (match?.[1]) return match[1].trim();
  }

  const headerSecret = request.headers.get("x-cron-secret")?.trim();
  if (headerSecret) return headerSecret;
  return null;
}

export async function GET(request: Request): Promise<Response> {
  await connection();

  if (process.env.NODE_ENV === "production") {
    const expected = process.env.CRON_SECRET?.trim();
    const provided = readSecret(request);

    if (!expected || !provided || provided !== expected) {
      return Response.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE },
      );
    }
  }

  try {
    const result = await cleanupUnusedTaskAssets();

    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    console.error("Task asset cleanup failed:", error);

    return Response.json(
      { error: "Task asset cleanup failed." },
      { status: 500, headers: NO_STORE },
    );
  }
}
