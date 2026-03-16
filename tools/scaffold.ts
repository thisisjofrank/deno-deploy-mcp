import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { join } from "@std/path";
import { ensureDir } from "@std/fs";
import {
  getTemplateFiles,
  TEMPLATE_DESCRIPTIONS,
  type Template,
} from "../templates.ts";
import { detectFramework, readDenoConfig, runCommand } from "../utils.ts";

export function registerScaffoldTools(server: McpServer) {
  // -------------------------------------------------------------------------
  // list_templates
  // -------------------------------------------------------------------------
  server.tool(
    "list_templates",
    "List all available app templates usable with scaffold_app",
    {},
    async () => {
      const lines = (Object.entries(TEMPLATE_DESCRIPTIONS) as [Template, string][])
        .map(([key, desc]) => `• ${key} — ${desc}`);
      return { content: [{ type: "text", text: lines.join("\n") }] };
    },
  );

  // -------------------------------------------------------------------------
  // scaffold_app
  // -------------------------------------------------------------------------
  server.tool(
    "scaffold_app",
    "Scaffold a new Deno app from a template. Writes all files into the target directory.",
    {
      template: z
        .enum(["hono-api", "static-site", "bare", "websocket", "cron-job", "kv-crud"])
        .describe(
          "Template — hono-api, static-site, bare, websocket, cron-job, kv-crud",
        ),
      dir: z.string().describe("Directory to create the app in (created if missing)"),
      name: z
        .string()
        .optional()
        .describe("App name used in deno.json (defaults to directory basename)"),
    },
    async ({ template, dir, name }) => {
      const appName =
        name ??
        dir.replace(/\\/g, "/").split("/").filter(Boolean).pop() ??
        "my-app";
      const files = getTemplateFiles(template as Template, appName);

      try {
        await ensureDir(dir);
        for (const [rel, content] of Object.entries(files)) {
          const full = join(dir, rel);
          await ensureDir(full.replace(/[/\\][^/\\]+$/, ""));
          await Deno.writeTextFile(full, content);
        }
        const fileList = Object.keys(files).map((f) => `  ${f}`).join("\n");
        return {
          content: [
            {
              type: "text",
              text:
                `Created "${template}" app "${appName}" in ${dir}\n\n` +
                `Files:\n${fileList}\n\n` +
                `Next steps:\n  cd ${dir}\n  deno task dev`,
            },
          ],
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: `Error: ${err}` }],
          isError: true,
        };
      }
    },
  );

  // -------------------------------------------------------------------------
  // scaffold_fresh_app  (delegates to official Fresh init CLI)
  // -------------------------------------------------------------------------
  server.tool(
    "scaffold_fresh_app",
    "Scaffold a new Fresh 2.x web app using the official Fresh init CLI. The user may need to answer a few prompts in their terminal.",
    {
      dir: z.string().describe("Directory to create the Fresh app in"),
    },
    async ({ dir }) => {
      // Fresh init writes to a relative path, so we run from the parent dir
      const parts = dir.replace(/\\/g, "/").split("/").filter(Boolean);
      const appDir = parts.pop() ?? "my-fresh-app";
      const parentDir = parts.length ? parts.join("/") : ".";

      const { success, output } = await runCommand(
        ["deno", "run", "-A", "jsr:@fresh/init", appDir],
        parentDir,
      );
      return {
        content: [
          {
            type: "text",
            text:
              (output || "(no output)") +
              (success
                ? `\n\nNext steps:\n  cd ${dir}\n  deno task dev`
                : ""),
          },
        ],
        isError: !success,
      };
    },
  );

  // -------------------------------------------------------------------------
  // detect_framework
  // -------------------------------------------------------------------------
  server.tool(
    "detect_framework",
    "Detect which web framework (Hono, Fresh, Oak, etc.) an existing Deno project uses",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const config = await readDenoConfig(dir);
      if (!config) {
        return {
          content: [{ type: "text", text: "No deno.json found in that directory." }],
          isError: true,
        };
      }
      const framework = detectFramework(config);
      const imports = Object.entries(config.imports ?? {})
        .map(([k, v]) => `  ${k}: ${v}`)
        .join("\n");
      return {
        content: [
          {
            type: "text",
            text:
              `Framework: ${framework}\n\n` +
              (imports ? `Imports:\n${imports}` : "No imports defined."),
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // add_route  (Hono apps only)
  // -------------------------------------------------------------------------
  server.tool(
    "add_route",
    "Add a new route to an existing Hono app. Inserts the route handler before the Deno.serve() call.",
    {
      dir: z.string().describe("Path to the app directory"),
      method: z
        .enum(["get", "post", "put", "patch", "delete"])
        .describe("HTTP method"),
      path: z.string().describe('Route path, e.g. "/users/:id"'),
      handler: z
        .string()
        .optional()
        .describe(
          'Handler body as a string, e.g. "(c) => c.json({ ok: true })". ' +
            "Omit to generate a TODO placeholder.",
        ),
      file: z
        .string()
        .optional()
        .describe('File to edit (default: "main.ts")'),
    },
    async ({ dir, method, path: routePath, handler, file }) => {
      const target = join(dir, file ?? "main.ts");
      let src: string;
      try {
        src = await Deno.readTextFile(target);
      } catch {
        return {
          content: [{ type: "text", text: `Could not read ${target}` }],
          isError: true,
        };
      }

      const h = handler ?? `(c) => {\n  // TODO: implement ${method.toUpperCase()} ${routePath}\n  return c.json({ ok: true });\n}`;
      const routeLine = `app.${method}("${routePath}", ${h});\n`;

      // Insert just before the last Deno.serve( call
      const serveIdx = src.lastIndexOf("Deno.serve(");
      if (serveIdx === -1) {
        // No Deno.serve — append at end
        await Deno.writeTextFile(target, src + "\n" + routeLine);
      } else {
        const lineStart = src.lastIndexOf("\n", serveIdx) + 1;
        await Deno.writeTextFile(
          target,
          src.slice(0, lineStart) + routeLine + "\n" + src.slice(lineStart),
        );
      }

      return {
        content: [
          {
            type: "text",
            text: `Added ${method.toUpperCase()} ${routePath} to ${target}`,
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // add_dependency
  // -------------------------------------------------------------------------
  server.tool(
    "add_dependency",
    "Add a dependency to a Deno project (runs: deno add <package>). Use jsr: or npm: prefix.",
    {
      dir: z.string().describe("Path to the app directory"),
      package: z
        .string()
        .describe(
          'Package specifier with registry prefix, e.g. "jsr:@std/http" or "npm:zod"',
        ),
    },
    async ({ dir, package: pkg }) => {
      const { success, output } = await runCommand(["deno", "add", pkg], dir);
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );
}
