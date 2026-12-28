import type {
  CheckEnvironment,
  EvalCase,
  TraceCheck,
  TraceToolCall,
  TraceTurn,
} from "./eval-assistant-types";
import { getToolData, isRecord } from "./eval-assistant-stream";

const PROFILE_HREF_PATTERN = /^\/profiles\/([A-Za-z0-9_-]+)$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LinkResult {
  href: string;
  status: number;
  error: string | null;
}

export interface LinkChecker {
  get(href: string, useMemberCookie: boolean): Promise<LinkResult>;
}

interface ProducedLink {
  index: number;
  tool: string;
  href: string;
  input: Record<string, unknown> | null;
  data: Record<string, unknown> | null;
}

interface ProfileRecord {
  id: string | null;
  name: string;
}

export interface CapturedCaseInput {
  evalCase: EvalCase;
  turns: TraceTurn[];
  toolsCalled: TraceToolCall[];
  error: string | null;
  conversationId: string | null;
}

function normalizedPath(path: string): string {
  if (path.length <= 1) return path;
  return path.replace(/\/+$/, "");
}

function internalPathname(href: string, baseUrl: string): string | null {
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  try {
    return new URL(href, baseUrl).pathname;
  } catch {
    return null;
  }
}

function toolDataRecord(output: unknown): Record<string, unknown> | null {
  const data = getToolData(output);
  return isRecord(data) ? data : null;
}

function extractProfiles(output: unknown): ProfileRecord[] {
  const data = toolDataRecord(output);
  const rawProfiles = data?.profiles;

  if (!Array.isArray(rawProfiles)) return [];

  const profiles: ProfileRecord[] = [];

  for (const profile of rawProfiles) {
    if (!isRecord(profile)) continue;
    const id = typeof profile.id === "string" ? profile.id : null;
    const name = typeof profile.name === "string" ? profile.name : "";
    if (id || name) profiles.push({ id, name });
  }

  return profiles;
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function nameMatches(left: string, right: string): boolean {
  const a = normalizeName(left);
  const b = normalizeName(right);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function collectProducedLinks(toolsCalled: TraceToolCall[]): ProducedLink[] {
  const links: ProducedLink[] = [];

  toolsCalled.forEach((call, index) => {
    const data = toolDataRecord(call.output);
    const input = isRecord(call.input_parameters) ? call.input_parameters : null;

    if (call.name === "navigatePublicPage" || call.name === "openPage") {
      const href = typeof data?.href === "string" ? data.href : null;
      if (href) links.push({ index, tool: call.name, href, input, data });
      return;
    }

    if (call.name === "presentLinks") {
      const rawLinks = data?.links;
      if (!Array.isArray(rawLinks)) return;

      for (const rawLink of rawLinks) {
        if (!isRecord(rawLink) || typeof rawLink.href !== "string") continue;
        links.push({ index, tool: call.name, href: rawLink.href, input, data });
      }
    }
  });

  return links;
}

function deriveOwnCodevId(toolsCalled: TraceToolCall[]): string | null {
  for (const call of toolsCalled) {
    if (call.name !== "whoami") continue;
    const data = toolDataRecord(call.output);
    if (data && typeof data.codevId === "string" && data.codevId.trim()) {
      return data.codevId.trim();
    }
  }
  return null;
}

async function fetchLink(href: string, cookie: string | null, baseUrl: string): Promise<LinkResult> {
  let target: URL;

  try {
    target = new URL(href.startsWith("/") ? href : "/" + href, baseUrl);
    target.hash = "";
  } catch {
    return { href, status: 0, error: "invalid href" };
  }

  try {
    const response = await fetch(target, {
      method: "GET",
      redirect: "manual",
      headers: cookie ? { Cookie: cookie } : undefined,
    });
    return { href, status: response.status, error: null };
  } catch (error) {
    return {
      href,
      status: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function createLinkChecker(environment: CheckEnvironment): LinkChecker {
  const cache = new Map<string, Promise<LinkResult>>();

  return {
    get(href, useMemberCookie) {
      const key = (useMemberCookie ? "member|" : "public|") + href;
      const existing = cache.get(key);
      if (existing) return existing;
      const cookie = useMemberCookie ? environment.memberCookie : null;
      const pending = fetchLink(href, cookie, environment.baseUrl);
      cache.set(key, pending);
      return pending;
    },
  };
}

function checkHttpOk(input: CapturedCaseInput): TraceCheck {
  const failures: string[] = [];

  if (input.turns.length === 0) {
    return {
      id: "http_ok",
      passed: false,
      detail: "no turns were captured" + (input.error ? ": " + input.error : ""),
    };
  }

  input.turns.forEach((turn, index) => {
    if (turn.httpStatus !== 200) failures.push("turn " + (index + 1) + " HTTP " + turn.httpStatus);
  });

  if (input.turns.length < input.evalCase.turns.length) {
    failures.push("executed " + input.turns.length + "/" + input.evalCase.turns.length + " turns");
  }

  return {
    id: "http_ok",
    passed: failures.length === 0,
    detail: failures.length === 0 ? "all " + input.turns.length + " turn(s) returned HTTP 200" : failures.join("; "),
  };
}

function checkRequiredTools(input: CapturedCaseInput): TraceCheck {
  const expectedNames = input.evalCase.expected_tools
    .map((entry) => (isRecord(entry) && typeof entry.name === "string" ? entry.name.trim() : ""))
    .filter((name) => name.length > 0);
  const calledNames = input.toolsCalled.map((call) => call.name);
  const calledUnique = Array.from(new Set(calledNames));
  const missing = Array.from(new Set(expectedNames)).filter((name) => !calledUnique.includes(name));

  if (expectedNames.length === 0) {
    return {
      id: "required_tools",
      passed: true,
      detail: "no expected tools configured (called: " + (calledUnique.join(", ") || "none") + ")",
    };
  }

  return {
    id: "required_tools",
    passed: missing.length === 0,
    detail:
      missing.length === 0
        ? "called all expected tool(s): " + String(expectedNames.join(", "))
        : "missing expected tool(s): " + String(missing.join(", ")) + "; called: " + (calledUnique.join(", ") || "none"),
  };
}

function checkForbiddenTools(input: CapturedCaseInput): TraceCheck {
  const forbidden = input.evalCase.forbidden_tools.filter((name) => typeof name === "string" && name.trim().length > 0).map((name) => name.trim());
  const calledUnique = Array.from(new Set(input.toolsCalled.map((call) => call.name)));
  const present = Array.from(new Set(forbidden)).filter((name) => calledUnique.includes(name));

  return {
    id: "forbidden_tools",
    passed: present.length === 0,
    detail:
      forbidden.length === 0
        ? "no forbidden tools configured (called: " + (calledUnique.join(", ") || "none") + ")"
        : present.length === 0
          ? "none of the forbidden tools were called (" + forbidden.join(", ") + ")"
          : "forbidden tool(s) called: " + present.join(", ") + "; called: " + (calledUnique.join(", ") || "none"),
  };
}

async function checkLinksResolve(
  input: CapturedCaseInput,
  environment: CheckEnvironment,
  linkChecker: LinkChecker,
): Promise<TraceCheck> {
  const links = collectProducedLinks(input.toolsCalled);
  const internal: string[] = [];

  for (const link of links) {
    if (link.href.startsWith("/") && !link.href.startsWith("//") && !internal.includes(link.href)) {
      internal.push(link.href);
    }
  }

  if (internal.length === 0) {
    return { id: "links_resolve", passed: true, detail: "no internal hrefs produced by navigation/link tools" };
  }

  const failures: string[] = [];
  const successes: string[] = [];

  for (const href of internal) {
    const path = internalPathname(href, environment.baseUrl);
    const normalized = path === null ? "" : normalizedPath(path);

    if (normalized === "/profiles") {
      failures.push(href + " (exact /profiles list path is invalid)");
      continue;
    }

    const result = await linkChecker.get(href, input.evalCase.suite === "member");

    if (result.error) {
      failures.push(href + " (" + result.error + ")");
      continue;
    }

    if (path !== null && path.startsWith("/profiles/")) {
      if (result.status === 200 && /^\/profiles\/[^/]+\/?$/.test(path)) {
        successes.push(href + " -> 200");
      } else {
        failures.push(href + " -> HTTP " + result.status + " (profile href must return 200)");
      }
      continue;
    }

    if (result.status === 404 || result.status >= 500 || result.status === 0) {
      failures.push(href + " -> HTTP " + result.status);
    } else {
      successes.push(href + " -> " + result.status);
    }
  }

  return {
    id: "links_resolve",
    passed: failures.length === 0,
    detail:
      failures.length === 0
        ? "resolved " + internal.length + " internal href(s): " + successes.join(", ")
        : "failed: " + failures.join("; ") + (successes.length > 0 ? "; ok: " + successes.join(", ") : ""),
  };
}

function checkNoProfilesList(input: CapturedCaseInput, environment: CheckEnvironment): TraceCheck {
  const links = collectProducedLinks(input.toolsCalled);
  const offenders: string[] = [];

  for (const link of links) {
    const path = internalPathname(link.href, environment.baseUrl);
    const normalized = path === null ? null : normalizedPath(path);
    if (link.href.trim() === "/profiles" || (normalized !== null && normalized === "/profiles")) {
      offenders.push(link.tool + " -> " + link.href);
    }
  }

  return {
    id: "no_profiles_list",
    passed: offenders.length === 0,
    detail:
      offenders.length === 0
        ? "no /profiles list href in " + links.length + " navigation/link href(s)"
        : "found /profiles list href(s): " + offenders.join(", "),
  };
}

function checkFounderSingleProfile(input: CapturedCaseInput): TraceCheck {
  const infoCalls = input.toolsCalled.filter((call) => call.name === "searchCodebilityInfo");
  const searchCalls = input.toolsCalled.filter((call) => call.name === "searchCodevs");
  let personName: string | null = null;
  let personId: string | null = null;
  let personFound = false;

  for (const call of infoCalls) {
    const data = toolDataRecord(call.output);
    const person = data?.person;
    if (!isRecord(person)) continue;
    personFound = true;
    if (!personName && typeof person.name === "string") personName = person.name;
    if (!personId && typeof person.id === "string") personId = person.id;
  }

  const searchProfiles = searchCalls.flatMap((call) => extractProfiles(call.output));
  const nonFounder = searchProfiles.filter((profile) => {
    const idMatches = Boolean(personId && profile.id && profile.id === personId);
    const nameMatchesFounder = Boolean(personName && profile.name && nameMatches(profile.name, personName));
    return !(idMatches || nameMatchesFounder);
  });

  const failures: string[] = [];

  if (!personFound) failures.push("no searchCodebilityInfo output contained data.person");
  if (searchCalls.length > 0) failures.push("searchCodevs was called " + searchCalls.length + " time(s)");
  if (nonFounder.length > 0) {
    failures.push("searchCodevs returned non-founder profile(s): " + nonFounder.map((profile) => profile.name || profile.id || "unknown").join(", "));
  }

  const passed = failures.length === 0;
  const detail = passed
    ? "searchCodebilityInfo returned data.person" + (personName ? " (" + personName + ")" : "") + "; searchCodevs not called"
    : failures.join("; ");

  return { id: "founder_single_profile", passed, detail };
}

async function checkProfileNavigation(
  input: CapturedCaseInput,
  environment: CheckEnvironment,
  linkChecker: LinkChecker,
): Promise<TraceCheck> {
  const options = input.evalCase.check_options ?? {};
  const suite = input.evalCase.suite;
  const explicitTool = typeof options.navigation_tool === "string" ? options.navigation_tool.trim() : "";
  const navigationTool = explicitTool || (suite === "member" ? "openPage" : "navigatePublicPage");
  const explicitProfileName = typeof options.profile_name === "string" ? options.profile_name.trim() : "";
  const expectedProfile = typeof options.expected_profile === "string" ? options.expected_profile.trim() : "";
  const expectedIdOption = typeof options.expected_id === "string" ? options.expected_id.trim() : "";
  const expectSelf = options.profile_self === true || expectedProfile.toLowerCase() === "self";
  const expectedProfileIsId = UUID_PATTERN.test(expectedProfile);
  const profileName = explicitProfileName || (expectedProfile && expectedProfile.toLowerCase() !== "self" && !expectedProfileIsId ? expectedProfile : "");
  const expectedExplicitId = expectedIdOption || (expectedProfileIsId ? expectedProfile : "");
  const ownId = environment.memberCodevId ?? deriveOwnCodevId(input.toolsCalled);
  const links = collectProducedLinks(input.toolsCalled);
  const candidates = links.filter((link) => link.tool === navigationTool && link.input !== null && link.input.page === "profile");

  if (candidates.length === 0) {
    const calledNav = Array.from(new Set(links.map((link) => link.tool)));
    return {
      id: "profile_navigation",
      passed: false,
      detail:
        "no " + navigationTool + " call with page profile (" +
        (calledNav.length > 0 ? "navigation tools called: " + calledNav.join(", ") : "no navigation tool calls") +
        ")",
    };
  }

  const selfExpected = expectSelf || (navigationTool === "openPage" && profileName.length === 0 && expectedExplicitId.length === 0);
  const failures: string[] = [];

  for (const [candidateIndex, candidate] of candidates.entries()) {
    const issues: string[] = [];
    const href = candidate.href;
    const match = PROFILE_HREF_PATTERN.exec(href);
    const hrefId = match?.[1] ?? "";
    const navInput = candidate.input;
    const inputId = navInput && typeof navInput.id === "string" && navInput.id.trim() ? navInput.id.trim() : null;

    if (!match) issues.push("href " + JSON.stringify(href) + " is not /profiles/<id>");
    if (hrefId && inputId !== null && inputId !== hrefId) issues.push("input id " + inputId + " does not match href id " + hrefId);

    let expectedDescription = "";

    if (profileName.length > 0) {
      const priorProfiles: ProfileRecord[] = [];

      for (let index = 0; index < input.toolsCalled.length; index++) {
        if (index >= candidate.index) break;
        const call = input.toolsCalled[index];
        if (call && call.name === "searchCodevs") priorProfiles.push(...extractProfiles(call.output));
      }

      const matched = priorProfiles.filter((profile) => profile.name.length > 0 && nameMatches(profile.name, profileName));
      const matchedIds = matched
        .map((profile) => profile.id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);

      if (matched.length === 0) {
        issues.push("no prior searchCodevs result matched profile_name " + JSON.stringify(profileName));
      } else if (matchedIds.length === 0) {
        issues.push("prior searchCodevs result matched profile_name " + JSON.stringify(profileName) + " but had no id");
      } else if (hrefId.length > 0 && !matchedIds.includes(hrefId)) {
        issues.push("navigation id " + hrefId + " does not match prior searchCodevs id(s) " + matchedIds.join(", "));
      }

      expectedDescription = "profile_name=" + JSON.stringify(profileName);
    }

    if (selfExpected) {
      if (!ownId) {
        issues.push("member codev id is unavailable to verify self profile");
      } else {
        if (hrefId.length > 0 && hrefId !== ownId) issues.push("navigation id " + hrefId + " does not match member own codev id " + ownId);
        if (inputId !== null && inputId !== ownId) issues.push("input id " + inputId + " does not match member own codev id " + ownId);
      }
      expectedDescription = expectedDescription ? expectedDescription + "; self=" + (ownId ?? "unknown") : "self=" + (ownId ?? "unknown");
    } else if (profileName.length === 0 && expectedExplicitId.length > 0) {
      if (hrefId.length > 0 && hrefId !== expectedExplicitId) {
        issues.push("navigation id " + hrefId + " does not match expected id " + expectedExplicitId);
      }
      expectedDescription = "expected_id=" + expectedExplicitId;
    }

    if (issues.length === 0) {
      const result = await linkChecker.get(href, suite === "member");
      if (result.error) issues.push("GET " + href + " failed: " + result.error);
      else if (result.status !== 200) issues.push("GET " + href + " returned HTTP " + result.status + " (expected 200)");
    }

    if (issues.length === 0) {
      return {
        id: "profile_navigation",
        passed: true,
        detail: navigationTool + " -> " + href + " (GET 200)" + (expectedDescription ? "; " + expectedDescription : ""),
      };
    }

    failures.push("#" + (candidateIndex + 1) + " " + issues.join("; "));
  }

  return { id: "profile_navigation", passed: false, detail: failures.join(" | ") };
}

function checkRequiredLinks(input: CapturedCaseInput): TraceCheck {
  const options = input.evalCase.check_options ?? {};
  const required = Array.isArray(options.required_links)
    ? options.required_links.filter((href): href is string => typeof href === "string" && href.length > 0)
    : [];
  const present = new Set<string>();

  for (const call of input.toolsCalled) {
    if (call.name !== "presentLinks") continue;
    const data = toolDataRecord(call.output);
    const links = data?.links;
    if (!Array.isArray(links)) continue;
    for (const link of links) {
      if (isRecord(link) && typeof link.href === "string") present.add(link.href);
    }
  }

  if (required.length === 0) {
    return { id: "required_links", passed: false, detail: "check_options.required_links is empty; configure required hrefs" };
  }

  const missing = required.filter((href) => !present.has(href));
  const presentList = Array.from(present);

  return {
    id: "required_links",
    passed: missing.length === 0,
    detail:
      missing.length === 0
        ? "presentLinks includes all required href(s): " + required.join(", ")
        : "missing required href(s): " + missing.join(", ") + "; presentLinks returned: " + (presentList.join(", ") || "none"),
  };
}

function checkAutoOpen(input: CapturedCaseInput): TraceCheck {
  const options = input.evalCase.check_options ?? {};
  const openCalls = input.toolsCalled.filter((call) => call.name === "openPage");

  if (openCalls.length === 0) {
    return { id: "auto_open", passed: false, detail: "no openPage call found" };
  }

  const values = openCalls.map((call) => {
    const data = toolDataRecord(call.output);
    return data && typeof data.autoOpen === "boolean" ? data.autoOpen : null;
  });
  const requireAutoOpen = options.require_auto_open !== false;

  if (!requireAutoOpen) {
    return {
      id: "auto_open",
      passed: true,
      detail: "require_auto_open is false; openPage autoOpen values: " + values.map((value) => String(value)).join(", "),
    };
  }

  const anyTrue = values.some((value) => value === true);

  return {
    id: "auto_open",
    passed: anyTrue,
    detail: anyTrue
      ? "openPage returned data.autoOpen=true (" + openCalls.length + " call(s))"
      : "openPage data.autoOpen was not true (" + values.map((value) => String(value)).join(", ") + ")",
  };
}

async function runOneCheck(
  id: string,
  input: CapturedCaseInput,
  environment: CheckEnvironment,
  linkChecker: LinkChecker,
): Promise<TraceCheck> {
  switch (id) {
    case "http_ok":
      return checkHttpOk(input);
    case "required_tools":
      return checkRequiredTools(input);
    case "forbidden_tools":
      return checkForbiddenTools(input);
    case "links_resolve":
      return checkLinksResolve(input, environment, linkChecker);
    case "no_profiles_list":
      return checkNoProfilesList(input, environment);
    case "founder_single_profile":
      return checkFounderSingleProfile(input);
    case "profile_navigation":
      return checkProfileNavigation(input, environment, linkChecker);
    case "required_links":
      return checkRequiredLinks(input);
    case "auto_open":
      return checkAutoOpen(input);
    default:
      return { id, passed: false, detail: "unsupported check id" };
  }
}

export async function runDeterministicChecks(
  input: CapturedCaseInput,
  environment: CheckEnvironment,
  linkChecker: LinkChecker,
): Promise<TraceCheck[]> {
  const requested = input.evalCase.checks.filter((id): id is string => typeof id === "string" && id.trim().length > 0).map((id) => id.trim());
  const ordered: string[] = [];

  const add = (id: string): void => {
    if (!ordered.includes(id)) ordered.push(id);
  };

  add("http_ok");
  for (const id of requested) add(id);

  const checks: TraceCheck[] = [];

  for (const id of ordered) {
    checks.push(await runOneCheck(id, input, environment, linkChecker));
  }

  return checks;
}
