import { describe, expect, it } from "vitest";

import {
  A2UI_LINK_ACTION,
  buildLinkSurfaceMessages,
  normalizeA2UILinks,
} from "@/components/global/assistant/a2ui/links";

describe("A2UI link surface", () => {
  it("normalizes safe links and removes duplicates", () => {
    expect(
      normalizeA2UILinks([
        { label: "Projects", href: "/home/projects" },
        { label: "Projects again", href: "/home/projects" },
        { label: "External", href: "https://codebility.dev" },
        { label: "Unsafe", href: "javascript:alert(1)" },
        { label: "Bad", href: "//evil.example" },
      ]),
    ).toEqual([
      { label: "Projects", href: "/home/projects" },
      { label: "External", href: "https://codebility.dev/" },
    ]);
  });

  it("builds a v1 surface with a validated action", () => {
    const messages = buildLinkSurfaceMessages("surface-1", [
      { label: "Projects", href: "/home/projects" },
    ]) as {
      version: string;
      createSurface: {
        surfaceId: string;
        catalogId: string;
        components: Record<string, unknown>[];
      };
    }[];

    expect(messages).toHaveLength(1);
    expect(messages[0]?.version).toBe("1.0");
    expect(messages[0]?.createSurface.surfaceId).toBe("surface-1");
    expect(messages[0]?.createSurface.catalogId).toContain("catalog.json");

    const button = messages[0]?.createSurface.components.find(
      (component) => component.component === "Button",
    );
    expect(button?.action).toEqual({
      event: {
        name: A2UI_LINK_ACTION,
        context: { href: "/home/projects" },
      },
    });
  });

  it("returns a valid empty surface when every link is unsafe", () => {
    const messages = buildLinkSurfaceMessages("surface-1", [
      { label: "Bad", href: "javascript:alert(1)" },
    ]) as { createSurface: { components: unknown[] } }[];

    expect(messages[0]?.createSurface.components).toHaveLength(1);
  });

  it("caps a surface at five links", () => {
    const messages = buildLinkSurfaceMessages(
      "surface-1",
      Array.from({ length: 8 }, (_, index) => ({
        label: "Link " + index,
        href: "/home?tab=" + index,
      })),
    ) as { createSurface: { components: { component: string }[] } }[];

    expect(
      messages[0]?.createSurface.components.filter(
        (component) => component.component === "Button",
      ),
    ).toHaveLength(5);
  });
});
