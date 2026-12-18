import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = {
  "x-access": string;
  "x-skeleton"?: boolean;
  responses: Record<string, { content?: Record<string, { schema?: unknown }> }>;
};
type Schema = {
  required?: string[];
  enum?: string[];
  properties?: Record<string, unknown>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, Schema>;
    parameters: Record<string, { schema: Schema }>;
  };
};

const content = loadYaml("openapi/content.yaml") as unknown as Spec;
const op = (path: string, method: string) =>
  content.paths[path]?.[method] as Operation;

describe("content T200 agenda and pages", () => {
  const routes: [string, string, string][] = [
    ["/events", "get", "pub"],
    ["/events", "post", "admin:content.manage"],
    ["/events/{id}", "get", "pub"],
    ["/events/{id}", "patch", "admin:content.manage"],
    ["/events/{id}", "delete", "admin:content.manage"],
    ["/events/{id}.ics", "get", "pub"],
    ["/content/events", "get", "admin:content.manage"],
    ["/pages/{slug}", "get", "pub"],
    ["/pages/{slug}", "put", "admin:content.manage"],
    ["/content/pages/{slug}", "get", "admin:content.manage"],
    ["/media/uploads", "post", "admin:content.manage"],
    ["/media/uploads/{id}/confirm", "post", "admin:content.manage"],
  ];

  it.each(routes)(
    "%s %s is declared with its access",
    (path, method, access) => {
      expect(op(path, method)["x-skeleton"]).toBeUndefined();
      expect(op(path, method)["x-access"]).toBe(access);
    },
  );

  it("answers events as Event and lists as EventList", () => {
    expect(
      op("/events", "post").responses["201"]?.content?.["application/json"]
        ?.schema,
    ).toEqual({
      $ref: "#/components/schemas/Event",
    });
    expect(
      op("/events", "get").responses["200"]?.content?.["application/json"]
        ?.schema,
    ).toEqual({
      $ref: "#/components/schemas/EventList",
    });
  });

  it("serves the calendar file as text/calendar", () => {
    expect(
      op("/events/{id}.ics", "get").responses["200"]?.content?.[
        "text/calendar"
      ],
    ).toBeDefined();
  });

  it("knows the four categories and three statuses of the panel", () => {
    expect(content.components.schemas["EventCategory"]?.enum).toEqual([
      "football",
      "music",
      "special_menu",
      "party",
    ]);
    expect(content.components.schemas["EventStatus"]?.enum).toEqual([
      "draft",
      "scheduled",
      "published",
    ]);
  });

  it("limits pages to the four public slugs", () => {
    expect(content.components.parameters["PageSlug"]?.schema.enum).toEqual([
      "historia",
      "aviso-legal",
      "privacidad",
      "cookies",
    ]);
  });

  it("answers an upload with a signed URL and a confirmed image with its public path", () => {
    const schemas = content.components.schemas;
    expect(schemas["ImageUpload"]?.required).toEqual(["media_id", "upload_url", "expires_at"]);
    expect(schemas["Image"]?.required).toEqual(["id", "url", "content_type"]);
    expect(schemas["ImageUploadRequest"]?.required).toEqual(["content_type", "bytes"]);
  });

  it("keeps T258 and T260 as skeletons", () => {
    expect(op("/social/posts", "post")["x-skeleton"]).toBe(true);
    expect(op("/events/{id}/rsvp", "post")["x-skeleton"]).toBe(true);
  });
});
