import { describe, expect, it } from "vitest";

import {
  ASSISTANT_MOBILE_FULLSCREEN_CLASS,
  ASSISTANT_MOBILE_QUERY,
  isAssistantMobileModal,
  shouldShowAssistantLauncher,
} from "@/components/global/assistant/assistant-mobile-layout";

describe("assistant mobile layout", () => {
  it("targets the mobile viewport range", () => {
    expect(ASSISTANT_MOBILE_QUERY).toBe(
      "(min-width: 300px) and (max-width: 639px)",
    );
  });

  it("defines full-screen mobile overrides above the mobile navigation", () => {
    for (const token of [
      "mobile:inset-0",
      "mobile:z-[70]",
      "mobile:h-[100dvh]",
      "mobile:w-full",
      "mobile:max-w-none",
      "mobile:rounded-none",
      "mobile:border-0",
      "mobile:pb-[env(safe-area-inset-bottom)]",
      "mobile:pt-[env(safe-area-inset-top)]",
    ]) {
      expect(ASSISTANT_MOBILE_FULLSCREEN_CLASS).toContain(token);
    }
  });

  it("hides the launcher only while the mobile chat is open", () => {
    expect(shouldShowAssistantLauncher({ compact: true, open: true })).toBe(
      false,
    );
    expect(shouldShowAssistantLauncher({ compact: true, open: false })).toBe(
      true,
    );
    expect(shouldShowAssistantLauncher({ compact: false, open: true })).toBe(
      true,
    );
    expect(shouldShowAssistantLauncher({ compact: false, open: false })).toBe(
      true,
    );
  });

  it("activates the modal only for closable mobile non-embedded panels", () => {
    expect(
      isAssistantMobileModal({ compact: true, embedded: false, closable: true }),
    ).toBe(true);
    expect(
      isAssistantMobileModal({ compact: false, embedded: false, closable: true }),
    ).toBe(false);
    expect(
      isAssistantMobileModal({ compact: true, embedded: true, closable: true }),
    ).toBe(false);
    expect(
      isAssistantMobileModal({ compact: true, embedded: false, closable: false }),
    ).toBe(false);
  });
});
