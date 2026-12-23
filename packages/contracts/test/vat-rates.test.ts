import { describe, expect, it } from "vitest";
import { orderCollectedData } from "../src/index.js";
import { loadYaml } from "./specs.js";

type Schema = { required?: string[]; enum?: number[] };
const catalog = loadYaml("openapi/catalog.yaml") as unknown as {
  components: { schemas: Record<string, Schema> };
};
const collected = { order_id: "o1", customer_id: null, total_cents: 1500 };

describe("T221 VAT rates", () => {
  it("a variant is sold at 10% or 21%", () => {
    expect(catalog.components.schemas["VatRate"]?.enum).toEqual([1000, 2100]);
  });

  it("order.collected takes the total by VAT rate, and may leave it out", () => {
    const lines = [
      { vat_rate_bp: 1000, total_cents: 1100 },
      { vat_rate_bp: 2100, total_cents: 400 },
    ];
    expect(orderCollectedData.parse({ ...collected, vat_lines: lines }).vat_lines).toEqual(lines);
    expect(orderCollectedData.parse(collected).vat_lines).toBeUndefined();
  });

  it("refuses a negative rate and an unknown field in a line", () => {
    for (const line of [{ vat_rate_bp: -1, total_cents: 1 }, { vat_rate_bp: 1000, total_cents: 1, name: "x" }]) {
      expect(orderCollectedData.safeParse({ ...collected, vat_lines: [line] }).success).toBe(false);
    }
  });
});
