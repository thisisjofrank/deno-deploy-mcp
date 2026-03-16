import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readDenoConfig, runCommand, spawnAndCapture } from "../utils.ts";

export function registerDevTools(server: McpServer) {
  // -------------------------------------------------------------------------
  // lint_and_fmt
  // -------------------------------------------------------------------------
  server.tool(
    "lint_and_fmt",
    "Format and lint a Deno project (runs: deno fmt && deno lint). Returns any issues found.",
    {
      dir: z.string().describe("Path to the app directory"),
      check_only: z
        .boolean()
        .optional()
        .describe(
          "If true, run deno fmt --check instead of actually formatting (default false)",
        ),
    },
    async ({ dir, check_only = false }) => {
      const fmtArgs = ["deno", "fmt"];
      if (check_only) fmtArgs.push("--check");

      const fmt = await runCommand(fmtArgs, dir);
      const lint = await runCommand(["deno", "lint"], dir);

      const out =
        `=== deno fmt${check_only ? " --check" : ""} ===\n` +
        (fmt.output || "✓ No issues") +
        `\n\n=== deno lint ===\n` +
        (lint.output || "✓ No issues");

      return {
        content: [{ type: "text", text: out }],
        isError: !fmt.success || !lint.success,
      };
    },
  );

  // -------------------------------------------------------------------------
  // run_dev
  // -------------------------------------------------------------------------
  server.tool(
    "run_dev",
    "Start the dev server for a Deno app (runs: deno task dev) and capture its initial output. The process continues running in the background.",
    {
      dir: z.string().describe("Path to the app directory"),
      timeout_ms: z
        .number()
        .optional()
        .describe(
          "How long to wait for initial output, in ms (default 5000). Increase for slow starts.",
        ),
    },
    async ({ dir, timeout_ms = 5000 }) => {
      const config = await readDenoConfig(dir);
      if (!config?.tasks?.dev) {
        return {
          content: [
            {
              type: "text",
              text: 'No "dev" task found in deno.json. Add one under "tasks": { "dev": "deno run --allow-net main.ts" }',
            },
          ],
          isError: true,
        };
      }

      const { pid, output } = await spawnAndCapture(
        ["deno", "task", "dev"],
        dir,
        timeout_ms,
        /listening|started|ready|http/i,
      );

      return {
        content: [
          {
            type: "text",
            text:
              `Dev server started (PID ${pid}).\n\n` +
              (output || "(no initial output yet)") +
              "\n\nThe process is running in the background.",
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // start_tunnel
  // -------------------------------------------------------------------------
  server.tool(
    "start_tunnel",
    "Start a Deno Deploy tunnel for local development (runs: deno run --allow-all --tunnel <entrypoint>). " +
      "Exposes your local server publicly and syncs env vars from Deno Deploy. " +
      "Returns the tunnel URL once available.",
    {
      dir: z.string().describe("Path to the app directory"),
      entrypoint: z
        .string()
        .optional()
        .describe('Entry file to run (default: "main.ts")'),
      timeout_ms: z
        .number()
        .optional()
        .describe("How long to wait for the tunnel URL, in ms (default 10000)"),
    },
    async ({ dir, entrypoint = "main.ts", timeout_ms = 10000 }) => {
      const { pid, output } = await spawnAndCapture(
        ["deno", "run", "--allow-all", "--tunnel", entrypoint],
        dir,
        timeout_ms,
        /https:\/\/\S+/,
      );

      const urlMatch = output.match(/https:\/\/\S+/);
      const tunnelUrl = urlMatch ? urlMatch[0].replace(/[.,;)]+$/, "") : null;

      return {
        content: [
          {
            type: "text",
            text:
              `Tunnel started (PID ${pid}).\n\n` +
              (tunnelUrl ? `Public URL: ${tunnelUrl}\n\n` : "") +
              (output || "(no initial output)") +
              "\n\nThe tunnel process is running in the background. " +
              "Stop it by terminating the process (PID above).",
          },
        ],
      };
    },
  );
}
