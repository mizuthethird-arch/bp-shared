import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { eventSchemas } from "../src/index.js";
import { loadYaml } from "./specs.js";

type Content = Record<string, { schema?: unknown }>;
type Operation = {
  operationId: string;
  "x-access": string;
  "x-skeleton"?: boolean;
  responses: Record<string, { content?: Content }>;
};
type Schema = {
  required?: string[];
  properties?: Record<string, { enum?: string[] }>;
  additionalProperties?: boolean;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};
type AsyncApi = {
  operations: Record<string, { action?: string; channel?: { $ref?: string } }>;
};

const notify = loadYaml("openapi/notify.yaml") as unknown as Spec;
const asyncapi = loadYaml("asyncapi.yaml") as unknown as AsyncApi;

describe("notify T214 alert rules", () => {
  it("getAlertRules answers the AlertRules list to staff with settings.manage", () => {
    const operation = notify.paths["/alert-rules"]?.["get"];
    expect(operation?.["x-skeleton"]).toBeUndefined();
    expect(operation?.["x-access"]).toBe("admin:settings.manage");
    expect(
      operation?.responses["200"]?.content?.["application/json"]?.schema,
    ).toEqual({ $ref: "#/components/schemas/AlertRules" });
    expect(operation?.responses["401"]).toBeDefined();
    expect(operation?.responses["403"]).toBeDefined();
  });

  it("putAlertRules stays a skeleton, editing comes later", () => {
    expect(notify.paths["/alert-rules"]?.["put"]?.["x-skeleton"]).toBe(true);
  });

  it("AlertRule names the event, channel, threshold, roles and switch", () => {
    const rule = notify.components.schemas["AlertRule"];
    expect(rule?.required).toEqual([
      "id",
      "event",
      "channel",
      "threshold_min",
      "roles",
      "enabled",
    ]);
    expect(rule?.properties?.["event"]?.enum).toEqual([
      "order.created",
      "order.late",
      "stock.low",
    ]);
    expect(rule?.properties?.["channel"]?.enum).toEqual(["sound", "push"]);
    expect(rule?.additionalProperties).toBe(false);
    expect(notify.components.schemas["AlertRules"]?.required).toEqual([
      "rules",
    ]);
  });
});

describe("alert.raised event", () => {
  const base = {
    id: randomUUID(),
    type: "alert.raised" as const,
    occurred_at: "2026-12-07T12:00:00.000Z",
    producer: "notify" as const,
    venue_id: "venue-1",
  };

  it("carries a late order with its number and minutes", () => {
    const parsed = eventSchemas["alert.raised"].safeParse({
      ...base,
      data: {
        kind: "late_order",
        roles: ["owner", "staff"],
        order_id: "o-1",
        number: 45,
        minutes: 12,
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("carries a low stock alert for the owner", () => {
    const parsed = eventSchemas["alert.raised"].safeParse({
      ...base,
      data: { kind: "low_stock", roles: ["owner"], stock_item_id: "s-1" },
    });
    expect(parsed.success).toBe(true);
  });

  it.each([
    ["an unknown kind", { kind: "other", roles: ["owner"] }],
    ["no roles", { kind: "low_stock" }],
    ["extra fields", { kind: "low_stock", roles: ["owner"], email: "a@b.test" }],
  ])("refuses %s", (_name, data) => {
    expect(eventSchemas["alert.raised"].safeParse({ ...base, data }).success).toBe(false);
  });

  it("is published by notify and consumed by realtime", () => {
    const actions = Object.entries(asyncapi.operations)
      .filter(([, op]) => op.channel?.["$ref"] === "#/channels/alert.raised")
      .map(([name, op]) => [name, op.action]);
    expect(actions).toEqual([
      ["notifyPublishAlertRaised", "send"],
      ["realtimeConsumeAlertRaised", "receive"],
    ]);
  });
});
