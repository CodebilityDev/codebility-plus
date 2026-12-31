import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mediaState, dynamicState } = vi.hoisted(() => ({
  mediaState: { mobile: true },
  dynamicState: { loading: null as (() => ReactNode) | null },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/home",
}));

vi.mock("next/dynamic", () => ({
  default: (_loader: unknown, options?: { loading?: () => ReactNode }) => {
    dynamicState.loading = options?.loading ?? null;

    return function DynamicAssistantPanel({
      onClose,
    }: {
      onClose?: () => void;
    }) {
      return (
        <div data-testid="assistant-panel">
          <button type="button" onClick={onClose}>
            Close fake panel
          </button>
        </div>
      );
    };
  },
}));

vi.mock("@/hooks/global/useAssistantIdentity", () => ({
  useAssistantIdentity: () => ({ userId: "user-1", ready: true }),
}));

vi.mock("@/hooks/global/useMediaQuery", () => ({
  useMediaQuery: (query: string) =>
    query === "(min-width: 300px) and (max-width: 639px)"
      ? mediaState.mobile
      : false,
}));

vi.mock("@/components/global/assistant/use-menu-open", () => ({
  useMenuOpen: () => false,
}));

vi.mock("@/components/global/assistant/AssistantSlime", () => ({
  AssistantSlime: () => <div data-testid="assistant-slime" />,
}));

vi.mock("@/components/global/assistant/AssistantNudge", () => ({
  AssistantNudge: () => null,
}));

import { AssistantWidget } from "@/components/global/assistant/AssistantWidget";

describe("AssistantWidget mobile full-screen chat", () => {
  beforeEach(() => {
    mediaState.mobile = true;
    window.sessionStorage.clear();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });

  it("hides the floating launcher while the mobile chat is open and restores it on close", () => {
    render(<AssistantWidget />);

    const openButton = screen.getByRole("button", { name: "Open MOCHI" });

    openButton.focus();
    fireEvent.click(openButton);

    expect(screen.getByTestId("assistant-panel")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /MOCHI/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("assistant-slime")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close fake panel" }));

    expect(screen.queryByTestId("assistant-panel")).not.toBeInTheDocument();

    const reopened = screen.getByRole("button", { name: "Open MOCHI" });

    expect(reopened).toBeInTheDocument();
    expect(reopened).toHaveFocus();
  });

  it("focuses the launcher when the dialog closes and the previous focus was body", () => {
    render(<AssistantWidget />);

    fireEvent.click(screen.getByRole("button", { name: "Open MOCHI" }));

    expect(document.activeElement).toBe(document.body);

    fireEvent.click(screen.getByRole("button", { name: "Close fake panel" }));

    expect(screen.getByRole("button", { name: "Open MOCHI" })).toHaveFocus();
  });

  it("keeps the launcher visible while the desktop panel is open and closed", () => {
    mediaState.mobile = false;

    render(<AssistantWidget />);

    fireEvent.click(screen.getByRole("button", { name: "Open MOCHI" }));

    expect(screen.getByTestId("assistant-panel")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close MOCHI" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close MOCHI" }));

    expect(screen.queryByTestId("assistant-panel")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open MOCHI" }),
    ).toBeInTheDocument();
  });

  it("renders the mobile loading placeholder full-screen while keeping desktop placement", () => {
    if (!dynamicState.loading) {
      throw new Error("Loading placeholder was not captured");
    }

    const { container } = render(<>{dynamicState.loading()}</>);
    const placeholder = container.firstElementChild;

    if (!(placeholder instanceof HTMLElement)) {
      throw new Error("Loading placeholder was not rendered");
    }

    expect(placeholder).toHaveClass(
      "fixed",
      "z-[60]",
      "rounded-[26px]",
      "mobile:inset-0",
      "mobile:z-[70]",
      "mobile:h-[100dvh]",
      "mobile:w-full",
      "mobile:max-w-none",
      "mobile:rounded-none",
      "mobile:border-0",
      "mobile:pb-[env(safe-area-inset-bottom)]",
      "mobile:pt-[env(safe-area-inset-top)]",
      "mobile:bg-[#0b0813]",
    );
  });
});
