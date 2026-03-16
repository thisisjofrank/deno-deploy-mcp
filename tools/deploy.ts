import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  apiListDeployments,
  apiRedeploy,
  openBrowser,
  readDenoConfig,
  runCommand,
} from "../utils.ts";

export function registerDeployTools(server: McpServer) {
  // -------------------------------------------------------------------------
  // check_setup
  // -------------------------------------------------------------------------
  server.tool(
    "check_setup",
    "Verify Deno is installed and >= 2.4.2 (required for deno deploy)",
    {},
    async () => {
      const { output } = await runCommand(["deno", "--version"]);
      const m = output.match(/deno (\d+)\.(\d+)\.(\d+)/);
      if (!m) {
        return {
          content: [{ type: "text", text: "Deno not found — install from https://deno.com" }],
          isError: true,
        };
      }
      const [, maj, min, patch] = m.map(Number);
      const ok =
        maj > 2 ||
        (maj === 2 && min > 4) ||
        (maj === 2 && min === 4 && patch >= 2);
      return {
        content: [
          {
            type: "text",
            text:
              `${output}\n\n` +
              (ok
                ? "✓ Compatible with deno deploy"
                : "✗ Requires Deno >= 2.4.2 — run: deno upgrade"),
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // deploy_status
  // -------------------------------------------------------------------------
  server.tool(
    "deploy_status",
    "Check whether an app directory is ready to deploy: validates deno.json deploy config, Deno version, and entrypoint existence.",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const lines: string[] = [];
      let ready = true;

      // 1. Deno version
      const { output: verOut } = await runCommand(["deno", "--version"]);
      const vm = verOut.match(/deno (\d+)\.(\d+)\.(\d+)/);
      if (vm) {
        const [, maj, min, patch] = vm.map(Number);
        const ok =
          maj > 2 ||
          (maj === 2 && min > 4) ||
          (maj === 2 && min === 4 && patch >= 2);
        lines.push(ok ? `✓ ${verOut.split("\n")[0]}` : `✗ ${verOut.split("\n")[0]} (need >= 2.4.2 — run: deno upgrade)`);
        if (!ok) ready = false;
      } else {
        lines.push("✗ Deno not found");
        ready = false;
      }

      // 2. deno.json + deploy config
      const config = await readDenoConfig(dir);
      if (!config) {
        lines.push("✗ No deno.json found");
        ready = false;
      } else {
        lines.push("✓ deno.json found");
        const { org, app, entrypoint } = config.deploy ?? {};
        if (org && app) {
          lines.push(`✓ deploy.org = "${org}"`);
          lines.push(`✓ deploy.app = "${app}"`);
        } else {
          lines.push(
            "✗ deploy.org / deploy.app not set in deno.json " +
              '— run create_deploy_app or add them manually under "deploy": {}',
          );
          ready = false;
        }

        // 3. Entrypoint
        const entry = entrypoint ?? "main.ts";
        try {
          await Deno.stat(`${dir}/${entry}`);
          lines.push(`✓ entrypoint "${entry}" exists`);
        } catch {
          lines.push(`✗ entrypoint "${entry}" not found`);
          ready = false;
        }
      }

      lines.push("");
      lines.push(ready ? "✓ Ready to deploy — run deploy_app" : "✗ Fix the issues above before deploying");

      return { content: [{ type: "text", text: lines.join("\n") }] };
    },
  );

  // -------------------------------------------------------------------------
  // deploy_app
  // -------------------------------------------------------------------------
  server.tool(
    "deploy_app",
    "Deploy a Deno app to production (runs: deno deploy --prod). Requires deno.json with deploy.org and deploy.app set.",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const { success, output } = await runCommand(
        ["deno", "deploy", "--prod"],
        dir,
      );
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );

  // -------------------------------------------------------------------------
  // preview_deploy
  // -------------------------------------------------------------------------
  server.tool(
    "preview_deploy",
    "Create a preview deployment on Deno Deploy (runs: deno deploy). Returns a unique URL without affecting production.",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const { success, output } = await runCommand(["deno", "deploy"], dir);
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );

  // -------------------------------------------------------------------------
  // create_deploy_app
  // -------------------------------------------------------------------------
  server.tool(
    "create_deploy_app",
    "Register a new app on Deno Deploy (runs: deno deploy create --org). Opens a browser window to complete setup.",
    {
      org: z
        .string()
        .describe(
          "Deno Deploy org name — visible in the URL at console.deno.com/YOUR-ORG",
        ),
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ org, dir }) => {
      const { success, output } = await runCommand(
        ["deno", "deploy", "create", "--org", org],
        dir,
      );
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );

  // -------------------------------------------------------------------------
  // list_deployments  (requires DENO_DEPLOY_TOKEN)
  // -------------------------------------------------------------------------
  server.tool(
    "list_deployments",
    "List recent deployments for a Deno Deploy app. Reads deploy.org and deploy.app from deno.json. Requires DENO_DEPLOY_TOKEN env var.",
    {
      dir: z.string().describe("Path to the app directory"),
      limit: z
        .number()
        .optional()
        .describe("Maximum number of deployments to show (default 10)"),
    },
    async ({ dir, limit = 10 }) => {
      const config = await readDenoConfig(dir);
      const { org, app } = config?.deploy ?? {};
      if (!org || !app) {
        return {
          content: [
            {
              type: "text",
              text: "deploy.org and deploy.app must be set in deno.json",
            },
          ],
          isError: true,
        };
      }
      try {
        const deployments = await apiListDeployments(org, app);
        const rows = deployments.slice(0, limit).map((d) => {
          const date = new Date(d.createdAt).toLocaleString();
          const url = d.domains?.[0] ?? d.url ?? "—";
          return `${d.id}  ${date}  ${d.status ?? "—"}  ${url}`;
        });
        return {
          content: [
            {
              type: "text",
              text:
                `Deployments for ${org}/${app} (newest first):\n\n` +
                (rows.length ? rows.join("\n") : "(none found)"),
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
  // rollback_deployment  (requires DENO_DEPLOY_TOKEN)
  // -------------------------------------------------------------------------
  server.tool(
    "rollback_deployment",
    "Re-deploy a previous deployment ID, effectively rolling back to it. Requires DENO_DEPLOY_TOKEN env var. Use list_deployments to find the ID.",
    {
      deployment_id: z
        .string()
        .describe("Deployment ID to redeploy (from list_deployments)"),
    },
    async ({ deployment_id }) => {
      try {
        const result = await apiRedeploy(deployment_id);
        const url = result.domains?.[0] ?? result.url ?? "(unknown URL)";
        return {
          content: [
            {
              type: "text",
              text: `Redeployed ${deployment_id} → new deployment ${result.id}\nURL: ${url}`,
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
  // open_dashboard
  // -------------------------------------------------------------------------
  server.tool(
    "open_dashboard",
    "Open the Deno Deploy console for this app in the default browser. Reads org and app from deno.json.",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const config = await readDenoConfig(dir);
      const { org, app } = config?.deploy ?? {};
      if (!org || !app) {
        return {
          content: [
            {
              type: "text",
              text: "deploy.org and deploy.app must be set in deno.json",
            },
          ],
          isError: true,
        };
      }
      const url = `https://console.deno.com/${org}/${app}`;
      openBrowser(url);
      return { content: [{ type: "text", text: `Opened ${url}` }] };
    },
  );

  // -------------------------------------------------------------------------
  // view_logs
  // -------------------------------------------------------------------------
  server.tool(
    "view_logs",
    "View deployment logs (runs: deno deploy logs). Supply date filters to avoid indefinite streaming.",
    {
      dir: z.string().describe("Path to the app directory"),
      since: z
        .string()
        .optional()
        .describe("Start date YYYY-MM-DD"),
      until: z
        .string()
        .optional()
        .describe("End date YYYY-MM-DD"),
    },
    async ({ dir, since, until }) => {
      const args = ["deno", "deploy", "logs"];
      if (since) args.push("--start", since);
      if (until) args.push("--end", until);
      const { success, output } = await runCommand(args, dir);
      return {
        content: [{ type: "text", text: output || "(no output)" }],
        isError: !success,
      };
    },
  );
}
