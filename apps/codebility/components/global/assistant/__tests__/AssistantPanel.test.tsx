import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";

import { getAssistantFocusableElements } from "@/components/global/assistant/assistant-mobile-layout";

const {
  mediaState,
  chatState,
  onCloseMock,
  router,
  sendMessageMock,
  setMessagesMock,
  addToolApprovalResponseMock,
  clearErrorMock,
} = vi.hoisted(() => ({
  mediaState: { compact: true },
  chatState: { messages: [] as UIMessage[] },
  onCloseMock: vi.fn(),
  router: { push: vi.fn() },
  sendMessageMock: vi.fn(),
  setMessagesMock: vi.fn(),
  addToolApprovalResponseMock: vi.fn(),
  clearErrorMock: vi.fn(),
}));

vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    messages: chatState.messages,
    status: "ready",
    error: undefined,
    sendMessage: sendMessageMock,
    setMessages: setMessagesMock,
    addToolApprovalResponse: addToolApprovalResponseMock,
    clearError: clearErrorMock,
  }),
}));

vi.mock("ai", () => ({
  DefaultChatTransport: class {},
  isToolUIPart: () => false,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/home/kanban",
  useRouter: () => router,
}));

vi.mock("@/hooks/global/useMediaQuery", () => ({
  useMediaQuery: () => mediaState.compact,
}));

vi.mock("@/components/global/assistant/AssistantSlime", () => ({
  AssistantSlime: () => <div data-testid="assistant-slime" />,
}));

vi.mock("@/components/global/assistant/AssistantTranscript", () => ({
  AssistantTranscript: () => <div data-testid="assistant-transcript" />,
}));

vi.mock("@/components/global/assistant/AssistantProposalCard", () => ({
  readFastProposalData: () => null,
}));

import { AssistantPanel } from "@/components/global/assistant/AssistantPanel";

function renderPanel(
  overrides: Partial<ComponentProps<typeof AssistantPanel>> = {},
) {
  return render(
    <AssistantPanel
      variant="member"
      userId="user-1"
      panelId="panel-1"
      titleId="title-1"
      onClose={onCloseMock}
      {...overrides}
    />,
  );
}

function CloseHarness() {
  const [open, setOpen] = useState(true);

  return open ? (
    <AssistantPanel
      variant="member"
      userId="user-1"
      panelId="panel-1"
      titleId="title-1"
      onClose={() => setOpen(false)}
    />
  ) : null;
}

describe("AssistantPanel mobile full-screen chat", () => {
  beforeEach(() => {
    mediaState.compact = true;
    chatState.messages = [
      {
        id: "msg-1",
        role: "user",
        parts: [{ type: "text", text: "Hello MOCHI" }],
      },
    ];
    onCloseMock.mockReset();
    router.push.mockReset();
    sendMessageMock.mockReset();
    setMessagesMock.mockReset();
    addToolApprovalResponseMock.mockReset();
    clearErrorMock.mockReset();
    document.body.style.overflow = "";
    document.body.style.overscrollBehavior = "";
    window.sessionStorage.clear();
  });

  afterEach(() => {
    document.body.style.overflow = "";
    document.body.style.overscrollBehavior = "";
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders a modal full-screen floating panel on mobile with back, clear, and composer controls", () => {
    renderPanel();

    const dialog = screen.getByRole("dialog");
    const back = screen.getByRole("button", { name: "Back" });

    expect(dialog).toHaveAttribute("aria-labelledby", "title-1");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass(
      "fixed",
      "bottom-[calc(var(--cb-space-24)+5.5rem)]",
      "right-4",
      "z-[60]",
      "h-[min(38rem,calc(100dvh-10rem))]",
      "w-[min(26rem,calc(100vw-1.5rem))]",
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
    );
    expect(screen.getByRole("heading", { name: "MOCHI" })).toBeInTheDocument();
    expect(screen.getByTestId("assistant-slime")).toBeInTheDocument();
    expect(screen.getByTestId("assistant-transcript")).toBeInTheDocument();
    expect(screen.getByLabelText("Message MOCHI")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Send message" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Clear conversation" }),
    ).toBeInTheDocument();
    expect(back).toHaveFocus();
    expect(back.querySelector("svg")).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: "Close MOCHI" }),
    ).not.toBeInTheDocument();

    fireEvent.click(back);
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });

  it("keeps clearing the conversation available on mobile", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);

    renderPanel({ variant: "public", userId: null });

    fireEvent.click(
      screen.getByRole("button", { name: "Clear conversation" }),
    );

    expect(confirmSpy).toHaveBeenCalledWith("Clear this conversation?");
    expect(setMessagesMock).toHaveBeenCalledWith([]);
  });

  it("makes background body children inert and locks body scroll while the mobile dialog is open", () => {
    document.body.style.overflow = "clip";
    document.body.style.overscrollBehavior = "auto";

    const first = render(<div data-testid="background-first" />);
    const second = render(<div data-testid="background-second" />);

    first.container.setAttribute("inert", "");

    const { unmount } = renderPanel();

    expect(first.container).toHaveAttribute("inert");
    expect(second.container).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.overscrollBehavior).toBe("none");

    unmount();

    expect(first.container).toHaveAttribute("inert");
    expect(second.container).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("clip");
    expect(document.body.style.overscrollBehavior).toBe("auto");
  });

  it("traps Tab and Shift+Tab inside the mobile dialog with Back focused first", () => {
    chatState.messages = [];

    renderPanel();

    const dialog = screen.getByRole("dialog");
    const back = screen.getByRole("button", { name: "Back" });
    const textarea = screen.getByLabelText("Message MOCHI");
    const focusables = getAssistantFocusableElements(dialog);

    expect(back).toHaveFocus();
    expect(focusables[0]).toBe(back);
    expect(focusables.at(-1)).toBe(textarea);
    expect(
      screen.getByRole("button", { name: "Send message" }),
    ).toBeDisabled();

    fireEvent.keyDown(back, { key: "Tab", shiftKey: true });
    expect(textarea).toHaveFocus();

    fireEvent.keyDown(textarea, { key: "Tab" });
    expect(back).toHaveFocus();

    back.blur();
    expect(document.activeElement).toBe(document.body);

    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(back).toHaveFocus();
  });

  it("restores the page inert state and scroll when the mobile dialog closes", () => {
    document.body.style.overflow = "clip";
    document.body.style.overscrollBehavior = "auto";

    const background = render(<div data-testid="close-background" />);

    render(<CloseHarness />);

    expect(background.container).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(background.container).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("clip");
    expect(document.body.style.overscrollBehavior).toBe("auto");
  });

  it("cleans up the modal state when the viewport resizes to desktop", () => {
    const background = render(<div data-testid="resize-background" />);
    const panel = renderPanel();

    expect(background.container).toHaveAttribute("inert");
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");

    mediaState.compact = false;
    panel.rerender(
      <AssistantPanel
        variant="member"
        userId="user-1"
        panelId="panel-1"
        titleId="title-1"
        onClose={onCloseMock}
      />,
    );

    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-modal");
    expect(background.container).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(
      screen.queryByRole("button", { name: "Back" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close MOCHI" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Message MOCHI")).toHaveFocus();
  });

  it("keeps desktop floating panel behavior and Escape close semantics non-modal", () => {
    mediaState.compact = false;

    const background = render(<div data-testid="desktop-background" />);

    renderPanel();

    const dialog = screen.getByRole("dialog");
    const textarea = screen.getByLabelText("Message MOCHI");

    expect(dialog).not.toHaveAttribute("aria-modal");
    expect(dialog).toHaveClass(
      "fixed",
      "right-4",
      "z-[60]",
      "rounded-[26px]",
      "mobile:inset-0",
    );
    expect(background.container).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(textarea).toHaveFocus();
    expect(
      screen.queryByRole("button", { name: "Back" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close MOCHI" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(textarea, { key: "Tab" });
    expect(textarea).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Close MOCHI" }));
    expect(onCloseMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCloseMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the embedded /mochi panel presentation non-modal and unchanged", () => {
    const background = render(<div data-testid="embedded-background" />);

    renderPanel({
      presentation: "embedded",
      showClose: false,
      variant: "public",
      userId: null,
    });

    const region = screen.getByRole("region");

    expect(region).toHaveClass(
      "relative",
      "h-[min(40rem,calc(100dvh-8rem))]",
      "w-full",
      "rounded-[26px]",
    );
    expect(region).not.toHaveAttribute("aria-modal");
    expect(region).not.toHaveClass("fixed");
    expect(region).not.toHaveClass("mobile:inset-0");
    expect(background.container).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(
      screen.queryByRole("button", { name: "Back" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Close MOCHI" }),
    ).not.toBeInTheDocument();
  });
});
