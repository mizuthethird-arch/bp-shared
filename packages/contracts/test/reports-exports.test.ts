import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Schema = {
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  enum?: string[];
  properties?: Record<string, Schema & { $ref?: string; format?: string; const?: string }>;
};
type Operation = {
  "x-access"?: string;
  "x-skeleton"?: boolean;
  requestBody?: { content?: Record<string, { schema?: { $ref?: string } }> };
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const reports = loadYaml("openapi/reports.yaml") as unknown as Spec;
const schemas = reports.components.schemas;
const post = reports.paths["/exports"]?.post;

const bodyRef = (status: string) => post?.responses[status]?.content?.["application/json"]?.schema?.$ref;

describe("reports T122 POST /exports", () => {
  it("needs reports.view and is no longer a skeleton", () => {
    expect(post?.["x-access"]).toBe("admin:reports.view");
    expect(post?.["x-skeleton"]).toBeUndefined();
  });

  it("takes a report kind and a period", () => {
    expect(post?.requestBody?.content?.["application/json"]?.schema?.$ref).toBe(
      "#/components/schemas/ExportRequest",
    );
    const request = schemas.ExportRequest;
    expect(request?.additionalProperties).toBe(false);
    expect([...(request?.required ?? [])].sort()).toEqual(["from", "kind", "to"]);
    expect(request?.properties?.kind?.enum).toEqual(["orders", "products", "peak_hours"]);
    expect(request?.properties?.from?.format).toBe("date");
  });

  it("answers 201 with the ready export and its download link", () => {
    expect(bodyRef("201")).toBe("#/components/schemas/ExportReady");
    const ready = schemas.ExportReady;
    expect(ready?.additionalProperties).toBe(false);
    expect([...(ready?.required ?? [])].sort()).toEqual(["expires_at", "id", "kind", "status", "url"]);
    expect(ready?.properties?.status?.enum).toEqual(["ready"]);
    expect(ready?.properties?.url?.format).toBe("uri");
  });

  it("answers 422 for a bad body or period and 503 when the file cannot be stored", () => {
    expect(bodyRef("422")).toBe("#/components/schemas/Error");
    expect(bodyRef("503")).toBe("#/components/schemas/Error");
  });
});
