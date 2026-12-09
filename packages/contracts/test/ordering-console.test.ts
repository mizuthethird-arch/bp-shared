import { describe, expect, it } from "vitest";
import { loadYaml } from "./specs.js";

type Operation = {
  "x-access": string;
  "x-skeleton"?: boolean;
  parameters?: { name?: string; in?: string }[];
  responses: Record<
    string,
    {
      headers?: Record<string, unknown>;
      content?: Record<string, { schema?: unknown }>;
    }
  >;
};
type Schema = { required?: string[]; properties?: Record<string, unknown> };
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const ordering = loadYaml("openapi/ordering.yaml") as unknown as Spec;
const board = ordering.paths["/console/orders"]?.["get"] as Operation;

describe("ordering T116 console board", () => {
  it("is no longer a skeleton and keeps orders.view", () => {
    expect(board["x-skeleton"]).toBeUndefined();
    expect(board["x-access"]).toBe("admin:orders.view");
  });

  it("answers the board with an ETag, and 304 for a matching If-None-Match", () => {
    expect(
      board.responses["200"]?.content?.["application/json"]?.schema,
    ).toEqual({ $ref: "#/components/schemas/ConsoleBoard" });
    expect(board.responses["200"]?.headers?.["ETag"]).toBeDefined();
    expect(board.responses["304"]).toBeDefined();
    expect(board.parameters).toContainEqual(
      expect.objectContaining({ name: "If-None-Match", in: "header" }),
    );
  });

  it("has the three columns and cards with wait time and late flag", () => {
    expect(ordering.components.schemas["ConsoleBoard"]?.required).toEqual([
      "business_date",
      "new",
      "preparing",
      "ready",
    ]);
    expect(ordering.components.schemas["ConsoleCard"]?.required).toEqual(
      expect.arrayContaining([
        "id",
        "number",
        "channel",
        "status",
        "pickup_at",
        "minutes_waiting",
        "late",
        "lines",
      ]),
    );
  });
});
