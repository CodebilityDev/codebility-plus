import { beforeEach, describe, expect, it, vi } from "vitest";

const { headerStore } = vi.hoisted(() => ({
  headerStore: { value: null as string | null },
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve({ get: () => headerStore.value }),
}));

import {
  encodeProxyAccess,
  PROXY_ACCESS_HEADER,
} from "@/lib/global/proxy-access";
import { readProxyAccess } from "@/lib/global/read-proxy-access";
import { NO_PERMISSIONS } from "@/lib/global/permissions";

describe("readProxyAccess", () => {
  beforeEach(() => {
    headerStore.value = null;
  });

  it("decodes the proxy access header", async () => {
    headerStore.value = encodeProxyAccess({
      permissions: { ...NO_PERMISSIONS, kanban: true },
      hasFullAccess: true,
      roleName: "Admin",
    });

    await expect(readProxyAccess()).resolves.toEqual({
      permissions: { ...NO_PERMISSIONS, kanban: true },
      hasFullAccess: true,
      roleName: "Admin",
    });
  });

  it("returns undefined for a missing or malformed header", async () => {
    await expect(readProxyAccess()).resolves.toBeUndefined();

    headerStore.value = "not-base64-json";
    await expect(readProxyAccess()).resolves.toBeUndefined();

    expect(PROXY_ACCESS_HEADER).toBe("x-codev-access");
  });
});
