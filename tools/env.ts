import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { runCommand } from "../utils.ts";

export function registerEnvTools(server: McpServer) {
  server.tool(
    "add_env_var",
    "Add or update an environment variable on a Deno Deploy app (runs: deno deploy env add)",
    {
      dir: z.string().describe("Path to the app directory"),
      key: z.string().describe("Variable name"),
      value: z.string().describe("Variable value"),
    },
    async ({ dir, key, value }) => {
      const { success, output } = await runCommand(
        ["deno", "deploy", "env", "add", key, value],
        dir,
      );
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );

  server.tool(
    "list_env_vars",
    "List environment variables set on a Deno Deploy app (runs: deno deploy env list)",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const { success, output } = await runCommand(
        ["deno", "deploy", "env", "list"],
        dir,
      );
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );

  server.tool(
    "delete_env_var",
    "Delete an environment variable from a Deno Deploy app (runs: deno deploy env delete)",
    {
      dir: z.string().describe("Path to the app directory"),
      key: z.string().describe("Variable name to delete"),
    },
    async ({ dir, key }) => {
      const { success, output } = await runCommand(
        ["deno", "deploy", "env", "delete", key],
        dir,
      );
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );
}
