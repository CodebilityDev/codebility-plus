import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useMenuOpen } from "@/components/global/assistant/use-menu-open";

function addDialog(id: string) {
  const dialog = document.createElement("div");
  dialog.id = id;
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  document.body.appendChild(dialog);
  return dialog;
}

describe("useMenuOpen", () => {
  afterEach(() => {
    document.body.querySelectorAll('[role="dialog"]').forEach((dialog) => {
      dialog.remove();
    });
  });

  it("ignores the assistant's own modal dialog", async () => {
    const ownDialog = addDialog("assistant-panel");
    const { result } = renderHook(() => useMenuOpen("assistant-panel"));

    expect(result.current).toBe(false);

    const otherDialog = addDialog("settings-dialog");

    await waitFor(() => {
      expect(result.current).toBe(true);
    });

    otherDialog.remove();

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
    expect(ownDialog.isConnected).toBe(true);
  });

  it("treats any modal dialog as open when no id is ignored", () => {
    addDialog("settings-dialog");

    const { result } = renderHook(() => useMenuOpen());

    expect(result.current).toBe(true);
  });
});
