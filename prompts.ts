import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export function registerPrompts(server: McpServer) {
  // -------------------------------------------------------------------------
  // build-and-deploy
  // -------------------------------------------------------------------------
  server.prompt(
    "build-and-deploy",
    "Step-by-step guide to scaffold a new Deno app and deploy it to Deno Deploy",
    {
      app_name: z.string().describe("Name of the app to create"),
      template: z
        .enum(["hono-api", "static-site", "bare", "websocket", "cron-job", "kv-crud"])
        .describe("Template to use"),
      org: z.string().describe("Deno Deploy organisation name"),
      dir: z.string().describe("Local directory to create the app in"),
    },
    ({ app_name, template, org, dir }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `I want to build and deploy a new Deno app called "${app_name}" using the "${template}" template.\n\n` +
              `Please help me:\n` +
              `1. Run check_setup to verify my Deno version\n` +
              `2. Run scaffold_app with template="${template}", dir="${dir}", name="${app_name}"\n` +
              `3. Run audit_project on "${dir}" to catch any issues\n` +
              `4. Run create_deploy_app with org="${org}" and dir="${dir}" to register on Deno Deploy\n` +
              `5. Run deploy_app on "${dir}" to push to production\n` +
              `6. Run open_dashboard to view the result\n\n` +
              `Walk me through each step and explain what's happening.`,
          },
        },
      ],
    }),
  );

  // -------------------------------------------------------------------------
  // build-rest-api
  // -------------------------------------------------------------------------
  server.prompt(
    "build-rest-api",
    "Design and scaffold a REST API with Hono on Deno Deploy",
    {
      name: z.string().describe("API name"),
      resources: z
        .string()
        .describe('Comma-separated list of resources, e.g. "users,posts,comments"'),
      dir: z.string().describe("Directory to create the project in"),
      use_kv: z
        .enum(["yes", "no"])
        .optional()
        .describe("Whether to use Deno KV for storage (default: yes)"),
    },
    ({ name, resources, dir, use_kv = "yes" }) => {
      const resourceList = resources.split(",").map((r) => r.trim());
      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text:
                `Help me build a REST API called "${name}" with these resources: ${resourceList.join(", ")}.\n\n` +
                `Steps to follow:\n` +
                `1. scaffold_app with template="${use_kv === "yes" ? "kv-crud" : "hono-api"}", dir="${dir}", name="${name}"\n` +
                (use_kv === "yes"
                  ? resourceList
                      .slice(1)
                      .map((r) => `2+. scaffold_kv_crud for resource="${r}" in dir="${dir}"`)
                      .join("\n") + "\n"
                  : "") +
                `3. Run detect_framework on "${dir}" to confirm the setup\n` +
                `4. Add any additional routes using add_route as needed\n` +
                `5. Run lint_and_fmt on "${dir}"\n` +
                `6. Run audit_project on "${dir}"\n\n` +
                `After scaffolding, show me the full file structure and explain each route.`,
            },
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // add-auth
  // -------------------------------------------------------------------------
  server.prompt(
    "add-auth",
    "Add JWT authentication middleware to an existing Hono app",
    {
      dir: z.string().describe("Path to the existing app directory"),
      protected_paths: z
        .string()
        .optional()
        .describe('Comma-separated route prefixes to protect, e.g. "/api,/admin"'),
    },
    ({ dir, protected_paths = "/api" }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `I have an existing Hono app in "${dir}". Please help me add JWT authentication.\n\n` +
              `Steps:\n` +
              `1. Run add_dependency with package="jsr:@hono/hono" (to ensure we have Hono middleware)\n` +
              `2. Add a JWT_SECRET env var reminder (we'll set it with add_env_var later)\n` +
              `3. Add these routes to the app using add_route:\n` +
              `   - POST /auth/login — accepts { username, password }, returns a signed JWT\n` +
              `   - GET /auth/me — protected, returns the decoded JWT payload\n` +
              `4. Add auth middleware that verifies the Bearer token for paths: ${protected_paths}\n` +
              `5. Run lint_and_fmt on "${dir}"\n\n` +
              `Use Web Crypto API (crypto.subtle) for signing — no external JWT library needed in Deno.\n` +
              `Show me the code for each change before applying it.`,
          },
        },
      ],
    }),
  );

  // -------------------------------------------------------------------------
  // troubleshoot-deploy
  // -------------------------------------------------------------------------
  server.prompt(
    "troubleshoot-deploy",
    "Diagnose and fix common Deno Deploy deployment problems",
    {
      dir: z.string().describe("Path to the app directory"),
      error: z
        .string()
        .optional()
        .describe("Error message you received (if any)"),
    },
    ({ dir, error }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `I'm having trouble deploying my Deno app in "${dir}".\n` +
              (error ? `\nError I received:\n${error}\n` : "") +
              `\nPlease diagnose the problem step by step:\n` +
              `1. Run check_setup to verify my Deno version\n` +
              `2. Run deploy_status on "${dir}" to check config\n` +
              `3. Run audit_project on "${dir}" for a full health check\n` +
              (error ? `4. Run explain_error with the error message above\n` : "") +
              `5. Summarise what needs to be fixed and the exact commands to fix each issue`,
          },
        },
      ],
    }),
  );

  // -------------------------------------------------------------------------
  // setup-database
  // -------------------------------------------------------------------------
  server.prompt(
    "setup-database",
    "Provision a database and wire it into an existing Deno Deploy app",
    {
      dir: z.string().describe("Path to the app directory"),
      db_name: z.string().describe("Name for the database"),
      kind: z.enum(["denokv", "postgres"]).describe("Database type"),
    },
    ({ dir, db_name, kind }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text:
              `I want to add a ${kind === "denokv" ? "Deno KV" : "Postgres"} database to my app in "${dir}".\n\n` +
              `Steps to follow:\n` +
              `1. Run provision_database with dir="${dir}", name="${db_name}", kind="${kind}"\n` +
              `2. Run detect_framework on "${dir}" to know how to wire it in\n` +
              (kind === "denokv"
                ? `3. If the app uses Hono, run scaffold_kv_crud to add CRUD routes for the main resource\n` +
                  `4. Explain how to use Deno.openKv() in the app code\n`
                : `3. Run add_env_var to set DATABASE_URL if needed\n` +
                  `4. Show me how to connect to Postgres using npm:postgres\n`) +
              `5. Run audit_project on "${dir}" to verify everything is set up`,
          },
        },
      ],
    }),
  );
}
