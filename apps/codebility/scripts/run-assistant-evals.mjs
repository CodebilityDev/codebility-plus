import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(scriptDir, "..");
const evalsDir = path.join(appRoot, "evals", "assistant");

dotenv.config({
  path: [path.join(appRoot, ".env.local"), path.join(appRoot, ".env")],
  quiet: true,
});

const args = process.argv.slice(2);
const separatorIndex = args.indexOf("--");
const ownArgs = separatorIndex >= 0 ? args.slice(0, separatorIndex) : args;
const pytestArgs = separatorIndex >= 0 ? args.slice(separatorIndex + 1) : [];
const skipCapture = ownArgs.includes("--skip-capture");
const suiteIndex = ownArgs.indexOf("--suite");
const suite =
  suiteIndex >= 0 && ownArgs[suiteIndex + 1]
    ? ownArgs[suiteIndex + 1]
    : undefined;

function run(command, commandArgs, env) {
  const result = spawnSync(command, commandArgs, {
    cwd: appRoot,
    env,
    stdio: "inherit",
  });

  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const env = {
  ...process.env,
  DEEPEVAL_TELEMETRY_OPT_OUT: "YES",
  ...(suite && suite !== "all" ? { ASSISTANT_EVAL_SUITE: suite } : {}),
};

if (!skipCapture) {
  const captureArgs = [
    path.join(appRoot, "node_modules", "tsx", "dist", "cli.mjs"),
    path.join(scriptDir, "eval-assistant.ts"),
  ];

  if (suite && suite !== "all") {
    captureArgs.push("--suite", suite);
  }

  run(process.execPath, captureArgs, env);
}

const pythonCandidates = [
  process.env.ASSISTANT_EVAL_PYTHON
    ? path.resolve(appRoot, process.env.ASSISTANT_EVAL_PYTHON)
    : null,
  path.join(evalsDir, ".venv", "Scripts", "python.exe"),
  path.join(evalsDir, ".venv", "bin", "python"),
  path.join(evalsDir, ".venv", "bin", "python3"),
].filter(Boolean);

const python =
  pythonCandidates.find((candidate) => existsSync(candidate)) ?? "python";

run(
  python,
  [
    "-m",
    "pytest",
    path.join(evalsDir, "test_assistant.py"),
    "-v",
    ...pytestArgs,
  ],
  env,
);
