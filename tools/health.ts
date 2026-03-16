import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { detectFramework, readDenoConfig, runCommand, writeDenoConfig } from "../utils.ts";

export function registerHealthTools(server: McpServer) {
  // -------------------------------------------------------------------------
  // audit_project
  // -------------------------------------------------------------------------
  server.tool(
    "audit_project",
    "Run a full health audit on a Deno project: checks deploy config, Deno version, entrypoint, tasks, .gitignore, TypeScript errors, and broad permissions.",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const checks: string[] = [];

      // 1. deno.json
      const config = await readDenoConfig(dir);
      if (!config) {
        checks.push("✗ No deno.json found — run: deno init");
      } else {
        checks.push("✓ deno.json found");

        // 2. Deploy config
        const { org, app, entrypoint } = config.deploy ?? {};
        if (org && app) {
          checks.push(`✓ deploy config: org="${org}", app="${app}"`);
        } else {
          checks.push(
            "⚠ deploy.org / deploy.app not set — run create_deploy_app when ready to deploy",
          );
        }

        // 3. Entrypoint exists
        const entry = entrypoint ?? "main.ts";
        try {
          await Deno.stat(`${dir}/${entry}`);
          checks.push(`✓ entrypoint "${entry}" exists`);
        } catch {
          checks.push(`✗ entrypoint "${entry}" not found`);
        }

        // 4. Tasks
        const tasks = Object.keys(config.tasks ?? {});
        if (tasks.includes("dev") && tasks.includes("start")) {
          checks.push("✓ tasks: dev, start defined");
        } else {
          const missing = ["dev", "start"].filter((t) => !tasks.includes(t));
          checks.push(`⚠ missing tasks: ${missing.join(", ")}`);
        }

        // 5. Broad permissions
        const broadTasks: string[] = [];
        for (const [name, cmd] of Object.entries(config.tasks ?? {})) {
          if (/--allow-all|-A\b/.test(cmd)) broadTasks.push(name);
        }
        if (broadTasks.length) {
          checks.push(
            `⚠ broad permissions (--allow-all / -A) in tasks: ${broadTasks.join(", ")} — use specific flags instead`,
          );
        } else {
          checks.push("✓ no overly broad permissions in tasks");
        }
      }

      // 6. .gitignore
      try {
        await Deno.stat(`${dir}/.gitignore`);
        checks.push("✓ .gitignore exists");
      } catch {
        checks.push("⚠ no .gitignore — consider adding one");
      }

      // 7. Deno version
      const { output: verOut } = await runCommand(["deno", "--version"]);
      const vm = verOut.match(/deno (\d+)\.(\d+)\.(\d+)/);
      if (vm) {
        const [, maj, min, patch] = vm.map(Number);
        const ok =
          maj > 2 ||
          (maj === 2 && min > 4) ||
          (maj === 2 && min === 4 && patch >= 2);
        checks.push(
          ok
            ? `✓ ${verOut.split("\n")[0]}`
            : `✗ ${verOut.split("\n")[0]} — need >= 2.4.2, run: deno upgrade`,
        );
      }

      // 8. TypeScript check
      const entryFile = config?.deploy?.entrypoint ?? "main.ts";
      const tsCheck = await runCommand(["deno", "check", entryFile], dir);
      if (tsCheck.success) {
        checks.push("✓ TypeScript: no errors");
      } else {
        checks.push(`✗ TypeScript errors:\n${tsCheck.output}`);
      }

      // 9. Outdated deps
      const outdated = await runCommand(["deno", "outdated"], dir);
      if (outdated.success && outdated.output.trim()) {
        checks.push(`⚠ Outdated dependencies:\n${outdated.output}`);
      } else {
        checks.push("✓ Dependencies are up to date");
      }

      return { content: [{ type: "text", text: checks.join("\n") }] };
    },
  );

  // -------------------------------------------------------------------------
  // check_permissions
  // -------------------------------------------------------------------------
  server.tool(
    "check_permissions",
    "Inspect deno.json tasks and flag any that use broad permissions (--allow-all / -A). Suggests specific replacements.",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const config = await readDenoConfig(dir);
      if (!config?.tasks) {
        return {
          content: [{ type: "text", text: "No tasks found in deno.json" }],
        };
      }

      const SPECIFIC_FLAGS: Record<string, string> = {
        "--allow-net": "network access",
        "--allow-read": "filesystem reads",
        "--allow-write": "filesystem writes",
        "--allow-env": "environment variables",
        "--allow-run": "subprocess execution",
        "--allow-sys": "system info",
        "--allow-ffi": "FFI / native plugins",
        "--allow-hrtime": "high-resolution time",
      };

      const lines: string[] = [];

      for (const [name, cmd] of Object.entries(config.tasks)) {
        const broad = /--allow-all|-A\b/.test(cmd);
        lines.push(`Task: ${name}`);
        lines.push(`  Command: ${cmd}`);
        if (broad) {
          lines.push("  ⚠ Uses --allow-all / -A (grants every permission)");
          lines.push("  Suggested specific flags:");
          for (const [flag, desc] of Object.entries(SPECIFIC_FLAGS)) {
            lines.push(`    ${flag}  — ${desc}`);
          }
          lines.push("  Replace -A with only the flags your code actually needs.");
        } else {
          const usedFlags = Object.keys(SPECIFIC_FLAGS).filter((f) =>
            cmd.includes(f)
          );
          lines.push(
            `  ✓ Specific permissions: ${usedFlags.length ? usedFlags.join(" ") : "(none — sandboxed)"}`,
          );
        }
        lines.push("");
      }

      return { content: [{ type: "text", text: lines.join("\n").trimEnd() }] };
    },
  );

  // -------------------------------------------------------------------------
  // explain_error
  // -------------------------------------------------------------------------
  server.tool(
    "explain_error",
    "Explain a Deno runtime or deploy error. Returns a structured explanation with likely cause and fix.",
    {
      error: z.string().describe("The error message or stack trace to explain"),
    },
    async ({ error }) => {
      interface ErrorPattern {
        pattern: RegExp;
        title: string;
        cause: string;
        fix: string;
        docs?: string;
      }

      const PATTERNS: ErrorPattern[] = [
        {
          pattern: /PermissionDenied.*net|Requires net access/i,
          title: "Network permission denied",
          cause: "Your code tried to make a network request but --allow-net was not granted.",
          fix: 'Add --allow-net to your run command, or --allow-net=hostname to restrict to specific hosts.\nIn deno.json tasks: "deno run --allow-net main.ts"',
          docs: "https://docs.deno.com/runtime/fundamentals/security/",
        },
        {
          pattern: /PermissionDenied.*read|Requires read access/i,
          title: "Filesystem read permission denied",
          cause: "Your code tried to read a file but --allow-read was not granted.",
          fix: "Add --allow-read (all files) or --allow-read=./path (specific path) to your run command.",
          docs: "https://docs.deno.com/runtime/fundamentals/security/",
        },
        {
          pattern: /PermissionDenied.*write|Requires write access/i,
          title: "Filesystem write permission denied",
          cause: "Your code tried to write a file but --allow-write was not granted.",
          fix: "Add --allow-write or --allow-write=./path to your run command.",
          docs: "https://docs.deno.com/runtime/fundamentals/security/",
        },
        {
          pattern: /PermissionDenied.*env|Requires env access/i,
          title: "Environment variable permission denied",
          cause: "Your code called Deno.env.get() but --allow-env was not granted.",
          fix: "Add --allow-env or --allow-env=VAR_NAME to your run command.",
          docs: "https://docs.deno.com/runtime/fundamentals/security/",
        },
        {
          pattern: /PermissionDenied.*run|Requires run access/i,
          title: "Subprocess permission denied",
          cause: "Your code tried to spawn a subprocess (Deno.Command) but --allow-run was not granted.",
          fix: "Add --allow-run or --allow-run=program-name to your run command.",
          docs: "https://docs.deno.com/runtime/fundamentals/security/",
        },
        {
          pattern: /Module not found|Cannot resolve module|error: Failed to resolve/i,
          title: "Module not found",
          cause:
            "Deno cannot locate the imported module. This usually means a typo in the import path, " +
            "a missing entry in deno.json imports, or a package that hasn't been added.",
          fix:
            "1. Check for typos in the import specifier.\n" +
            "2. Run: deno add jsr:<package> (or npm:<package>) to add the dependency.\n" +
            "3. If using a bare specifier, ensure it's mapped in deno.json imports.",
          docs: "https://docs.deno.com/runtime/fundamentals/modules/",
        },
        {
          pattern: /error TS\d+/i,
          title: "TypeScript compile error",
          cause:
            "Deno found a TypeScript type error. Deno runs tsc under the hood and will refuse " +
            "to execute code with type errors by default.",
          fix:
            "Read the TS error code (e.g. TS2345) and fix the type mismatch.\n" +
            "Run: deno check main.ts  to see all errors without running the code.",
          docs: "https://www.typescriptlang.org/tsconfig#strict",
        },
        {
          pattern: /SyntaxError/i,
          title: "Syntax error",
          cause: "JavaScript/TypeScript syntax is invalid.",
          fix: "Check for missing brackets, commas, or invalid syntax near the line indicated.",
        },
        {
          pattern: /Cannot read propert|TypeError.*undefined|TypeError.*null/i,
          title: "Null / undefined access",
          cause: "You're accessing a property or calling a method on a null or undefined value.",
          fix:
            "Add a null check before accessing the value:\n" +
            "  if (value !== null && value !== undefined) { ... }\n" +
            "Or use optional chaining: value?.property",
        },
        {
          pattern: /deno deploy.*requires deno.*2\.\d|deno deploy.*not found/i,
          title: "deno deploy command not found",
          cause: "The deno deploy subcommand requires Deno >= 2.4.2.",
          fix: "Run: deno upgrade",
          docs: "https://docs.deno.com/runtime/reference/cli/deploy/",
        },
        {
          pattern: /DENO_DEPLOY_TOKEN/i,
          title: "Missing DENO_DEPLOY_TOKEN",
          cause: "The Deno Deploy API requires an access token.",
          fix:
            "1. Go to https://dash.deno.com/account#access-tokens\n" +
            "2. Create a new token\n" +
            "3. Set it as: export DENO_DEPLOY_TOKEN=<token>",
        },
        {
          pattern: /deploy\.org.*deploy\.app|deploy config/i,
          title: "Missing deploy configuration",
          cause: "deno.json is missing deploy.org and/or deploy.app.",
          fix:
            'Add to deno.json:\n  "deploy": { "org": "your-org", "app": "your-app" }\n' +
            "Or run: create_deploy_app to register the app on Deno Deploy.",
        },
      ];

      for (const p of PATTERNS) {
        if (p.pattern.test(error)) {
          const parts = [
            `**${p.title}**`,
            "",
            `Cause: ${p.cause}`,
            "",
            `Fix:\n${p.fix}`,
          ];
          if (p.docs) parts.push("", `Docs: ${p.docs}`);
          return { content: [{ type: "text", text: parts.join("\n") }] };
        }
      }

      // No pattern matched — return a generic framing
      return {
        content: [
          {
            type: "text",
            text:
              "No specific pattern recognised for this error. Here is the error for context:\n\n" +
              error +
              "\n\nTips:\n" +
              "• Run: deno check main.ts  for TypeScript errors\n" +
              "• Run: deno lint  for code issues\n" +
              "• Check https://docs.deno.com for API reference",
          },
        ],
      };
    },
  );

  // -------------------------------------------------------------------------
  // generate_gitignore
  // -------------------------------------------------------------------------
  server.tool(
    "generate_gitignore",
    "Generate a .gitignore file suitable for a Deno project in the given directory.",
    {
      dir: z.string().describe("Path to the app directory"),
    },
    async ({ dir }) => {
      const content =
        "# Deno\n" +
        ".deno/\n" +
        "deno.lock\n\n" +
        "# Build output\n" +
        "_fresh/\n" +
        "dist/\n" +
        "build/\n\n" +
        "# Environment\n" +
        ".env\n" +
        ".env.local\n" +
        ".env.*.local\n\n" +
        "# Editor\n" +
        ".vscode/\n" +
        ".idea/\n" +
        "*.swp\n\n" +
        "# OS\n" +
        ".DS_Store\n" +
        "Thumbs.db\n";

      const path = `${dir}/.gitignore`;
      await Deno.writeTextFile(path, content);
      return { content: [{ type: "text", text: `Created ${path}` }] };
    },
  );
}
