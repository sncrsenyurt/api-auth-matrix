import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findPolicy, loadPolicy } from "../src/read-policy.js";
import type { ObservedMatrix } from "../src/run-matrix.js";
import { suggestPolicyText, writeSuggestedPolicy } from "../src/suggest-policy.js";
import { UsageError, parseFlags, parseSuggestFlags } from "../src/parse-flags.js";

const matrix: ObservedMatrix = {
  roles: ["anonymous", "user", "admin"],
  operations: [
    {
      method: "get",
      path: "/health",
      operationId: "getHealth",
      byRole: {
        anonymous: { status: 200, classification: "allowed" },
        user: { status: 401, classification: "denied" },
        admin: { status: 204, classification: "allowed" },
      },
    },
    {
      method: "get",
      path: "/ping",
      byRole: {
        anonymous: { status: null, classification: "error" },
        user: { status: 500, classification: "other" },
        admin: { status: 403, classification: "denied" },
      },
    },
    {
      method: "get",
      path: "/orders/{id}",
      operationId: "getOrder",
      byRole: {
        anonymous: { status: 401, classification: "denied" },
        user: { status: 200, classification: "allowed" },
        admin: { status: 401, classification: "denied" },
      },
    },
  ],
};

describe("suggestPolicyText", () => {
  it("lists roles that were allowed and loads back through the policy parser", async () => {
    const text = suggestPolicyText(matrix);
    expect(text).toBe(
      [
        "getHealth:",
        "  allow:",
        "    - anonymous",
        "    - admin",
        "",
        '"GET /ping":',
        "  allow: []",
        "",
        "getOrder:",
        "  allow:",
        "    - user",
        "",
      ].join("\n"),
    );

    const dir = await mkdtemp(path.join(tmpdir(), "suggest-"));
    const file = path.join(dir, "policy.yaml");
    await writeSuggestedPolicy(file, text, false);
    const loaded = await loadPolicy(file);
    expect(loaded.map((entry) => [entry.key, entry.access, entry.allow ?? null])).toEqual([
      ["getHealth", "listed", ["anonymous", "admin"]],
      ["GET /ping", "listed", []],
      ["getOrder", "listed", ["user"]],
    ]);
    expect(findPolicy(loaded, "get", "/ping")?.key).toBe("GET /ping");
    expect(findPolicy(loaded, "get", "/orders/{id}", "getOrder")?.allow).toEqual(["user"]);

    await expect(writeSuggestedPolicy(file, text, false)).rejects.toThrow(/already exists/);
    expect(await readFile(file, "utf8")).toBe(text);
    await writeSuggestedPolicy(file, "getHealth:\n  allow:\n    - admin\n", true);
    expect((await loadPolicy(file))[0].allow).toEqual(["admin"]);
  });
});

describe("parseSuggestFlags", () => {
  const spec = ["./openapi.yaml", "--base-url", "http://127.0.0.1:9", "--roles", "roles.yaml"];

  it("requires --output and keeps the shared flags", () => {
    const flags = parseSuggestFlags([
      ...spec,
      "--output",
      "draft.yaml",
      "--header",
      "X-Trace: 1",
      "--timeout",
      "1500",
      "--out",
      "out/run",
      "--only",
      "getHealth",
      "--force",
    ]);
    expect(flags).toMatchObject({
      spec: "./openapi.yaml",
      baseUrl: "http://127.0.0.1:9",
      rolesPath: "roles.yaml",
      outputPath: "draft.yaml",
      outDir: "out/run",
      timeoutMs: 1500,
      only: ["getHealth"],
      force: true,
      headers: [{ name: "X-Trace", value: "1" }],
    });
  });

  it("rejects a missing output, --policy, and --force on the check command", () => {
    expect(() => parseSuggestFlags(spec)).toThrow(/missing --output/);
    expect(() => parseSuggestFlags([...spec, "--output", "p.yaml", "--policy", "old.yaml"])).toThrow(
      /suggest does not take --policy/,
    );
    expect(() => parseFlags([...spec, "--policy", "p.yaml", "--force"])).toThrow(UsageError);
    expect(() => parseFlags([...spec, "--policy", "p.yaml", "--output", "p.yaml"])).toThrow(/unknown flag --output/);
  });
});
