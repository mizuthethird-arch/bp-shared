import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Content = Record<string, { schema?: unknown }>;
type Operation = {
  operationId: string;
  "x-access": string;
  "x-skeleton"?: boolean;
  parameters?: { $ref?: string; name?: string }[];
  requestBody?: { content?: Content };
  responses: Record<string, { content?: Content }>;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, { required?: string[] }> };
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
const ticketBody = (operation: Operation, status: string) =>
  operation.responses[status]?.content?.["application/json"]?.schema;

describe("ordering T115 staff tickets", () => {
  it.each([
    ["postStaffOrders", "admin:orders.take", "201"],
    ["postOrdersByIdItems", "admin:orders.take", "201"],
    ["patchOrdersByIdItemsByItemId", "admin:orders.take", "200"],
    ["deleteOrdersByIdItemsByItemId", "admin:orders.take", "200"],
    ["postOrdersByIdSendToKitchen", "admin:orders.take", "200"],
    ["postOrdersByIdItemsByItemIdServed", "admin:console.status", "200"],
  ])(
    "%s is no longer a skeleton, keeps access %s and answers %s with a Ticket",
    (operationId, access, status) => {
      const operation = find(operationId);
      expect(operation["x-skeleton"]).toBeUndefined();
      expect(operation["x-access"]).toBe(access);
      expect(ticketBody(operation, status)).toEqual({
        $ref: "#/components/schemas/Ticket",
      });
    },
  );

  it("getStaffOrders lists the open tickets of the business date as Tickets", () => {
    const operation = find("getStaffOrders");
    expect(operation["x-access"]).toBe("admin:orders.take");
    expect(ticketBody(operation, "200")).toEqual({
      $ref: "#/components/schemas/TicketList",
    });
    expect(operation.responses["401"]).toBeDefined();
    expect(operation.responses["403"]).toBeDefined();
    expect(ordering.components.schemas["TicketList"]?.required).toEqual([
      "tickets",
    ]);
  });

  it.each(["postStaffOrders", "postOrdersByIdItems"])(
    "%s needs an Idempotency-Key",
    (operationId) => {
      expect(find(operationId).parameters).toContainEqual({
        $ref: "#/components/parameters/IdempotencyKey",
      });
    },
  );

  it.each([
    ["patchOrdersByIdItemsByItemId", "409"],
    ["deleteOrdersByIdItemsByItemId", "409"],
    ["postOrdersByIdSendToKitchen", "409"],
    ["postOrdersByIdItemsByItemIdServed", "409"],
    ["postOrdersByIdItems", "409"],
  ])("%s documents its %s refusals", (operationId, status) => {
    expect(find(operationId).responses[status]).toBeDefined();
  });

  it("a ticket line carries its version and kitchen stamps", () => {
    expect(ordering.components.schemas["TicketLine"]?.required).toEqual(
      expect.arrayContaining([
        "id",
        "version",
        "sent_at",
        "served_at",
        "voided_at",
      ]),
    );
  });
});
