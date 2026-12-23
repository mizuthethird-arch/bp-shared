import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
  components: { schemas: Record<string, { properties?: Record<string, { type?: string }> }> };
};
const venue = loadYaml("openapi/venue.yaml") as unknown as Spec;

describe("venue T225 online payment", () => {
  it("lets the owner turn on online payment", () => {
    expect(Object.keys(venue.paths["/venue/settings"]?.["patch"]?.responses ?? {})).not.toContain("409");
  });

  it("tells the public site whether checkout offers pay now", () => {
    expect(venue.components.schemas["PublicVenueStatus"]?.properties?.["online_payment_enabled"]?.type).toBe("boolean");
    expect(venue.info.version).toBe("0.10.0");
  });
});
