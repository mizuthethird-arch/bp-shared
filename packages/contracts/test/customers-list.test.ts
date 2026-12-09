import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = {
  "x-access": string;
  "x-skeleton"?: boolean;
  parameters?: { name?: string; $ref?: string }[];
  responses: Record<string, { content?: Record<string, { schema?: unknown }> }>;
};
type Schema = {
  required?: string[];
  enum?: string[];
  properties?: Record<string, Schema & { type?: unknown }>;
  items?: Schema;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const customers = loadYaml("openapi/customers.yaml") as unknown as Spec;
const ordering = loadYaml("openapi/ordering.yaml") as unknown as Spec;
const asyncapi = loadYaml("asyncapi.yaml") as unknown as {
  components: { messages: Record<string, { payload: Schema }> };
};
const op = (path: string, method: string) =>
  customers.paths[path]?.[method] as Operation;
const body = (path: string) =>
  op(path, "get").responses["200"]?.content?.["application/json"]?.schema;

describe("customers T150 staff list", () => {
  it.each([["/customers"], ["/customers/{id}"]])(
    "GET %s is declared for customers.view",
    (path) => {
      expect(op(path, "get")["x-skeleton"]).toBeUndefined();
      expect(op(path, "get")["x-access"]).toBe("admin:customers.view");
    },
  );

  it("answers a CustomerList and a CustomerDetail", () => {
    expect(body("/customers")).toEqual({
      $ref: "#/components/schemas/CustomerList",
    });
    expect(body("/customers/{id}")).toEqual({
      $ref: "#/components/schemas/CustomerDetail",
    });
  });

  it("filters by kind and searches by name or last three digits", () => {
    const names = op("/customers", "get").parameters?.map((p) => p.name);
    expect(names).toEqual(["kind", "q", "cursor"]);
  });

  it("shows only masked contact data", () => {
    const summary = customers.components.schemas["CustomerSummary"];
    expect(summary?.required).toEqual([
      "id",
      "name",
      "kind",
      "phone_masked",
      "email_masked",
      "orders_count",
      "last_order_at",
    ]);
    expect(summary?.properties?.["phone"]).toBeUndefined();
    expect(summary?.properties?.["email"]).toBeUndefined();
    expect(customers.components.schemas["CustomerKind"]?.enum).toEqual([
      "account",
      "guest",
    ]);
  });

  it("lists the usual items in the detail", () => {
    const detail = customers.components.schemas["CustomerDetail"];
    expect(detail?.required).toContain("usual_items");
    expect(detail?.required).toContain("first_order_at");
  });

  it("keeps T151 and T152 routes as skeletons", () => {
    expect(op("/me/preferences", "patch")["x-skeleton"]).toBe(true);
    expect(op("/data-requests", "get")["x-skeleton"]).toBe(true);
  });
});

describe("order.created carries what customers needs", () => {
  const data =
    asyncapi.components.messages["order.created"]?.payload.properties?.[
      "data"
    ];

  it("adds optional name, phone and items", () => {
    expect(data?.required).toEqual([
      "order_id",
      "number",
      "channel",
      "total_cents",
      "pickup_at",
    ]);
    expect(data?.properties?.["customer_name"]).toBeDefined();
    expect(data?.properties?.["customer_phone"]).toBeDefined();
    expect(data?.properties?.["items"]?.items?.required).toEqual([
      "variant_id",
      "name",
      "qty",
    ]);
  });

  it("lets checkout take an optional phone", () => {
    const checkout = JSON.stringify(
      ordering.components.schemas["PlaceOrder"],
    );
    expect(checkout).toContain("customer_phone");
  });
});

describe("customer.created", () => {
  it("says whether the customer has an account as a boolean", async () => {
    const { customerCreatedData: CustomerCreatedData } = await import("../src/generated/events.js");
    expect(CustomerCreatedData.safeParse({ customer_id: "c", venue_id: "v", has_account: true }).success).toBe(true);
    expect(CustomerCreatedData.safeParse({ customer_id: "c", venue_id: "v", has_account: "true" }).success).toBe(false);
  });
});
