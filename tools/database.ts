import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { join } from "@std/path";
import { detectFramework, readDenoConfig, runCommand } from "../utils.ts";

export function registerDatabaseTools(server: McpServer) {
  // -------------------------------------------------------------------------
  // provision_database
  // -------------------------------------------------------------------------
  server.tool(
    "provision_database",
    "Provision a Deno Deploy database and assign it to the app (runs: deno deploy database provision then assign).",
    {
      dir: z.string().describe("Path to the app directory"),
      name: z.string().describe("A name for the database (e.g. my-app-db)"),
      kind: z
        .enum(["denokv", "postgres"])
        .describe("Database type — denokv (built-in KV) or postgres"),
      region: z
        .string()
        .optional()
        .describe('AWS region for Postgres, e.g. "us-east-1" (ignored for denokv)'),
    },
    async ({ dir, name, kind, region }) => {
      const config = await readDenoConfig(dir);
      const app = config?.deploy?.app;
      if (!app) {
        return {
          content: [{ type: "text", text: "deploy.app must be set in deno.json" }],
          isError: true,
        };
      }

      // Provision
      const provisionArgs = ["deno", "deploy", "database", "provision", name, "--kind", kind];
      if (kind === "postgres" && region) provisionArgs.push("--region", region);
      const provision = await runCommand(provisionArgs, dir);
      if (!provision.success) {
        return {
          content: [{ type: "text", text: `Provision failed:\n${provision.output}` }],
          isError: true,
        };
      }

      // Assign
      const assign = await runCommand(
        ["deno", "deploy", "database", "assign", name, "--app", app],
        dir,
      );

      return {
        content: [
          {
            type: "text",
            text:
              `Provision:\n${provision.output}\n\nAssign:\n${assign.output || "(no output)"}`,
          },
        ],
        isError: !assign.success,
      };
    },
  );

  // -------------------------------------------------------------------------
  // list_databases
  // -------------------------------------------------------------------------
  server.tool(
    "list_databases",
    "List provisioned databases on Deno Deploy (runs: deno deploy database list)",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const { success, output } = await runCommand(
        ["deno", "deploy", "database", "list"],
        dir,
      );
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );

  // -------------------------------------------------------------------------
  // scaffold_kv_crud
  // -------------------------------------------------------------------------
  server.tool(
    "scaffold_kv_crud",
    "Add Deno KV CRUD routes to an existing app. For Hono apps, inserts routes into main.ts. For other frameworks, creates a standalone kv-routes.ts file.",
    {
      dir: z.string().describe("Path to the app directory"),
      resource: z
        .string()
        .describe('Name of the resource to CRUD, e.g. "user" or "product"'),
      file: z
        .string()
        .optional()
        .describe("File to insert routes into (default: main.ts, Hono only)"),
    },
    async ({ dir, resource, file }) => {
      const config = await readDenoConfig(dir);
      const framework = config ? detectFramework(config) : "unknown";
      const plural = resource.endsWith("s") ? resource : `${resource}s`;
      const target = file ?? "main.ts";

      // Build the route block
      const kvBlock =
        `\n// --- Deno KV CRUD: ${plural} ---\n` +
        `const _kv_${plural} = await Deno.openKv();\n\n` +
        `app.get("/${plural}", async (c) => {\n` +
        `  const items: unknown[] = [];\n` +
        `  for await (const e of _kv_${plural}.list<unknown>({ prefix: ["${plural}"] })) items.push(e.value);\n` +
        `  return c.json(items);\n` +
        `});\n\n` +
        `app.get("/${plural}/:id", async (c) => {\n` +
        `  const r = await _kv_${plural}.get<unknown>(["${plural}", c.req.param("id")]);\n` +
        `  return r.value === null ? c.json({ error: "Not found" }, 404) : c.json(r.value);\n` +
        `});\n\n` +
        `app.post("/${plural}", async (c) => {\n` +
        `  const body = await c.req.json<Record<string, unknown>>();\n` +
        `  const id = crypto.randomUUID();\n` +
        `  const item = { id, ...body, createdAt: new Date().toISOString() };\n` +
        `  await _kv_${plural}.set(["${plural}", id], item);\n` +
        `  return c.json(item, 201);\n` +
        `});\n\n` +
        `app.put("/${plural}/:id", async (c) => {\n` +
        `  const id = c.req.param("id");\n` +
        `  const ex = await _kv_${plural}.get<Record<string, unknown>>(["${plural}", id]);\n` +
        `  if (ex.value === null) return c.json({ error: "Not found" }, 404);\n` +
        `  const body = await c.req.json<Record<string, unknown>>();\n` +
        `  const updated = { ...ex.value, ...body, id, updatedAt: new Date().toISOString() };\n` +
        `  await _kv_${plural}.set(["${plural}", id], updated);\n` +
        `  return c.json(updated);\n` +
        `});\n\n` +
        `app.delete("/${plural}/:id", async (c) => {\n` +
        `  await _kv_${plural}.delete(["${plural}", c.req.param("id")]);\n` +
        `  return c.json({ ok: true });\n` +
        `});\n`;

      if (framework === "hono") {
        const fullPath = join(dir, target);
        let src: string;
        try {
          src = await Deno.readTextFile(fullPath);
        } catch {
          return {
            content: [{ type: "text", text: `Cannot read ${fullPath}` }],
            isError: true,
          };
        }

        // Insert before Deno.serve
        const serveIdx = src.lastIndexOf("Deno.serve(");
        const lineStart = serveIdx !== -1 ? src.lastIndexOf("\n", serveIdx) + 1 : src.length;
        const updated = src.slice(0, lineStart) + kvBlock + "\n" + src.slice(lineStart);
        await Deno.writeTextFile(fullPath, updated);

        return {
          content: [
            {
              type: "text",
              text: `Added KV CRUD routes for "${plural}" to ${fullPath}`,
            },
          ],
        };
      }

      // Non-Hono: create a standalone file
      const standalone =
        `import { Hono } from "@hono/hono";\n\n` +
        `export const ${plural}Router = new Hono();\n` +
        `const _kv = await Deno.openKv();\n` +
        kvBlock.replace(/app\./g, `${plural}Router.`).replace(`const _kv_${plural} = await Deno.openKv();\n`, "");

      const outPath = join(dir, `${plural}-routes.ts`);
      await Deno.writeTextFile(outPath, standalone);

      return {
        content: [
          {
            type: "text",
            text:
              `Created ${outPath}\n\n` +
              `Import and mount in your app:\n` +
              `  import { ${plural}Router } from "./${plural}-routes.ts";\n` +
              `  app.route("/${plural}", ${plural}Router);`,
          },
        ],
      };
    },
  );
}
