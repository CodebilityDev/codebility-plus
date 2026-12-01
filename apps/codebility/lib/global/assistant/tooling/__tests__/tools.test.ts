import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ZodType, ZodTypeDef } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

import { PERMISSION_KEYS } from "@/constants/global/permissions";
import type { Identity } from "@/lib/global/authorize";
import type {
  AssistantScope,
  AssistantToolContext,
} from "@/lib/global/assistant/tooling/contracts";
import { buildReadTools } from "@/lib/global/assistant/tooling/read-tools";
import { buildWriteTools } from "@/lib/global/assistant/tooling/write-tools";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type { PermissionKey, RolePermissions } from "@/types/global/permissions";

vi.mock("@/lib/global/permissions", () => ({ getAccess: vi.fn() }));
vi.mock("@/lib/global/supabase-server", () => ({
  createClientServerComponent: vi.fn(),
}));

type JsonSchema = Record<string, unknown>;

interface BuiltTool {
  description?: string;
  inputSchema?: ZodType<unknown, ZodTypeDef, unknown>;
  execute?: (...args: unknown[]) => Promise<unknown>;
}

interface SchemaEntry {
  path: string;
  name: string;
  node: JsonSchema;
}

function permissions(granted: PermissionKey[]): RolePermissions {
  const result = {} as RolePermissions;
  for (const key of PERMISSION_KEYS) {
    result[key] = granted.includes(key);
  }
  return result;
}

function fakeIdentity(): Identity {
  return {
    userId: "user-9",
    codev: {
      id: "codev-9",
      first_name: "Ada",
      last_name: "Lovelace",
      email_address: "ada@example.com",
    },
    permissions: permissions([...PERMISSION_KEYS]),
    hasFullAccess: true,
  } as unknown as Identity;
}

function fakeScope(): AssistantScope {
  return {
    identity: fakeIdentity(),
    codevId: "codev-9",
    displayName: "Ada Lovelace",
    email: "ada@example.com",
    roleId: 1,
    roleName: "Admin",
    permissions: permissions([...PERMISSION_KEYS]),
    hasFullAccess: true,
    projectIds: null,
    projectRoles: {},
    teamIds: [],
  };
}

const context: AssistantToolContext = {
  identity: fakeIdentity(),
  scope: fakeScope(),
  conversationId: "conv-1",
  pathname: "/home",
};

const readTools = buildReadTools(context) as unknown as Record<string, BuiltTool>;
const writeTools = buildWriteTools(context) as unknown as Record<string, BuiltTool>;
const allTools: Record<string, BuiltTool> = { ...readTools, ...writeTools };

function toJsonSchema(tool: BuiltTool): JsonSchema {
  if (!tool.inputSchema) throw new Error("tool input schema is missing");

  return zodToJsonSchema(tool.inputSchema, {
    $refStrategy: "none",
  });
}

const contractEntries = Object.entries(allTools).map(([name, tool]) => ({
  name,
  tool,
  jsonSchema: toJsonSchema(tool),
}));

function asSchema(value: unknown): JsonSchema | null {
  return value && typeof value === "object" ? (value as JsonSchema) : null;
}

function collectSchemaEntries(schema: unknown, path: string): SchemaEntry[] {
  const node = asSchema(schema);
  if (!node) return [];

  const entries: SchemaEntry[] = [];
  const properties = asSchema(node.properties);

  if (properties) {
    for (const [name, child] of Object.entries(properties)) {
      const childPath = path + "." + name;
      entries.push({ path: childPath, name, node: asSchema(child) ?? {} });
      entries.push(...collectSchemaEntries(child, childPath));
    }
  }

  for (const key of ["items", "additionalProperties", "not"]) {
    if (node[key]) {
      entries.push(...collectSchemaEntries(node[key], path + "." + key));
    }
  }

  for (const key of ["anyOf", "oneOf", "allOf"]) {
    const branches = node[key];
    if (Array.isArray(branches)) {
      branches.forEach((branch, index) => {
        entries.push(
          ...collectSchemaEntries(branch, path + "." + key + "[" + index + "]"),
        );
      });
    }
  }

  return entries;
}

function enumValues(schema: JsonSchema): unknown[] {
  const values: unknown[] = [];

  if (Array.isArray(schema.enum)) values.push(...schema.enum);
  if ("const" in schema) values.push(schema.const);

  for (const key of ["anyOf", "oneOf", "allOf"]) {
    const branches = schema[key];
    if (Array.isArray(branches)) {
      for (const branch of branches) {
        const nested = asSchema(branch);
        if (nested) values.push(...enumValues(nested));
      }
    }
  }

  return values;
}

const LIMIT_PATTERN = /^(limit|pageSize|page_size|take|first|top|rows)$/;
const IDENTITY_KEYS = [
  "userId",
  "user_id",
  "codevId",
  "codev_id",
  "callerId",
  "currentUserId",
  "currentCodevId",
  "actingUserId",
  "actingCodevId",
  "impersonate",
  "impersonateUserId",
];
const ALL_ROW_KEYS = ["all", "fetchAll", "includeAll", "allRows", "everything"];

function limitEntryFor(schema: JsonSchema, toolName: string) {
  return collectSchemaEntries(schema, toolName).find(
    (entry) => entry.path === toolName + ".limit",
  );
}

describe("tool contract surface", () => {
  it("builds the read tool set", () => {
    expect(Object.keys(readTools).sort()).toEqual([
      "getActivity",
      "getBoard",
      "getMyWork",
      "getProjectContext",
      "getTask",
      "listApplicants",
      "listProjects",
      "listSprints",
      "searchTasks",
      "whoami",
    ]);
  });

  it("builds the write tool set", () => {
    expect(Object.keys(writeTools).sort()).toEqual([
      "addChecklistItem",
      "addComment",
      "bulkApply",
      "createTask",
      "executeProposal",
      "getPreferences",
      "moveTask",
      "setPreferences",
      "toggleChecklistItem",
      "updateTask",
    ]);
  });

  it("describes every tool", () => {
    for (const contract of contractEntries) {
      expect(typeof contract.tool.description, contract.name).toBe("string");
      expect(contract.tool.description?.length, contract.name).toBeGreaterThan(0);
      expect(contract.tool.description?.trim(), contract.name).not.toBe("");
    }
  });

  it("declares a zod object input schema for every tool", () => {
    for (const contract of contractEntries) {
      expect(contract.tool.inputSchema, contract.name).toBeInstanceOf(z.ZodObject);
      expect(contract.tool.execute, contract.name).toBeTypeOf("function");
    }
  });

  it("generates an object JSON schema for every tool", () => {
    for (const contract of contractEntries) {
      expect(contract.jsonSchema.type, contract.name).toBe("object");
      expect(
        contract.jsonSchema.properties,
        contract.name,
      ).toBeTypeOf("object");
      expect(() => JSON.stringify(contract.jsonSchema), contract.name).not.toThrow();
    }
  });

  it("matches the read tool input schema snapshot", () => {
    expect(
      Object.fromEntries(
        Object.entries(readTools).map(([name, tool]) => [name, toJsonSchema(tool)]),
      ),
    ).toMatchSnapshot();
  });

  it("matches the write tool input schema snapshot", () => {
    expect(
      Object.fromEntries(
        Object.entries(writeTools).map(([name, tool]) => [name, toJsonSchema(tool)]),
      ),
    ).toMatchSnapshot();
  });
});

describe("applicant read surface", () => {
  const applicantContract = contractEntries.find(
    (entry) => entry.name === "listApplicants",
  );

  it("bounds the applicant list filters", () => {
    expect(applicantContract).toBeDefined();

    const nodes = new Map(
      collectSchemaEntries(
        applicantContract?.jsonSchema ?? {},
        "listApplicants",
      ).map((entry) => [entry.path, entry.node]),
    );

    expect(enumValues(nodes.get("listApplicants.status") ?? {})).toEqual([
      "applying",
      "testing",
      "onboarding",
      "waitlist",
      "denied",
    ]);
    expect(nodes.get("listApplicants.active")?.type).toBe("boolean");
    expect(nodes.get("listApplicants.search")?.maxLength).toBe(80);
    expect(nodes.get("listApplicants.limit")?.maximum).toBe(25);
    expect(nodes.get("listApplicants.limit")?.minimum).toBe(1);
    expect(nodes.get("listApplicants.cursor")?.type).toBe("string");
  });

  it("refuses the applicant read without full access or the applicants permission", async () => {
    const restrictedScopes: AssistantScope[] = [
      { ...fakeScope(), hasFullAccess: false },
      {
        ...fakeScope(),
        permissions: permissions(
          PERMISSION_KEYS.filter((key) => key !== "applicants"),
        ),
      },
    ];

    for (const scope of restrictedScopes) {
      const tools = buildReadTools({
        ...context,
        scope,
      }) as unknown as Record<string, BuiltTool>;
      const envelope = (await tools.listApplicants?.execute?.({})) as {
        error?: { code: string };
      };

      expect(envelope.error?.code).toBe("FORBIDDEN_ROLE");
    }
  });
});

describe("tool authorization contract", () => {
  it("never accepts a caller identity override", () => {
    for (const contract of contractEntries) {
      for (const entry of collectSchemaEntries(contract.jsonSchema, contract.name)) {
        expect(IDENTITY_KEYS, contract.name + " " + entry.path).not.toContain(
          entry.name,
        );
      }
    }
  });

  it("limits the actor filter to the read-only activity tool", () => {
    const actorTools = contractEntries
      .filter((contract) =>
        collectSchemaEntries(contract.jsonSchema, contract.name).some(
          (entry) => entry.name === "actorId",
        ),
      )
      .map((contract) => contract.name);

    expect(actorTools).toEqual(["getActivity"]);

    for (const contract of Object.entries(writeTools).map(([name, tool]) => ({
      name,
      jsonSchema: toJsonSchema(tool),
    }))) {
      expect(
        collectSchemaEntries(contract.jsonSchema, contract.name).some(
          (entry) => entry.name === "actorId",
        ),
        contract.name,
      ).toBe(false);
    }
  });

  it("answers whoami from the session context, not from tool input", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    vi.mocked(createClientServerComponent).mockResolvedValue({ from } as never);

    const whoami = allTools.whoami;
    expect(whoami).toBeDefined();
    const envelope = await whoami?.execute?.({});
    const data = (envelope as { data: Record<string, unknown> }).data;

    expect(data.codevId).toBe("codev-9");
    expect(data.displayName).toBe("Ada Lovelace");
    expect(data.hasFullAccess).toBe(true);

    const whoamiContract = contractEntries.find((entry) => entry.name === "whoami");
    expect(whoamiContract?.jsonSchema.properties).toEqual({});
  });
});

describe("tool query bounds", () => {
  it("bounds every limit input to 1..100", () => {
    for (const contract of contractEntries) {
      for (const entry of collectSchemaEntries(contract.jsonSchema, contract.name)) {
        if (!LIMIT_PATTERN.test(entry.name)) continue;
        expect(entry.node.type, contract.name + " " + entry.path).toBe("integer");
        expect(entry.node.maximum, contract.name + " " + entry.path).toBeLessThanOrEqual(100);
        expect(entry.node.minimum, contract.name + " " + entry.path).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("never exposes an unbounded all-rows option", () => {
    for (const contract of contractEntries) {
      for (const entry of collectSchemaEntries(contract.jsonSchema, contract.name)) {
        expect(ALL_ROW_KEYS, contract.name + " " + entry.path).not.toContain(
          entry.name,
        );
        if (LIMIT_PATTERN.test(entry.name)) {
          expect(enumValues(entry.node), contract.name + " " + entry.path).not.toContain(
            "all",
          );
        }
      }
    }
  });

  it("allows an all filter only while the page stays bounded", () => {
    for (const contract of contractEntries) {
      for (const entry of collectSchemaEntries(contract.jsonSchema, contract.name)) {
        if (!enumValues(entry.node).includes("all")) continue;
        if (LIMIT_PATTERN.test(entry.name)) continue;

        const limit = limitEntryFor(contract.jsonSchema, contract.name);
        expect(limit, contract.name + " " + entry.path).toBeDefined();
        expect(limit?.node.maximum, contract.name).toBeLessThanOrEqual(100);
      }
    }
  });
});
