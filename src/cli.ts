#!/usr/bin/env node
import { checkCoverage, formatCoverageGap, runExitCode } from "./check-coverage.js";
import { comparePolicy, formatMismatch } from "./compare-policy.js";
import { helpText, isHelpRequest, parseFlags, parseSuggestFlags, UsageError } from "./parse-flags.js";
import { listOperations } from "./list-operations.js";
import { loadOpenApi } from "./read-openapi.js";
import { loadPolicy } from "./read-policy.js";
import { loadRoles } from "./read-roles.js";
import { buildRecord, renderTable, writeReport } from "./render-matrix.js";
import { runMatrix } from "./run-matrix.js";
import { selectOperations } from "./select-operations.js";
import { suggestPolicyText, writeSuggestedPolicy } from "./suggest-policy.js";

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  if (isHelpRequest(argv)) {
    console.log(helpText());
    return 0;
  }
  if (argv[0] === "suggest") return runSuggest(argv.slice(1));
  return runCheck(argv);
}

async function runCheck(argv: string[]): Promise<number> {
  const flags = parseFlags(argv);
  const spec = await loadOpenApi(flags.spec);
  const roles = await loadRoles(flags.rolesPath);
  const policy = await loadPolicy(flags.policyPath);
  const listed = listOperations(spec.document, flags.spec);
  const gaps = checkCoverage(listed, policy);
  const matrix = await runMatrix({
    operations: selectOperations(listed, flags.only, flags.skip),
    roles,
    policy,
    baseUrl: flags.baseUrl,
    timeoutMs: flags.timeoutMs,
    extraHeaders: flags.headers,
  });
  const mismatches = comparePolicy(matrix, policy);
  const shownBase = visibleBase(flags.baseUrl);
  const record = buildRecord({ baseUrl: shownBase, matrix, mismatches });

  console.log(summaryLine(spec.version, shownBase, matrix.operations.length, matrix.roles.length, flags));
  for (const gap of gaps) console.log(formatCoverageGap(gap));
  console.log(renderTable(matrix, mismatches));
  if (mismatches.length === 0) console.log("no mismatches");
  else for (const mismatch of mismatches) console.log(formatMismatch(mismatch));

  await writeReport(flags.outDir, record);
  return runExitCode(gaps.length, mismatches.length);
}

async function runSuggest(argv: string[]): Promise<number> {
  const flags = parseSuggestFlags(argv);
  const spec = await loadOpenApi(flags.spec);
  const roles = await loadRoles(flags.rolesPath);
  const listed = listOperations(spec.document, flags.spec);
  const matrix = await runMatrix({
    operations: selectOperations(listed, flags.only, flags.skip),
    roles,
    baseUrl: flags.baseUrl,
    timeoutMs: flags.timeoutMs,
    extraHeaders: flags.headers,
  });
  const shownBase = visibleBase(flags.baseUrl);
  const record = buildRecord({ baseUrl: shownBase, matrix, mismatches: [] });
  const text = suggestPolicyText(matrix);

  console.log(summaryLine(spec.version, shownBase, matrix.operations.length, matrix.roles.length, flags));
  console.log(renderTable(matrix, []));
  await writeSuggestedPolicy(flags.outputPath, text, flags.force);
  console.log(`wrote ${flags.outputPath}`);
  await writeReport(flags.outDir, record);
  return 0;
}

function summaryLine(
  version: string,
  shownBase: string,
  operationCount: number,
  roleCount: number,
  flags: { headers: { name: string }[]; timeoutMs: number; outDir: string },
): string {
  const headerNote = flags.headers.length === 1 ? "1 extra header" : `${flags.headers.length} extra headers`;
  return `openapi ${version} at ${shownBase}, ${operationCount} operations, ${roleCount} roles, ${headerNote}, timeout ${flags.timeoutMs}ms, out ${flags.outDir}`;
}

function visibleBase(baseUrl: string): string {
  const url = new URL(baseUrl);
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  if (url.pathname === "/") return url.origin;
  return `${url.origin}${url.pathname}`;
}

main().then(
  (code) => {
    process.exit(code);
  },
  (err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(message);
    if (err instanceof UsageError) console.error("run with --help for usage");
    process.exit(1);
  },
);
