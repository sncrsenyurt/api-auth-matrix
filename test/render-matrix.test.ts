import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Mismatch } from "../src/compare-policy.js";
import {
  buildRecord,
  renderHtml,
  renderTable,
  reportExitCode,
  writeReport,
} from "../src/render-matrix.js";
import type { ObservedMatrix } from "../src/run-matrix.js";

const matrix: ObservedMatrix = {
  roles: ["anonymous", "user", 'a"b'],
  operations: [
    {
      method: "get",
      path: "/health",
      operationId: "getHealth",
      byRole: {
        anonymous: { status: 200, classification: "allowed" },
        user: { status: 200, classification: "allowed" },
        'a"b': { status: 401, classification: "denied" },
      },
    },
    {
      method: "get",
      path: "/a<b>&c",
      operationId: "getOdd",
      byRole: {
        anonymous: { status: null, classification: "error" },
        user: { status: 200, classification: "allowed" },
        'a"b': { status: 500, classification: "other" },
      },
    },
  ],
};

const mismatches: Mismatch[] = [
  {
    method: "get",
    path: "/a<b>&c",
    operationId: "getOdd",
    role: "user",
    status: 200,
    kind: "escalation",
  },
];

describe("renderTable", () => {
  it("lines up operations and roles and marks a hole", () => {
    const lines = renderTable(matrix, mismatches).split("\n");
    expect(lines).toHaveLength(3);
    expect(lines.every((line) => line.length === lines[0].length)).toBe(true);
    expect(lines[0]).toContain("anonymous");
    expect(lines[0]).toContain("user");
    expect(lines[1]).toContain("GET /health");
    expect(lines[1]).toContain("200");
    expect(lines[1]).not.toContain("200*");
    expect(lines[2]).toContain("GET /a<b>&c");
    expect(lines[2]).toContain("err");
    expect(lines[2]).toContain("200*");
    expect(lines[2]).toContain("500");
  });
});

describe("renderHtml", () => {
  it("colors each result and escapes the operation path", () => {
    const html = renderHtml(buildRecord({ baseUrl: "http://127.0.0.1:9", matrix, mismatches }));
    expect(html).toContain('td class="allowed"');
    expect(html).toContain('td class="denied"');
    expect(html).toContain('td class="error"');
    expect(html).toContain('td class="other"');
    expect(html).toContain('td class="allowed mismatch"');
    expect(html).toContain("escalation");
    expect(html).toContain("/a&lt;b&gt;&amp;c");
    expect(html).toContain("a&quot;b");
    expect(html).not.toContain("/a<b>&c");
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
  });
});

describe("writeReport", () => {
  it("writes json and a single html file", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "matrix-"));
    const record = buildRecord({ baseUrl: "http://127.0.0.1:9", matrix, mismatches });
    await writeReport(dir, record);
    const json = JSON.parse(await readFile(path.join(dir, "matrix.json"), "utf8")) as typeof record;
    const html = await readFile(path.join(dir, "report.html"), "utf8");
    expect(json.roles).toEqual(matrix.roles);
    expect(json.operations[1].results[1]).toMatchObject({
      role: "user",
      status: 200,
      classification: "allowed",
      mismatch: "escalation",
    });
    expect(html).toContain("1 mismatch");
    expect(reportExitCode(0)).toBe(0);
    expect(reportExitCode(json.mismatches.length)).toBe(2);
  });
});
