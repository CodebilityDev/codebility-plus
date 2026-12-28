import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const rows = [
    {
      id: "react-dev",
      first_name: "Rita",
      last_name: "Reyes",
      image_url: null,
      display_position: "Frontend Developer",
      availability_status: true,
      tech_stacks: ["React", "TypeScript"],
      role_id: 2,
      landing_rank_score: 90,
    },
    {
      id: "vue-dev",
      first_name: "Vic",
      last_name: "Ramos",
      image_url: null,
      display_position: "Frontend Developer",
      availability_status: true,
      tech_stacks: ["Vue", "JavaScript"],
      role_id: 2,
      landing_rank_score: 60,
    },
    {
      id: "backend-dev",
      first_name: "Bea",
      last_name: "Cruz",
      image_url: null,
      display_position: "Backend Developer",
      availability_status: true,
      tech_stacks: ["Node.js", "PostgreSQL"],
      role_id: 2,
      landing_rank_score: 70,
    },
    {
      id: "founder",
      first_name: "Jzeff",
      last_name: "Somera",
      image_url: null,
      display_position: "CEO/Founder",
      availability_status: true,
      tech_stacks: ["Tailwind"],
      role_id: 1,
      landing_rank_score: 100,
    },
  ];
  const getCachedPublicCodevRoster = vi.fn(() => Promise.resolve(rows));

  return { rows, getCachedPublicCodevRoster };
});

vi.mock("@/lib/global/profiles-listing-cached", () => ({
  getCachedPublicCodevRoster: mocks.getCachedPublicCodevRoster,
}));

import {
  recommendPublicCodevs,
  searchPublicCodevs,
} from "@/lib/global/assistant/public-codevs";

describe("recommendPublicCodevs", () => {
  it("returns no recommendations for 'quantum flux capacitor on Mars'", async () => {
    const recommendations = await recommendPublicCodevs({
      needs: "quantum flux capacitor on Mars",
    });

    expect(recommendations).toEqual([]);
  });

  it("recommends the React dev for a React dashboard need and names the skill", async () => {
    const recommendations = await recommendPublicCodevs({
      needs: "React dashboard",
      skills: ["React"],
    });

    expect(recommendations.map((codev) => codev.id)).toEqual(["react-dev"]);
    expect(recommendations[0]?.reason).toContain("React");
  });

  it("does not recommend anyone for a role match alone", async () => {
    const recommendations = await recommendPublicCodevs({
      needs: "quantum flux capacitor on Mars",
      role: "Frontend",
    });

    expect(recommendations).toEqual([]);
  });

  it("labels a need-only match honestly", async () => {
    const recommendations = await recommendPublicCodevs({ needs: "React dashboard" });

    expect(recommendations.map((codev) => codev.id)).toEqual(["react-dev"]);
    expect(recommendations[0]?.reason).toBe("Matches your project needs");
  });

  it("never emits the old engagement suffix", async () => {
    const recommendations = await recommendPublicCodevs({
      needs: "React dashboard",
      skills: ["React"],
    });

    expect(recommendations[0]?.reason).not.toContain("Ranked highly for engagement");
    expect(recommendations[0]?.reason).not.toBe("Strong engagement record");
  });
});

describe("searchPublicCodevs", () => {
  it("still finds the matching profile for a query", async () => {
    const profiles = await searchPublicCodevs({ query: "React" });

    expect(profiles.map((profile) => profile.id)).toContain("react-dev");
    expect(profiles.map((profile) => profile.id)).not.toContain("founder");
  });

  it("returns no profiles when the query matches nobody", async () => {
    const profiles = await searchPublicCodevs({
      query: "quantum flux capacitor",
    });

    expect(profiles).toEqual([]);
  });

  it("returns only the founder when searching for a founder", async () => {
    const profiles = await searchPublicCodevs({ query: "founder" });

    expect(profiles.map((profile) => profile.id)).toEqual(["founder"]);
    expect(profiles).toHaveLength(1);
  });
});

describe("cached roster", () => {
  it("reads the roster from the cache for search and recommendations", async () => {
    mocks.getCachedPublicCodevRoster.mockClear();

    await searchPublicCodevs({ query: "React" });
    await recommendPublicCodevs({ needs: "React dashboard" });

    expect(mocks.getCachedPublicCodevRoster).toHaveBeenCalledTimes(2);
  });
});
