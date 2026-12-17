import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Spec = { paths: Record<string, Record<string, { "x-access": string }>> };

const identity = loadYaml("openapi/identity.yaml") as unknown as Spec;

describe("remembered device routes", () => {
  it("need no staff session: they read the device cookie", () => {
    expect(identity.paths["/staff/auth/device"]?.["get"]?.["x-access"]).toBe("pub");
    expect(identity.paths["/staff/auth/device"]?.["delete"]?.["x-access"]).toBe("pub");
  });
});
