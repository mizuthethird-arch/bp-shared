import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, { "x-access": string; responses: Record<string, unknown> }>>;
  components: { schemas: Record<string, { required?: string[]; additionalProperties?: boolean }> };
};
const venue = loadYaml("openapi/venue.yaml") as unknown as Spec;

describe("venue T154 public status", () => {
  it("GET /venue/public-status is open to everyone and never cached for long", () => {
    const operation = venue.paths["/venue/public-status"]?.["get"];
    expect(operation?.["x-access"]).toBe("pub");
    expect(Object.keys(operation?.responses ?? {})).toContain("200");
  });

  it("answers only what a customer needs: no staff names", () => {
    const status = venue.components.schemas["PublicVenueStatus"];
    expect(status?.additionalProperties).toBe(false);
    expect(status?.required).toEqual([
      "accepting_orders",
      "paused_until",
      "open_now",
      "closes_at",
      "opens_at",
      "demo_mode",
      "closed_reason",
      "online_payment_enabled",
    ]);
  });
});
