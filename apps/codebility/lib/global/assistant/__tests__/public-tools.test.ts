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
