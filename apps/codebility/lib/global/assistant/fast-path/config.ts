import "server-only";

export type FastPathMode = "off" | "read" | "read_write";

export const DEFAULT_FAST_PATH_MODE: FastPathMode = "read_write";

export function parseFastPathMode(value: string | undefined): FastPathMode {
  if (value === "off" || value === "read" || value === "read_write") {
    return value;
  }

  return DEFAULT_FAST_PATH_MODE;
}

export function getFastPathMode(): FastPathMode {
  return parseFastPathMode(process.env.ASSISTANT_FAST_PATH);
}

export function canUseFastRead(mode: FastPathMode): boolean {
  return mode !== "off";
}

export function canUseFastWrite(mode: FastPathMode): boolean {
  return mode === "read_write";
}
