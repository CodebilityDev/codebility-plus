import { describe, expect, it } from "vitest";

import { getAssistantLauncherPositionClass } from "@/components/global/assistant/assistant-launcher-position";

describe("getAssistantLauncherPositionClass", () => {
  it("lifts the mobile launcher above the shared bottom navigation when requested", () => {
    expect(getAssistantLauncherPositionClass(true)).toContain("4.75rem");
    expect(getAssistantLauncherPositionClass(false)).toContain("0.5rem");
  });
});
