import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = {
  "x-access": string;
  "x-skeleton"?: boolean;
  responses: Record<string, { content?: Record<string, { schema?: unknown }> }>;
};
type Schema = {
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, { maxLength?: number; minLength?: number }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const content = loadYaml("openapi/content.yaml") as unknown as Spec;
const op = (path: string, method: string) =>
  content.paths[path]?.[method] as Operation;
const schemaOf = (operation: Operation, status: string) =>
  operation.responses[status]?.content?.["application/json"]?.schema;

describe("content T216 announcements", () => {
  const routes: [string, string, string][] = [
    ["/announcements", "get", "pub"],
    ["/announcements", "post", "admin:content.manage"],
    ["/announcements/{id}", "patch", "admin:content.manage"],
    ["/announcements/{id}", "delete", "admin:content.manage"],
    ["/content/announcements", "get", "admin:content.manage"],
  ];

  it.each(routes)("%s %s is declared with its access", (path, method, access) => {
    expect(op(path, method)["x-skeleton"]).toBeUndefined();
    expect(op(path, method)["x-access"]).toBe(access);
  });

  it("answers lists as AnnouncementList and one as Announcement", () => {
    const list = { $ref: "#/components/schemas/AnnouncementList" };
    const one = { $ref: "#/components/schemas/Announcement" };
    expect(schemaOf(op("/announcements", "get"), "200")).toEqual(list);
    expect(schemaOf(op("/content/announcements", "get"), "200")).toEqual(list);
    expect(schemaOf(op("/announcements", "post"), "201")).toEqual(one);
    expect(schemaOf(op("/announcements/{id}", "patch"), "200")).toEqual(one);
    expect(op("/announcements/{id}", "delete").responses["204"]).toBeDefined();
    expect(op("/announcements/{id}", "patch").responses["404"]).toBeDefined();
  });

  it("keeps the announcement shape exact, with both texts", () => {
    const schema = content.components.schemas["Announcement"] as Schema;
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual([
      "id",
      "text_es",
      "text_gl",
      "active",
      "ends_at",
      "updated_by",
      "updated_at",
    ]);
    const input = content.components.schemas["AnnouncementInput"] as Schema;
    expect(input.required).toEqual(["text_es", "text_gl"]);
    expect(input.properties?.["text_es"]?.maxLength).toBe(160);
    expect(input.properties?.["text_es"]?.minLength).toBe(1);
  });

  it("raises the content contract to 0.3.0", () => {
    expect(content.info.version).toBe("0.3.0");
  });
});
