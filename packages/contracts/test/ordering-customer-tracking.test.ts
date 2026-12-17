import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = { "x-access": string; operationId: string; responses: Record<string, unknown> };
type Spec = { paths: Record<string, Record<string, Operation>> };
const ordering = loadYaml("openapi/ordering.yaml") as unknown as Spec;

describe("ordering T156 customer tracking", () => {
  it("GET /me/orders/{id} needs a customer session and hides other orders behind 404", () => {
    const operation = ordering.paths["/me/orders/{id}"]?.["get"];
    expect(operation?.["x-access"]).toBe("auth");
    expect(operation?.operationId).toBe("getMeOrder");
    expect(Object.keys(operation?.responses ?? {})).toEqual(["200", "401", "404"]);
  });

  it("the tracking stream stays public and answers 404 without a valid cookie or session", () => {
    const operation = ordering.paths["/orders/{id}/events"]?.["get"];
    expect(operation?.["x-access"]).toBe("pub");
    expect(Object.keys(operation?.responses ?? {})).toContain("404");
  });
});
