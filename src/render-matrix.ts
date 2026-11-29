import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Mismatch, MismatchKind } from "./compare-policy.js";
import { formatMismatch } from "./compare-policy.js";
import type { ObservedCall, ObservedMatrix, ObservedOperation } from "./run-matrix.js";

export type MatrixResult = {
  role: string;
  status: number | null;
  classification: ObservedCall["classification"];
  mismatch?: MismatchKind;
};

export type MatrixRecord = {
  baseUrl: string;
  roles: string[];
  mismatches: Mismatch[];
  operations: Array<{
    method: string;
    path: string;
    operationId?: string;
    results: MatrixResult[];
  }>;
};

export function reportExitCode(mismatchCount: number): 0 | 2 {
  return mismatchCount === 0 ? 0 : 2;
}

export function buildRecord(input: {
  baseUrl: string;
  matrix: ObservedMatrix;
  mismatches: Mismatch[];
}): MatrixRecord {
  const marks = mismatchIndex(input.mismatches);
  return {
    baseUrl: input.baseUrl,
    roles: input.matrix.roles,
    mismatches: input.mismatches,
    operations: input.matrix.operations.map((operation) => {
      const row: MatrixRecord["operations"][number] = {
        method: operation.method,
        path: operation.path,
        results: input.matrix.roles.map((role) => resultFor(operation, role, marks)),
      };
      if (operation.operationId !== undefined) row.operationId = operation.operationId;
      return row;
    }),
  };
}

export function renderTable(matrix: ObservedMatrix, mismatches: Mismatch[]): string {
  const marks = mismatchIndex(mismatches);
  const header = ["operation", ...matrix.roles];
  const rows = matrix.operations.map((operation) => {
    const cells = matrix.roles.map((role) => cellText(operation.byRole[role], markFor(operation, role, marks)));
    return [operationLabel(operation), ...cells];
  });
  const widths = header.map((label, index) => {
    const values = [label, ...rows.map((row) => row[index] ?? "")];
    return Math.max(...values.map((value) => value.length));
  });
  return [header, ...rows]
    .map((row) => row.map((value, index) => pad(value, widths[index] ?? value.length)).join("  "))
    .join("\n");
}

export function renderHtml(record: MatrixRecord): string {
  const rows = record.operations
    .map((operation) => {
      const cells = operation.results
        .map((result) => {
          const classes: string[] = [result.classification];
          if (result.mismatch) classes.push("mismatch");
          const status = result.classification === "error" || result.status === null ? "err" : String(result.status);
          const kind = result.mismatch ? `<span class="kind">${escapeHtml(result.mismatch)}</span>` : "";
          return `<td class="${classes.join(" ")}">${escapeHtml(status)}${kind}</td>`;
        })
        .join("");
      return `<tr><th>${escapeHtml(operationLabel(operation))}</th>${cells}</tr>`;
    })
    .join("\n");
  const head = record.roles.map((role) => `<th>${escapeHtml(role)}</th>`).join("");
  const mismatchBlock =
    record.mismatches.length === 0
      ? "<p>no mismatches</p>"
      : `<ul>\n${record.mismatches.map((mismatch) => `<li>${escapeHtml(formatMismatch(mismatch))}</li>`).join("\n")}\n</ul>`;
  const summary =
    record.mismatches.length === 1 ? "1 mismatch" : `${record.mismatches.length} mismatches`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>auth matrix</title>
<style>
body { font: 14px/1.4 sans-serif; margin: 24px; color: #1c1c1c; }
table { border-collapse: collapse; }
th, td { border: 1px solid #ccc; padding: 6px 10px; text-align: left; vertical-align: top; }
td.allowed { background: #dff3df; }
td.denied { background: #eeeeee; }
td.error { background: #f8d0d0; }
td.other { background: #f8e8c4; }
td.mismatch { box-shadow: inset 0 0 0 2px #9a3412; }
.kind { display: block; font-size: 12px; color: #6b2d12; }
</style>
</head>
<body>
<h1>auth matrix</h1>
<p>${escapeHtml(record.baseUrl)}. ${record.operations.length} operations, ${record.roles.length} roles, ${escapeHtml(summary)}.</p>
<table>
<thead><tr><th>operation</th>${head}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
<h2>mismatches</h2>
${mismatchBlock}
</body>
</html>
`;
}

export async function writeReport(outDir: string, record: MatrixRecord): Promise<void> {
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "matrix.json"), `${JSON.stringify(record, null, 2)}\n`, "utf8");
  await writeFile(path.join(outDir, "report.html"), renderHtml(record), "utf8");
}

function resultFor(
  operation: ObservedOperation,
  role: string,
  marks: Map<string, MismatchKind>,
): MatrixResult {
  const call = operation.byRole[role];
  const mismatch = markFor(operation, role, marks);
  if (!call) {
    const missing: MatrixResult = { role, status: null, classification: "error" };
    if (mismatch) missing.mismatch = mismatch;
    return missing;
  }
  const result: MatrixResult = {
    role,
    status: call.status,
    classification: call.classification,
  };
  if (mismatch) result.mismatch = mismatch;
  return result;
}

function cellText(call: ObservedCall | undefined, mismatch: MismatchKind | undefined): string {
  if (!call) return "";
  const base = call.classification === "error" || call.status === null ? "err" : String(call.status);
  return mismatch ? `${base}*` : base;
}

function operationLabel(operation: { method: string; path: string }): string {
  return `${operation.method.toUpperCase()} ${operation.path}`;
}

function mismatchIndex(mismatches: Mismatch[]): Map<string, MismatchKind> {
  const marks = new Map<string, MismatchKind>();
  for (const mismatch of mismatches) marks.set(cellKey(mismatch), mismatch.kind);
  return marks;
}

function markFor(
  operation: { method: string; path: string; operationId?: string },
  role: string,
  marks: Map<string, MismatchKind>,
): MismatchKind | undefined {
  return marks.get(cellKey({ method: operation.method, path: operation.path, operationId: operation.operationId, role }));
}

function cellKey(cell: { method: string; path: string; operationId?: string; role: string }): string {
  return `${cell.method}\n${cell.path}\n${cell.operationId ?? ""}\n${cell.role}`;
}

function pad(value: string, width: number): string {
  if (value.length >= width) return value;
  return value + " ".repeat(width - value.length);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
