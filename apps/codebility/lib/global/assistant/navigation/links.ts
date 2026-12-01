export type AssistantLinkTarget =
  | { kind: "internal"; href: string }
  | { kind: "external"; href: string };

const INTERNAL_ORIGIN = "https://assistant.invalid";

const INTERNAL_PATH_PREFIXES = [
  "/home",
  "/profiles",
  "/codevs",
  "/careers",
  "/services",
  "/faq",
  "/contact",
  "/bookacall",
  "/hire-a-codev",
  "/proposal",
  "/privacy-policy",
  "/terms-and-conditions",
  "/ai-integration",
  "/nda-signing",
  "/auth/sign-in",
  "/auth/sign-up",
];

function hasUnsafeCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);

    if (code <= 0x20 || code === 0x7f || character === "\\") {
      return true;
    }
  }

  return false;
}

function isInternalPath(pathname: string): boolean {
  if (pathname === "/") return true;

  return INTERNAL_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/"),
  );
}

function resolveInternalHref(value: string): AssistantLinkTarget | null {
  if (!value.startsWith("/") || value.startsWith("//")) return null;

  try {
    const url = new URL(value, INTERNAL_ORIGIN);

    if (url.origin !== INTERNAL_ORIGIN) return null;
    if (!isInternalPath(url.pathname)) return null;

    return { kind: "internal", href: url.pathname + url.search + url.hash };
  } catch {
    return null;
  }
}

function resolveExternalHref(value: string): AssistantLinkTarget | null {
  try {
    const url = new URL(value);

    if (url.protocol !== "https:" || !url.hostname) return null;
    if (url.username || url.password) return null;

    return { kind: "external", href: url.href };
  } catch {
    return null;
  }
}

export function resolveAssistantLinkHref(
  raw: string,
): AssistantLinkTarget | null {
  const value = raw.trim();

  if (!value || hasUnsafeCharacters(value)) return null;

  if (value.toLowerCase().startsWith("https://")) {
    return resolveExternalHref(value);
  }

  return resolveInternalHref(value);
}
