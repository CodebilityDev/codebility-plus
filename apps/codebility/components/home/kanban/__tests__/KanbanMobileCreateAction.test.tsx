import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";

import KanbanMobileCreateAction from "@/components/home/kanban/KanbanMobileCreateAction";

describe("KanbanMobileCreateAction", () => {
  beforeEach(() => {
    useKanbanMobileUiStore.setState({ mobileCreateAction: null });
  });

  it("publishes a sprint action while enabled and clears it on unmount", () => {
    const { unmount } = render(
      <KanbanMobileCreateAction
        kind="sprint"
        projectId="project-1"
        enabled
      />,
    );

    expect(useKanbanMobileUiStore.getState().mobileCreateAction).toEqual({
      kind: "sprint",
      projectId: "project-1",
    });

    unmount();
    expect(useKanbanMobileUiStore.getState().mobileCreateAction).toBeNull();
  });

  it("publishes the board action, respects disabled, and clears stale actions", () => {
    const { rerender } = render(
      <KanbanMobileCreateAction kind="board" enabled />,
    );

    expect(useKanbanMobileUiStore.getState().mobileCreateAction).toEqual({
      kind: "board",
    });

    rerender(<KanbanMobileCreateAction kind="board" enabled={false} />);
    expect(useKanbanMobileUiStore.getState().mobileCreateAction).toBeNull();

    rerender(<KanbanMobileCreateAction kind="sprint" enabled />);
    expect(useKanbanMobileUiStore.getState().mobileCreateAction).toBeNull();
  });
});
