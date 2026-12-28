import { describe, expect, it } from "vitest";

import {
  buildPublicInfoTools,
  buildPublicTools,
} from "@/lib/global/assistant/public-tools";

describe("public assistant tool surface", () => {
  it("includes the public information capabilities", () => {
    const names = Object.keys(buildPublicInfoTools());

    expect(names).toEqual([
      "navigatePublicPage",
      "searchCodevs",
      "recommendCodevs",
      "searchCodebilityInfo",
      "checkCallAvailability",
      "bookCall",
    ]);
  });

  it("keeps writes and member tools out of the public surface", () => {
    const names = Object.keys(buildPublicTools());

    expect(names).not.toContain("executeProposal");
    expect(names).not.toContain("createTask");
    expect(names).not.toContain("listApplicants");
    expect(names).not.toContain("whoami");
    expect(names).not.toContain("openPage");
  });

  it("keeps the existing public tools", () => {
    const names = Object.keys(buildPublicTools());

    expect(names).toEqual(
      expect.arrayContaining([
        "search_faq",
        "list_services",
        "list_public_projects",
        "find_public_profiles",
        "get_contact_details",
      ]),
    );
  });
});

describe("get_contact_details", () => {
  it("returns the general and legal contact emails", async () => {
    const execute = buildPublicTools().get_contact_details.execute as unknown as () => Promise<{
      email: string;
      legalEmail: string;
      paths: { contact: string };
    }>;

    const result = await execute();

    expect(result.email).toBe("hello@codebility.tech");
    expect(result.legalEmail).toBe("codebility.dev@gmail.com");
    expect(result.paths.contact).toBe("/#contact");
  });
});

describe("navigatePublicPage", () => {
  interface NavEnvelope {
    data: { href: string; label: string; autoOpen: boolean } | null;
    error?: { code: string };
  }

  const navigate = buildPublicInfoTools().navigatePublicPage
    .execute as unknown as (input: {
    page: string;
    id?: string;
  }) => Promise<NavEnvelope>;

  it("returns valid allowlisted pages", async () => {
    const result = await navigate({ page: "codevs" });

    expect(result.error).toBeUndefined();
    expect(result.data).toMatchObject({
      href: "/codevs",
      label: "CoDev program",
      autoOpen: false,
    });
  });

  it("opens a specific profile by id instead of the removed profiles list", async () => {
    const result = await navigate({ page: "profile", id: "david-uuid" });

    expect(result.error).toBeUndefined();
    expect(result.data).toEqual({
      href: "/profiles/david-uuid",
      label: "View profile",
      autoOpen: false,
    });
  });

  it("rejects a profile page without a valid id", async () => {
    const missing = await navigate({ page: "profile" });

    expect(missing.data).toBeNull();
    expect(missing.error?.code).toBe("VALIDATION_FAILED");

    const unsafe = await navigate({ page: "profile", id: "../admin" });

    expect(unsafe.data).toBeNull();
    expect(unsafe.error?.code).toBe("VALIDATION_FAILED");
  });
});
