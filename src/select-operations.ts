import type { ListedOperation } from "./list-operations.js";

export function selectOperations(
  operations: ListedOperation[],
  only: string[],
  skip: string[],
): ListedOperation[] {
  let selected = operations;
  if (only.length > 0) {
    selected = operations.filter((operation) => only.some((filter) => matches(operation, filter)));
    if (selected.length === 0) throw new Error("no operations matched --only");
  }
  if (skip.length > 0) {
    selected = selected.filter((operation) => !skip.some((filter) => matches(operation, filter)));
    if (selected.length === 0) throw new Error("no operations left after --skip");
  }
  return selected;
}

function matches(operation: ListedOperation, filter: string): boolean {
  const text = filter.trim();
  if (!text) return false;
  const candidates = [
    operation.operationId ?? "",
    operation.path,
    `${operation.method} ${operation.path}`,
    `${operation.method.toUpperCase()} ${operation.path}`,
  ];
  if (text.includes("*")) {
    const pattern = globToRegExp(text);
    return candidates.some((value) => value.length > 0 && pattern.test(value));
  }
  const wanted = text.toLowerCase();
  return candidates.some((value) => value.toLowerCase() === wanted);
}

function globToRegExp(pattern: string): RegExp {
  const body = pattern
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}$`, "i");
}
