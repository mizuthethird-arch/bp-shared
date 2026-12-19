import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { eventSchemas } from "../src/index.js";
import { loadYaml } from "./specs.js";

type Content = Record<string, { schema?: unknown }>;
type Operation = {
  operationId: string;
  "x-access": string;
  "x-skeleton"?: boolean;
  requestBody?: { content?: Content };
  responses: Record<string, { content?: Content }>;
};
type Schema = {
  required?: string[];
  properties?: Record<string, unknown>;
  additionalProperties?: boolean;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const notify = loadYaml("openapi/notify.yaml") as unknown as Spec;
const operations = Object.values(notify.paths).flatMap((methods) =>
  Object.values(methods),
);
const find = (operationId: string): Operation => {
  const operation = operations.find((item) => item.operationId === operationId);
  if (operation === undefined)
    throw new Error(`${operationId} is missing from notify.yaml`);
  return operation;
};
const jsonBody = (content?: Content) => content?.["application/json"]?.schema;

describe("notify T212 web push", () => {
  it("getPushVapidKey is public and answers the public key", () => {
    const operation = find("getPushVapidKey");
    expect(operation["x-skeleton"]).toBeUndefined();
    expect(operation["x-access"]).toBe("pub");
    expect(jsonBody(operation.responses["200"]?.content)).toEqual({
      $ref: "#/components/schemas/VapidKey",
    });
    expect(notify.components.schemas["VapidKey"]?.required).toEqual([
      "public_key",
    ]);
  });

  it("postPushSubscriptions takes a PushSubscriptionRequest and answers 201 with an id", () => {
    const operation = find("postPushSubscriptions");
    expect(operation["x-skeleton"]).toBeUndefined();
    expect(operation["x-access"]).toBe("pub");
    expect(jsonBody(operation.requestBody?.content)).toEqual({
      $ref: "#/components/schemas/PushSubscriptionRequest",
    });
    expect(jsonBody(operation.responses["201"]?.content)).toEqual({
      $ref: "#/components/schemas/PushSubscription",
    });
    for (const status of ["400", "401", "403", "404"]) {
      expect(operation.responses[status]).toBeDefined();
    }
  });

  it("PushSubscriptionRequest names the kind, the browser subscription and the guest proof", () => {
    const schema = notify.components.schemas["PushSubscriptionRequest"];
    expect(schema?.required).toEqual(["kind", "subscription"]);
    expect(Object.keys(schema?.properties ?? {})).toEqual([
      "kind",
      "order_id",
      "tracking_token",
      "locale",
      "subscription",
    ]);
    expect(schema?.additionalProperties).toBe(false);
  });

  it("deletePushSubscriptionsById answers 204 and 404", () => {
    const operation = find("deletePushSubscriptionsById");
    expect(operation["x-skeleton"]).toBeUndefined();
    expect(operation["x-access"]).toBe("pub");
    expect(operation.responses["204"]).toBeDefined();
    expect(operation.responses["404"]).toBeDefined();
  });

  it("order.created accepts an optional tracking_token_hash and still accepts the old payload", () => {
    const schema = eventSchemas["order.created"];
    const base = {
      id: randomUUID(),
      type: "order.created" as const,
      occurred_at: "2026-12-07T12:00:00.000Z",
      producer: "ordering" as const,
      venue_id: "venue-1",
      data: {
        order_id: "ord-1",
        number: 1,
        channel: "pwa",
        total_cents: 1200,
        pickup_at: "2026-12-07T12:30:00.000Z",
      },
    };
    expect(schema.safeParse(base).success).toBe(true);
    const withHash = {
      ...base,
      data: { ...base.data, tracking_token_hash: "a".repeat(64) },
    };
    const parsed = schema.safeParse(withHash);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.data.tracking_token_hash).toBe(
      "a".repeat(64),
    );
  });
});
