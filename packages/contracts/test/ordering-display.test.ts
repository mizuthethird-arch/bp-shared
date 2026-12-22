import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contractsDir, loadYaml } from "./specs.js";

type Operation = {
  operationId: string;
  "x-access": string;
  "x-skeleton"?: boolean;
  responses: Record<string, { content?: Record<string, { schema?: unknown }> }>;
};
type Schema = {
  type?: string;
  additionalProperties?: boolean;
  required?: string[];
  properties?: Record<string, { type?: string; items?: { type?: string } }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const ordering = loadYaml("openapi/ordering.yaml") as unknown as Spec;
const realtime = loadYaml("openapi/realtime.yaml") as unknown as Spec;
const pkg = JSON.parse(
  readFileSync(join(contractsDir, "package.json"), "utf8"),
) as { version: string };
const display = ordering.paths["/display/ready"]?.["get"] as Operation;
const schema = ordering.components.schemas["DisplayReady"];

describe("ordering T233 TV board", () => {
  it("releases contracts 0.70.0 with ordering and realtime one minor version up", () => {
    expect(pkg.version).toBe("0.70.0");
    expect(ordering.info.version).toBe("0.12.0");
    expect(realtime.info.version).toBe("0.2.0");
  });

  it("is no longer a skeleton and keeps its name and access", () => {
    expect(display["x-skeleton"]).toBeUndefined();
    expect(display["x-access"]).toBe("auth");
    expect(display.operationId).toBe("getDisplayReady");
  });

  it("answers the numbers, 401 and 403", () => {
    expect(
      display.responses["200"]?.content?.["application/json"]?.schema,
    ).toEqual({ $ref: "#/components/schemas/DisplayReady" });
    expect(Object.keys(display.responses).sort()).toEqual([
      "200",
      "401",
      "403",
    ]);
  });

  it("carries two lists of numbers and nothing else", () => {
    expect(schema?.type).toBe("object");
    expect(schema?.additionalProperties).toBe(false);
    expect([...(schema?.required ?? [])].sort()).toEqual([
      "preparing",
      "ready",
    ]);
    expect(Object.keys(schema?.properties ?? {}).sort()).toEqual([
      "preparing",
      "ready",
    ]);
  });

  it.each(["preparing", "ready"])("%s is a list of strings", (name) => {
    expect(schema?.properties?.[name]).toMatchObject({
      type: "array",
      items: { type: "string" },
    });
  });
});
