import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Schema = {
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema & { $ref?: string; minimum?: number; maximum?: number; enum?: string[] }>;
  items?: Schema & { $ref?: string };
};
type Operation = {
  "x-access"?: string;
  "x-skeleton"?: boolean;
  parameters?: { name?: string; in?: string; required?: boolean; $ref?: string }[];
  requestBody?: { content?: Record<string, { schema?: { $ref?: string } }> };
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema>; parameters: Record<string, { name: string; in: string; required?: boolean }> };
};

const reports = loadYaml("openapi/reports.yaml") as unknown as Spec;
const schemas = reports.components.schemas;

const periodRoutes: [string, string][] = [
  ["/reports/summary", "PeriodSummary"],
  ["/reports/orders-by-day", "OrdersByDay"],
  ["/reports/top-products", "TopProducts"],
  ["/reports/peak-hours", "PeakHours"],
];

function bodyRef(operation: Operation | undefined, status: string): string | undefined {
  return operation?.responses[status]?.content?.["application/json"]?.schema?.$ref;
}

function exactFields(name: string): string[] {
  const schema = schemas[name];
  expect(schema?.additionalProperties).toBe(false);
  expect([...(schema?.required ?? [])].sort()).toEqual(Object.keys(schema?.properties ?? {}).sort());
  return Object.keys(schema?.properties ?? {}).sort();
}

describe("reports T121 period routes", () => {
  it.each(periodRoutes)("%s needs reports.view, takes from and to, and answers %s", (path, schema) => {
    const get = reports.paths[path]?.get;
    expect(get?.["x-access"]).toBe("admin:reports.view");
    expect(get?.["x-skeleton"]).toBeUndefined();
    expect(get?.parameters?.map((p) => p.$ref).sort()).toEqual([
      "#/components/parameters/FromDate",
      "#/components/parameters/ToDate",
    ]);
    expect(bodyRef(get, "200")).toBe(`#/components/schemas/${schema}`);
    expect(bodyRef(get, "422")).toBe("#/components/schemas/Error");
  });

  it("declares from and to as required query dates", () => {
    expect(reports.components.parameters.FromDate).toMatchObject({ name: "from", in: "query", required: true });
    expect(reports.components.parameters.ToDate).toMatchObject({ name: "to", in: "query", required: true });
  });

  it("summary has counts, sales and the on-time share", () => {
    expect(exactFields("PeriodSummary")).toEqual(
      ["average_ticket_cents", "cancelled", "from", "on_time_pct", "orders", "revenue_cents", "to"].sort(),
    );
    expect(schemas.PeriodSummary?.properties?.on_time_pct?.type).toEqual(["integer", "null"]);
    expect(schemas.PeriodSummary?.properties?.average_ticket_cents?.type).toEqual(["integer", "null"]);
  });

  it("orders by day has one row per day split by app and bar and table", () => {
    expect(exactFields("OrdersByDay")).toEqual(["days", "from", "to"]);
    expect(schemas.OrdersByDay?.properties?.days?.items?.$ref).toBe("#/components/schemas/DayOrders");
    expect(schemas.DayOrders?.properties?.whatsapp?.type).toEqual(["integer", "null"]);
    expect(exactFields("DayOrders")).toEqual(["app", "bar_and_table", "business_date", "total", "whatsapp"]);
  });

  it("top products lists variants by quantity", () => {
    expect(exactFields("TopProducts")).toEqual(["from", "products", "to"]);
    expect(schemas.TopProducts?.properties?.products?.items?.$ref).toBe("#/components/schemas/ProductSales");
    expect(exactFields("ProductSales")).toEqual(["name", "qty", "variant_id"]);
  });

  it("peak hours lists the 24 Madrid hours with late orders", () => {
    expect(exactFields("PeakHours")).toEqual(["from", "hours", "to"]);
    expect(schemas.PeakHours?.properties?.hours?.items?.$ref).toBe("#/components/schemas/HourLoad");
    expect(exactFields("HourLoad")).toEqual(["hour", "late", "orders"]);
    expect(schemas.HourLoad?.properties?.hour).toMatchObject({ minimum: 0, maximum: 23 });
  });

  it("PUT /reports/channel-tallies stores the WhatsApp count of a day", () => {
    const put = reports.paths["/reports/channel-tallies"]?.put;
    expect(put?.["x-access"]).toBe("admin:reports.view");
    expect(put?.["x-skeleton"]).toBeUndefined();
    expect(put?.requestBody?.content?.["application/json"]?.schema?.$ref).toBe("#/components/schemas/ChannelTally");
    expect(bodyRef(put, "200")).toBe("#/components/schemas/ChannelTally");
    expect(bodyRef(put, "422")).toBe("#/components/schemas/Error");
    expect(exactFields("ChannelTally")).toEqual(["business_date", "channel", "count"]);
    expect(schemas.ChannelTally?.properties?.channel?.enum).toEqual(["whatsapp"]);
    expect(schemas.ChannelTally?.properties?.count).toMatchObject({ minimum: 0, maximum: 10000 });
  });
});
