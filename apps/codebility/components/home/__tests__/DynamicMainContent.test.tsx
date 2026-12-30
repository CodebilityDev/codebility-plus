import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import DynamicMainContent from "@/components/home/DynamicMainContent";
import { useNavStore } from "@/store/home/sidebar-store";

describe("DynamicMainContent", () => {
  beforeEach(() => {
    useNavStore.setState({ isToggleOpen: true });
  });

  it("pads mobile content for the fixed bars and resets the padding on desktop", () => {
    render(
      <DynamicMainContent>
        <div>Page content</div>
      </DynamicMainContent>,
    );

    const main = screen.getByRole("main");

    expect(main).toHaveClass(
      "background-lightsection_darksection",
      "flex-1",
      "overflow-y-auto",
      "overflow-x-hidden",
      "pt-[calc(3.5rem_+_env(safe-area-inset-top))]",
      "pb-[calc(4rem_+_env(safe-area-inset-bottom))]",
      "lg:pt-0",
      "lg:pb-0",
      "lg:ml-64",
    );
    expect(screen.getByText("Page content")).toBeInTheDocument();
  });

  it("keeps the desktop margin in sync with the sidebar toggle", () => {
    useNavStore.setState({ isToggleOpen: false });

    render(
      <DynamicMainContent>
        <div>Page content</div>
      </DynamicMainContent>,
    );

    expect(screen.getByRole("main")).toHaveClass("lg:ml-16");
  });
});
