import { describe, expect, it } from "vitest";
import type { ListedOperation } from "../src/list-operations.js";
import { selectOperations } from "../src/select-operations.js";

const operations = [
  op("get", "/health", "getHealth"),
  op("get", "/orders/{id}", "getOrder"),
  op("post", "/notes", "createNote"),
  op("delete", "/orders/{id}", "deleteOrder"),
];

describe("selectOperations", () => {
  it("keeps every operation when no filter is set", () => {
    expect(selectOperations(operations, [], []).map((operation) => operation.operationId)).toEqual([
      "getHealth",
      "getOrder",
      "createNote",
      "deleteOrder",
    ]);
  });

  it("matches an id, a path, or a method and path", () => {
    expect(ids(selectOperations(operations, ["getorder"], []))).toEqual(["getOrder"]);
    expect(ids(selectOperations(operations, ["/health"], []))).toEqual(["getHealth"]);
    expect(ids(selectOperations(operations, ["post /notes"], []))).toEqual(["createNote"]);
  });

  it("applies a wildcard, then skip", () => {
    expect(ids(selectOperations(operations, ["get*"], ["getHealth"]))).toEqual(["getOrder"]);
    expect(ids(selectOperations(operations, ["/orders/*"], []))).toEqual(["getOrder", "deleteOrder"]);
  });

  it("rejects a filter that leaves nothing", () => {
    expect(() => selectOperations(operations, ["missing"], [])).toThrow(/no operations matched --only/);
    expect(() => selectOperations(operations, [], ["*"])).toThrow(/no operations left after --skip/);
  });
});

function ids(operations: ListedOperation[]): Array<string | undefined> {
  return operations.map((operation) => operation.operationId);
}

function op(method: string, path: string, operationId: string): ListedOperation {
  return { method, path, operationId, parameters: [] };
}
