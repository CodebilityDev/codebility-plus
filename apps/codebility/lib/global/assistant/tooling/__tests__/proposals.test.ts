import { describe, expect, it } from "vitest";

import {
  isProposalExpired,
  proposalView,
} from "@/lib/global/assistant/tooling/proposals";
import type { StoredProposal } from "@/lib/global/assistant/tooling/proposals";

const base: StoredProposal = {
  id: "proposal-1",
  codevId: "codev-1",
  conversationId: "conversation-1",
  tool: "updateTask",
  summary: "Update task: Example",
  diff: [{ entity: "task", field: "priority", from: "low", to: "high" }],
  blastRadius: { taskCount: 1, projectCount: 1 },
  payload: { operation: { kind: "updateTask" }, warnings: ["Version checked"] },
  status: "pending",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  idempotencyKey: null,
  result: null,
  createdAt: new Date().toISOString(),
  executedAt: null,
};

describe("proposal lifecycle", () => {
  it("rejects expired proposals", () => {
    expect(isProposalExpired({ expiresAt: new Date(Date.now() - 1).toISOString() })).toBe(true);
  });

  it("accepts unexpired proposals", () => {
    expect(isProposalExpired(base)).toBe(false);
  });

  it("rejects malformed expiry", () => {
    expect(isProposalExpired({ expiresAt: "not-a-date" })).toBe(true);
  });

  it("builds a safe view with stored warnings", () => {
    expect(proposalView(base)).toMatchObject({
      proposalId: "proposal-1",
      summary: "Update task: Example",
      warnings: ["Version checked"],
      requiresApproval: true,
    });
  });

});
