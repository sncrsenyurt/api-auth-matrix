import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ObservedMatrix } from "./run-matrix.js";

const PLAIN_KEY = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export function suggestPolicyText(matrix: ObservedMatrix): string {
  if (matrix.operations.length === 0) return "{}\n";
  const blocks = matrix.operations.map((operation) => {
    const key = operation.operationId ?? `${operation.method.toUpperCase()} ${operation.path}`;
    const allowed = matrix.roles.filter((role) => operation.byRole[role]?.classification === "allowed");
    const lines = [`${yamlKey(key)}:`];
    if (allowed.length === 0) {
      lines.push("  allow: []");
      return lines.join("\n");
    }
    lines.push("  allow:");
    for (const role of allowed) lines.push(`    - ${yamlKey(role)}`);
    return lines.join("\n");
  });
  return `${blocks.join("\n\n")}\n`;
}

export async function writeSuggestedPolicy(filePath: string, text: string, force: boolean): Promise<void> {
  const dir = path.dirname(filePath);
  if (dir && dir !== ".") await mkdir(dir, { recursive: true });
  try {
    await writeFile(filePath, text, { encoding: "utf8", flag: force ? "w" : "wx" });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EEXIST") {
      throw new Error(`policy file already exists: ${filePath} (pass --force to overwrite)`);
    }
    throw err;
  }
}

function yamlKey(key: string): string {
  if (PLAIN_KEY.test(key)) return key;
  return JSON.stringify(key);
}
