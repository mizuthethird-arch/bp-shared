import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Content = Record<string, { schema?: unknown }>;
type Response = { content?: Content; headers?: Record<string, unknown> };
type Operation = {
  operationId: string;
  "x-access": string;
  "x-skeleton"?: boolean;
  responses: Record<string, Response>;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, unknown> };
};

const ordering = loadYaml("openapi/ordering.yaml") as unknown as Spec;
const operations = Object.values(ordering.paths).flatMap((methods) =>
  Object.values(methods),
);
const find = (operationId: string): Operation => {
  const operation = operations.find((item) => item.operationId === operationId);
  if (operation === undefined)
    throw new Error(`${operationId} is missing from ordering.yaml`);
  return operation;
};

describe("ordering T114 tracking operations", () => {
  it.each([
    ["getOrdersByIdTimeline", "admin:orders.view"],
    ["getMeOrders", "auth"],
    ["postMeOrdersByIdRepeat", "auth"],
  ])(
    "%s answers 200 with a JSON body and keeps access %s",
    (operationId, access) => {
      const operation = find(operationId);
      expect(operation["x-skeleton"]).toBeUndefined();
      expect(operation["x-access"]).toBe(access);
      expect(
        operation.responses["200"]?.content?.["application/json"]?.schema,
      ).toBeDefined();
    },
  );

  it("getOrdersByIdEvents streams text/event-stream and refuses with 404 and 429", () => {
    const operation = find("getOrdersByIdEvents");
    expect(operation["x-skeleton"]).toBeUndefined();
    expect(
      operation.responses["200"]?.content?.["text/event-stream"],
    ).toBeDefined();
    expect(Object.keys(operation.responses)).toEqual(
      expect.arrayContaining(["404", "429"]),
    );
  });

  it("postOrders sets the tracking cookie the stream reads", () => {
    expect(
      find("postOrders").responses["201"]?.headers?.["Set-Cookie"],
    ).toBeDefined();
  });

  it.each(["getOrdersByIdTimeline", "postMeOrdersByIdRepeat"])(
    "%s answers 404 for an order that is not yours",
    (id) => {
      expect(Object.keys(find(id).responses)).toContain("404");
    },
  );

  it("declares the tracking schemas", () => {
    expect(Object.keys(ordering.components.schemas)).toEqual(
      expect.arrayContaining([
        "StatusMessage",
        "TimelineEntry",
        "OrderTimeline",
        "MyOrders",
        "RepeatCart",
        "DroppedLine",
      ]),
    );
  });

  it("a dropped line says why it was dropped", () => {
    const dropped = ordering.components.schemas["DroppedLine"] as {
      properties: { reason: { enum: string[] } };
    };
    expect(dropped.properties.reason.enum).toEqual(["archived", "sold_out", "modifiers_changed"]);
  });
});
