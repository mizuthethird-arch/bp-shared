import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Schema = {
  type?: string;
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, { type?: string; format?: string }>;
};
type Spec = {
  paths: Record<
    string,
    Record<
      string,
      {
        responses: Record<
          string,
          { content?: Record<string, { schema?: { $ref?: string } }> }
        >;
      }
    >
  >;
  components: { schemas: Record<string, Schema> };
};

const identity = loadYaml("openapi/identity.yaml") as unknown as Spec;
const meFields = [
  "staff_id",
  "display_name",
  "role",
  "role_name",
  "permissions",
  "has_pin",
  "expires_at",
];

describe("identity T123 GET /staff/auth/me contract", () => {
  const me = identity.components.schemas.StaffMe;

  it("answers 200 with the StaffMe schema", () => {
    const schema =
      identity.paths["/staff/auth/me"]?.get?.responses["200"]?.content?.[
        "application/json"
      ]?.schema;
    expect(schema?.$ref).toBe("#/components/schemas/StaffMe");
  });

  it("lists exactly the fields both the auth code and the dashboard read", () => {
    expect(Object.keys(me?.properties ?? {}).sort()).toEqual(
      [...meFields].sort(),
    );
  });

  it("requires every field and allows no other", () => {
    expect([...(me?.required ?? [])].sort()).toEqual([...meFields].sort());
    expect(me?.additionalProperties).toBe(false);
  });

  it("types each field", () => {
    const properties = me?.properties ?? {};
    expect(properties.staff_id).toMatchObject({ type: "string", format: "uuid" });
    expect(properties.has_pin?.type).toBe("boolean");
    expect(properties.permissions?.type).toBe("array");
    expect(properties.expires_at).toMatchObject({
      type: "string",
      format: "date-time",
    });
  });
});
