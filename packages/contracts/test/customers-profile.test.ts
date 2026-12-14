import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = {
  "x-access": string;
  "x-skeleton"?: boolean;
  parameters?: { $ref?: string }[];
  requestBody?: { content: Record<string, { schema: { $ref?: string } }> };
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
};
type Schema = {
  required?: string[];
  enum?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema & { type?: unknown }>;
  items?: { enum?: string[] };
  maxItems?: number;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const customers = loadYaml("openapi/customers.yaml") as unknown as Spec;
const identity = loadYaml("openapi/identity.yaml") as unknown as Spec;
const schema = (spec: Spec, name: string) => spec.components.schemas[name] as Schema;

describe("customers T151 preferences and consents", () => {
  it.each([
    ["/me/preferences", "get"],
    ["/me/preferences", "patch"],
    ["/me/consents", "get"],
    ["/me/consents", "post"],
  ])("%s %s is declared for a signed-in customer", (path, method) => {
    const operation = customers.paths[path]?.[method] as Operation;
    expect(operation["x-skeleton"]).toBeUndefined();
    expect(operation["x-access"]).toBe("auth");
    expect(operation.responses["401"]).toBeDefined();
  });

  it("takes only the four preferences, with language es or gl", () => {
    const input = schema(customers, "PreferencesInput");
    expect(input.additionalProperties).toBe(false);
    expect(Object.keys(input.properties ?? {})).toEqual(["notify_ready", "preferred_payment", "language", "allergen_filter"]);
    expect(input.properties?.["language"]?.enum).toEqual(["es", "gl"]);
    expect(schema(customers, "Preferences").required).toEqual(["notify_ready", "preferred_payment", "language", "allergen_filter"]);
  });

  it("records a consent of kind privacy, marketing or push with its policy version and source", () => {
    const input = schema(customers, "ConsentInput");
    expect(input.additionalProperties).toBe(false);
    expect(input.required).toEqual(["kind", "granted", "policy_version", "source"]);
    expect(schema(customers, "ConsentKind").enum).toEqual(["privacy", "marketing", "push"]);
    expect(schema(customers, "Consent").required).toEqual(["kind", "granted", "policy_version", "source", "created_at"]);
  });

  it("answers 409 use_account_delete when the privacy consent is withdrawn", () => {
    const operation = customers.paths["/me/consents"]?.["post"] as Operation;
    expect(operation.responses["201"]).toBeDefined();
    expect(operation.responses["400"]).toBeDefined();
    expect(operation.responses["409"]).toBeDefined();
  });

  it("moves the customers contract to 0.3.0", () => {
    expect(customers.info.version).toBe("0.3.0");
  });
});

describe("identity T151 profile", () => {
  it("PATCH /me takes name, phone and email and answers 200 or 202", () => {
    const operation = identity.paths["/me"]?.["patch"] as Operation;
    expect(operation["x-skeleton"]).toBeUndefined();
    expect(operation.responses["200"]).toBeDefined();
    expect(operation.responses["202"]).toBeDefined();
    expect(operation.responses["400"]).toBeDefined();
    expect(operation.responses["409"]).toBeDefined();
    const input = schema(identity, "ProfileInput");
    expect(input.additionalProperties).toBe(false);
    expect(Object.keys(input.properties ?? {})).toEqual(["display_name", "phone", "email"]);
  });

  it("POST /me/email/confirm takes the token from the mail", () => {
    const operation = identity.paths["/me/email/confirm"]?.["post"] as Operation;
    expect(operation["x-access"]).toBe("pub");
    expect(schema(identity, "EmailConfirmInput").required).toEqual(["token"]);
    expect(operation.responses["400"]).toBeDefined();
  });

  it("moves the identity contract to 0.2.0", () => {
    expect(identity.info.version).toBe("0.2.0");
  });
});

describe("consent.changed T151", () => {
  const asyncapi = loadYaml("asyncapi.yaml") as unknown as {
    components: { messages: Record<string, { payload: { properties: { data: { properties: Record<string, { type?: unknown; enum?: string[] }> } } } }> };
  };
  const data = asyncapi.components.messages["consent.changed"]?.payload.properties.data.properties;

  it("carries a kind of privacy, marketing or push and a boolean granted", () => {
    expect(data?.["kind"]?.enum).toEqual(["privacy", "marketing", "push"]);
    expect(data?.["granted"]?.type).toBe("boolean");
  });
});
