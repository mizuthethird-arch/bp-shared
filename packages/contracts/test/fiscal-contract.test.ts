import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = {
  "x-access": string;
  "x-skeleton"?: boolean;
  parameters?: Array<{ $ref?: string; name?: string; in?: string }>;
  requestBody?: {
    required?: boolean;
    content: Record<string, { schema?: unknown }>;
  };
  responses: Record<string, { $ref?: string; content?: Record<string, { schema?: unknown }> }>;
};
type Schema = {
  required?: string[];
  properties?: Record<string, { enum?: string[]; type?: unknown }>;
  additionalProperties?: boolean;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const fiscal = loadYaml("openapi/fiscal.yaml") as unknown as Spec;
const json = (operation: Operation | undefined, status: string) =>
  operation?.responses[status]?.content?.["application/json"]?.schema;

describe("fiscal T220 contract", () => {
  it("getInternalChainVerify answers a service token with the state of the chain", () => {
    const operation = fiscal.paths["/internal/chain/verify"]?.["get"];
    expect(operation?.["x-access"]).toBe("sys");
    expect(json(operation, "200")).toEqual({ $ref: "#/components/schemas/ChainCheck" });
    expect(Object.keys(operation?.responses ?? {})).toEqual(["200", "401", "403"]);
  });

  it("an accounting export carries the link to its file", () => {
    const schema = fiscal.components.schemas["AccountingExport"];
    expect(schema?.required).toContain("download_url");
    expect(schema?.properties?.["download_url"]?.type).toEqual(["string", "null"]);
  });

  it("postOrdersByIdInvoice issues the invoice for staff who collect payments", () => {
    const operation = fiscal.paths["/orders/{id}/invoice"]?.["post"];
    expect(operation?.["x-skeleton"]).toBeUndefined();
    expect(operation?.["x-access"]).toBe("admin:payments.collect");
    expect(operation?.parameters?.some((p) => p.$ref === "#/components/parameters/IdempotencyKey")).toBe(true);
    expect(operation?.requestBody?.required).toBe(true);
    expect(operation?.requestBody?.content["application/json"]?.schema).toEqual({
      $ref: "#/components/schemas/IssueInvoice",
    });
    expect(json(operation, "200")).toEqual({ $ref: "#/components/schemas/Invoice" });
    for (const status of ["401", "403", "404", "409", "422"]) {
      expect(operation?.responses[status]).toBeDefined();
    }
  });

  it("getInvoices pages the invoice book for staff with fiscal.manage", () => {
    const operation = fiscal.paths["/invoices"]?.["get"];
    expect(operation?.["x-skeleton"]).toBeUndefined();
    expect(operation?.["x-access"]).toBe("admin:fiscal.manage");
    expect(operation?.parameters?.map((p) => p.name).filter(Boolean)).toEqual(["cursor", "limit", "from", "to"]);
    expect(json(operation, "200")).toEqual({ $ref: "#/components/schemas/InvoicePage" });
  });

  it("postInvoicesByIdRectify issues the corrective invoice", () => {
    const operation = fiscal.paths["/invoices/{id}/rectify"]?.["post"];
    expect(operation?.["x-skeleton"]).toBeUndefined();
    expect(operation?.["x-access"]).toBe("admin:fiscal.manage");
    expect(operation?.requestBody?.content["application/json"]?.schema).toEqual({
      $ref: "#/components/schemas/RectifyInvoice",
    });
    expect(json(operation, "200")).toEqual({ $ref: "#/components/schemas/Invoice" });
    for (const status of ["401", "403", "404", "409", "422"]) {
      expect(operation?.responses[status]).toBeDefined();
    }
  });

  it("getInvoicesByIdRecord shows the chained record to staff with fiscal.manage", () => {
    const operation = fiscal.paths["/invoices/{id}/record"]?.["get"];
    expect(operation?.["x-access"]).toBe("admin:fiscal.manage");
    expect(json(operation, "200")).toEqual({ $ref: "#/components/schemas/VeriFactuRecord" });
    expect(operation?.responses["404"]).toBeDefined();
  });

  it("postZReports closes a shift or a day for staff who manage shifts", () => {
    const operation = fiscal.paths["/z-reports"]?.["post"];
    expect(operation?.["x-skeleton"]).toBeUndefined();
    expect(operation?.["x-access"]).toBe("admin:shifts.manage");
    expect(operation?.parameters?.some((p) => p.$ref === "#/components/parameters/IdempotencyKey")).toBe(true);
    expect(operation?.requestBody?.content["application/json"]?.schema).toEqual({
      $ref: "#/components/schemas/GenerateZReport",
    });
    expect(json(operation, "200")).toEqual({ $ref: "#/components/schemas/ZReport" });
    for (const status of ["401", "403", "404", "409", "422"]) {
      expect(operation?.responses[status]).toBeDefined();
    }
  });

  it("postAccountingExports sends a period to an accounting target", () => {
    const operation = fiscal.paths["/accounting/exports"]?.["post"];
    expect(operation?.["x-skeleton"]).toBeUndefined();
    expect(operation?.["x-access"]).toBe("admin:fiscal.manage");
    expect(operation?.requestBody?.content["application/json"]?.schema).toEqual({
      $ref: "#/components/schemas/CreateAccountingExport",
    });
    expect(json(operation, "200")).toEqual({ $ref: "#/components/schemas/AccountingExport" });
    for (const status of ["401", "403", "422"]) {
      expect(operation?.responses[status]).toBeDefined();
    }
  });

  it("the new schemas are closed and name their enums", () => {
    const schemas = fiscal.components.schemas;
    for (const name of ["VeriFactuRecord", "GenerateZReport", "ZReport", "VatLine", "ChainCheck", "CreateAccountingExport", "AccountingExport"]) {
      expect(schemas[name]?.additionalProperties).toBe(false);
    }
    expect(schemas["VeriFactuRecord"]?.properties?.["kind"]?.enum).toEqual(["alta", "anulacion"]);
    expect(schemas["GenerateZReport"]?.properties?.["scope"]?.enum).toEqual(["shift", "day"]);
    expect(schemas["CreateAccountingExport"]?.properties?.["target"]?.enum).toEqual(["csv", "holded", "a3", "quickbooks"]);
    expect(schemas["AccountingExport"]?.properties?.["status"]?.enum).toEqual(["sent", "failed"]);
    expect(schemas["ZReport"]?.required).toContain("vat_lines");
  });

  it("Invoice names the number, amounts, record hash chain and AEAT status", () => {
    const invoice = fiscal.components.schemas["Invoice"];
    expect(invoice?.additionalProperties).toBe(false);
    expect(invoice?.required).toEqual([
      "id",
      "order_id",
      "series",
      "number",
      "kind",
      "rectifies_id",
      "issued_at",
      "base_cents",
      "vat_cents",
      "total_cents",
      "vat_lines",
      "hash",
      "previous_hash",
      "qr_url",
      "aeat_status",
      "customer",
    ]);
    expect(invoice?.properties?.["kind"]?.enum).toEqual(["simplified", "full", "rectifying"]);
    expect(invoice?.properties?.["aeat_status"]?.enum).toEqual(["pending", "accepted", "rejected"]);
  });

  it("IssueInvoice asks for the customer only when the invoice is full", () => {
    const request = fiscal.components.schemas["IssueInvoice"];
    expect(request?.additionalProperties).toBe(false);
    expect(request?.required).toEqual(["kind"]);
    expect(request?.properties?.["kind"]?.enum).toEqual(["simplified", "full"]);
    expect(fiscal.components.schemas["InvoiceCustomer"]?.required).toEqual(["name", "nif"]);
  });

  it("RectifyInvoice asks for the reason, and InvoicePage is a cursor page", () => {
    expect(fiscal.components.schemas["RectifyInvoice"]?.required).toEqual(["reason"]);
    expect(fiscal.components.schemas["InvoicePage"]?.required).toEqual(["items", "next_cursor"]);
  });
});
