import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as dotenv from "dotenv";

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export function loadEnv(): void {
  dotenv.config({
    path: [join(appRoot, ".env.local"), join(appRoot, ".env")],
    quiet: true,
  });
}
