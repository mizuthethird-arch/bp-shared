import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = {
  "x-access": string;
  "x-skeleton"?: boolean;
  responses: Record<string, unknown>;
};
type Schema = {
  required?: string[];
  enum?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema & { type?: unknown }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const customers = loadYaml("openapi/customers.yaml") as unknown as Spec;
const identity = loadYaml("openapi/identity.yaml") as unknown as Spec;
const ordering = loadYaml("openapi/ordering.yaml") as unknown as Spec;
const asyncapi = loadYaml("asyncapi.yaml") as unknown as {
  components: { messages: Record<string, { payload: { properties: { producer: { const?: string; enum?: string[] }; data: Schema } } }> };
};
const op = (spec: Spec, path: string, method: string) => spec.paths[path]?.[method] as Operation;

describe("customers T152 data requests", () => {
  it.each([
    ["/me/data-export", "post", "auth"],
    ["/data-requests", "get", "admin:customers.privacy"],
    ["/data-requests/{id}", "patch", "admin:customers.privacy"],
    ["/data-exports/{token}", "get", "pub"],
    ["/internal/erasure-requests", "post", "sys"],
  ])("%s %s is declared for %s", (path, method, access) => {
    expect(op(customers, path, method)["x-skeleton"]).toBeUndefined();
    expect(op(customers, path, method)["x-access"]).toBe(access);
  });

  it("describes a request by kind, status and dates and never by email", () => {
    const request = customers.components.schemas["DataRequest"] as Schema;
    expect(request.additionalProperties).toBe(false);
    expect(request.required).toEqual(["id", "kind", "status", "customer_name", "requested_at", "due_at", "resolved_at", "note"]);
    expect(customers.components.schemas["DataRequestKind"]?.enum).toEqual(["access", "erasure"]);
    expect(customers.components.schemas["DataRequestStatus"]?.enum).toEqual(["pending", "waiting", "processing", "done", "rejected"]);
  });

  it("lets the owner close a request as done or rejected, with a note", () => {
    const patch = customers.components.schemas["DataRequestPatch"] as Schema;
    expect(patch.required).toEqual(["status"]);
    expect(patch.properties?.["status"]?.enum).toEqual(["done", "rejected"]);
    const responses = op(customers, "/data-requests/{id}", "patch").responses;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
  });

  it("is 2.x since removing /orders/{id}/feedback (moved to growth) is a breaking change", () => {
    expect(customers.info.version).toMatch(/^2\.\d+\.0$/);
  });
});

describe("identity T152 erasure", () => {
  it("DELETE /me answers 202 and asks for a recent sign-in", () => {
    const operation = op(identity, "/me", "delete");
    expect(operation["x-skeleton"]).toBeUndefined();
    expect(Object.keys(operation.responses)).toEqual(expect.arrayContaining(["202", "401", "403", "502"]));
    expect(identity.components.schemas["ErasureAccepted"]?.required).toEqual(["request_id", "due_at", "status"]);
    expect(identity.info.version).toMatch(/^0\.\d+\.0$/);
  });
});

describe("ordering T152 customer orders", () => {
  it("GET /internal/customers/{id}/orders is for services only", () => {
    expect(op(ordering, "/internal/customers/{id}/orders", "get")["x-access"]).toBe("sys");
  });
});

describe("erasure events", () => {
  it("erasure.done is sent by every service that keeps data of a customer, never by customers", () => {
    const producer = asyncapi.components.messages["erasure.done"]?.payload.properties.producer;
    expect(producer?.enum).toEqual(["ordering", "payments", "notify", "growth", "booking", "channels"]);
  });
});

describe("customer.erasure_requested T152", () => {
  const data = asyncapi.components.messages["customer.erasure_requested"]?.payload.properties.data as unknown as {
    required: string[];
    properties: Record<string, { type?: unknown; items?: { type?: string } }>;
  };

  it("names the orders of the customer so every service can find its own rows", () => {
    expect(data.required).toEqual(["customer_id", "request_id", "due_at", "order_ids"]);
    expect(data.properties["order_ids"]?.type).toBe("array");
    expect(data.properties["order_ids"]?.items?.type).toBe("string");
  });
});

describe("identity T152 internal profile", () => {
  it("GET /internal/customers/{id} is for services only and answers the profile", () => {
    const operation = op(identity, "/internal/customers/{id}", "get");
    expect(operation["x-access"]).toBe("sys");
    expect(Object.keys(operation.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
  });
});

describe("T275 what each service keeps about a customer", () => {
  it.each(["growth", "booking", "channels", "payments", "notify"])("%s answers it to services only", (service) => {
    const operation = op(loadYaml(`openapi/${service}.yaml`) as unknown as Spec, "/internal/customers/{id}/data", "get");
    expect(operation["x-access"]).toBe("sys");
    expect(Object.keys(operation.responses)).toEqual(["200", "401", "403"]);
  });
});
