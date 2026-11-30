import type { ListedOperation } from "./list-operations.js";
import type { PolicyOperation } from "./read-policy.js";

export type CoverageGap = {
  kind: "missing" | "unused";
  label: string;
};

export function checkCoverage(operations: ListedOperation[], policy: PolicyOperation[]): CoverageGap[] {
  const gaps: CoverageGap[] = [];
  for (const operation of operations) {
    if (policy.some((entry) => entryMatches(entry, operation))) continue;
    gaps.push({ kind: "missing", label: operation.operationId ?? `${operation.method.toUpperCase()} ${operation.path}` });
  }
  for (const entry of policy) {
    if (operations.some((operation) => entryMatches(entry, operation))) continue;
    gaps.push({ kind: "unused", label: entry.key });
  }
  return gaps;
}

export function formatCoverageGap(gap: CoverageGap): string {
  if (gap.kind === "missing") return `missing policy for ${gap.label}`;
  return `unused policy entry ${gap.label}`;
}

export function runExitCode(gapCount: number, mismatchCount: number): 0 | 1 | 2 {
  if (gapCount > 0) return 1;
  if (mismatchCount > 0) return 2;
  return 0;
}

function entryMatches(entry: PolicyOperation, operation: ListedOperation): boolean {
  if (operation.operationId && entry.key === operation.operationId) return true;
  const label = `${operation.method.toUpperCase()} ${operation.path}`;
  return entry.key.toLowerCase() === label.toLowerCase();
}
