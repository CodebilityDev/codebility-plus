import { describe, expect, it } from "vitest";

import type { UIMessage } from "ai";

import {
  collectAutoOpenTargets,
  readLinksOutput,
  readNavigationOutput,
} from "@/components/global/assistant/assistant-navigation";

function envelope(data: Record<string, unknown>) {
  return { data, meta: { tookMs: 1, cached: false, version: 1 } };
}

function openPageMessage(parts: Record<string, unknown>[]): UIMessage {
  return {
    id: "assistant-1",
    role: "assistant",
    parts,
  } as unknown as UIMessage;
}

function openPagePart(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    type: "tool-openPage",
    toolCallId: "call-1",
    state: "output-available",
    input: { page: "kanban", autoOpen: true },
    output: envelope({ href: "/home/kanban", label: "Kanban", autoOpen: true }),
    ...overrides,
  };
}

describe("readNavigationOutput", () => {
  it("reads a safe allowlisted navigation envelope", () => {
    expect(
      readNavigationOutput(
        envelope({ href: "/home/kanban", label: "Kanban", autoOpen: true }),
      ),
    ).toEqual({ href: "/home/kanban", label: "Kanban", autoOpen: true });
  });

  it("only auto-opens on an explicit true", () => {
    expect(
      readNavigationOutput(
        envelope({ href: "/home/projects", label: "Projects", autoOpen: "true" }),
      ),
    ).toEqual({ href: "/home/projects", label: "Projects", autoOpen: false });

    expect(
      readNavigationOutput(envelope({ href: "/home/projects", label: "Projects" })),
    ).toEqual({ href: "/home/projects", label: "Projects", autoOpen: false });
  });

  it("rejects external and unsafe hrefs", () => {
    for (const href of [
      "https://evil.example/home",
      "//evil.example/home",
      "javascript:alert(1)",
      "data:text/html,hi",
      "/admin",
      "/home/../admin",
      " home/kanban",
    ]) {
      expect(
        readNavigationOutput(envelope({ href, label: "Kanban", autoOpen: true })),
      ).toBeNull();
    }
  });

  it("rejects malformed or empty output", () => {
    expect(readNavigationOutput(null)).toBeNull();
    expect(readNavigationOutput({})).toBeNull();
    expect(readNavigationOutput({ data: null })).toBeNull();
    expect(readNavigationOutput(envelope({ label: "Kanban" }))).toBeNull();
    expect(
      readNavigationOutput(envelope({ href: "/home/kanban", label: "   " })),
    ).toBeNull();
    expect(
      readNavigationOutput(envelope({ href: "/home/kanban", label: 42 })),
    ).toBeNull();
  });
});

describe("readLinksOutput", () => {
  it("reads safe internal and external A2UI link envelopes", () => {
    expect(
      readLinksOutput(
        envelope({
          links: [
            { href: "/home/projects", label: "Projects" },
            { href: "https://codebility.dev", label: "Codebility" },
          ],
        }),
      ),
    ).toEqual({
      links: [
        { href: "/home/projects", label: "Projects" },
        { href: "https://codebility.dev/", label: "Codebility" },
      ],
    });
  });

  it("drops unsafe and duplicate links and caps the list", () => {
    const links = [
      { href: "/home/projects", label: "Projects" },
      { href: "/home/projects", label: "Projects again" },
      { href: "javascript:alert(1)", label: "Bad" },
      { href: "//evil.example", label: "Bad" },
      ...Array.from({ length: 6 }, (_, index) => ({
        href: "/home?tab=" + index,
        label: "Tab " + index,
      })),
    ];

    const output = readLinksOutput(envelope({ links }));

    expect(output?.links).toHaveLength(5);
    expect(output?.links[0]).toEqual({
      href: "/home/projects",
      label: "Projects",
    });
  });

  it("rejects malformed link output", () => {
    expect(readLinksOutput(null)).toBeNull();
    expect(readLinksOutput(envelope({ links: [] }))).toBeNull();
    expect(
      readLinksOutput(envelope({ links: [{ href: "/home", label: 42 }] })),
    ).toBeNull();
  });
});

describe("collectAutoOpenTargets", () => {
  it("collects auto-open targets from static and dynamic tool parts", () => {
    const messages = [
      openPageMessage([
        openPagePart(),
        {
          type: "dynamic-tool",
          toolName: "openPage",
          toolCallId: "call-2",
          state: "output-available",
          input: {},
          output: envelope({
            href: "/home/projects",
            label: "Projects",
            autoOpen: true,
          }),
        },
      ]),
    ];

    expect(collectAutoOpenTargets(messages, new Set())).toEqual([
      { toolCallId: "call-1", href: "/home/kanban" },
      { toolCallId: "call-2", href: "/home/projects" },
    ]);
  });

  it("never returns non-auto, unsafe or still-streaming results", () => {
    const messages = [
      openPageMessage([
        openPagePart({
          output: envelope({
            href: "/home/kanban",
            label: "Kanban",
            autoOpen: false,
          }),
        }),
        openPagePart({
          toolCallId: "call-2",
          output: envelope({
            href: "https://evil.example",
            label: "Kanban",
            autoOpen: true,
          }),
        }),
        openPagePart({ toolCallId: "call-3", state: "input-available" }),
        openPagePart({
          toolCallId: "call-4",
          output: envelope({ href: "/home/kanban", label: "Kanban", autoOpen: true }),
        }),
        {
          type: "tool-getMyWork",
          toolCallId: "call-5",
          state: "output-available",
          input: {},
          output: envelope({ href: "/home/kanban", label: "Kanban" }),
        },
      ]),
    ];

    expect(collectAutoOpenTargets(messages, new Set())).toEqual([
      { toolCallId: "call-4", href: "/home/kanban" },
    ]);
  });

  it("deduplicates tool call ids within a transcript", () => {
    const messages = [
      openPageMessage([openPagePart()]),
      openPageMessage([openPagePart()]),
    ];

    expect(collectAutoOpenTargets(messages, new Set())).toEqual([
      { toolCallId: "call-1", href: "/home/kanban" },
    ]);
  });

  it("skips calls that were already opened", () => {
    const messages = [openPageMessage([openPagePart()])];

    expect(collectAutoOpenTargets(messages, new Set(["call-1"]))).toEqual([]);
  });
});
