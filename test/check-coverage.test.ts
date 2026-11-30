import { describe, expect, it } from "vitest";
import { checkCoverage, formatCoverageGap, runExitCode } from "../src/check-coverage.js";
import type { ListedOperation } from "../src/list-operations.js";
import type { PolicyOperation } from "../src/read-policy.js";

const operations: ListedOperation[] = [
  op("get", "/health", "getHealth"),
  op("get", "/orders/{id}", "getOrder"),
  op("post", "/ping"),
];

describe("checkCoverage", () => {
  it("accepts an id match and a method path match", () => {
    const policy = [
      entry("getHealth"),
      entry("GET /orders/{id}"),
      entry("POST /ping"),
    ];
    expect(checkCoverage(operations, policy)).toEqual([]);
  });

  it("reports a missing operation and an entry that matches nothing", () => {
    const policy = [entry("getHealth"), entry("oldReport"), entry("GET /gone")];
    const gaps = checkCoverage(operations, policy);
    expect(gaps.map(formatCoverageGap)).toEqual([
      "missing policy for getOrder",
      "missing policy for POST /ping",
      "unused policy entry oldReport",
      "unused policy entry GET /gone",
    ]);
  });

  it("keeps a path entry used when the operation also has an id", () => {
    const gaps = checkCoverage(operations, [entry("getOrder"), entry("GET /orders/{id}")]);
    expect(gaps.map((gap) => `${gap.kind} ${gap.label}`)).toEqual([
      "missing getHealth",
      "missing POST /ping",
    ]);
  });

  it("exits 1 for a gap, 2 for a hole, and 0 when both are clear", () => {
    expect(runExitCode(1, 3)).toBe(1);
    expect(runExitCode(0, 2)).toBe(2);
    expect(runExitCode(0, 0)).toBe(0);
  });
});

function op(method: string, path: string, operationId?: string): ListedOperation {
  const operation: ListedOperation = { method, path, parameters: [] };
  if (operationId) operation.operationId = operationId;
  return operation;
}

function entry(key: string): PolicyOperation {
  return { key, access: "listed", allow: ["user"], resources: {} };
}
