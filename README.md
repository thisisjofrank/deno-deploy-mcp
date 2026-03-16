# deno-deploy-mcp

An MCP server that helps you build and deploy Deno apps. Give it to an AI assistant and it can scaffold projects, manage deployments, provision databases, audit your code, and more — all through natural conversation.

## Requirements

- [Deno](https://deno.com) **>= 2.4.2** (the `deno deploy` subcommand was added in 2.4.2)
- An MCP-compatible client: [Claude Desktop](https://claude.ai/download), [Claude Code](https://github.com/anthropics/claude-code), or any client that supports MCP

## Installation

### 1. Clone or download this repo

```bash
git clone <repo-url>
cd deno-deploy-mcp
```

Or just download the files to a local directory like `~/deno-deploy-mcp`.

### 2. Install dependencies

```bash
deno install
```

### 3. Connect to your MCP client

#### Claude Desktop

Add this to your `claude_desktop_config.json`
(on macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`,
on Windows: `%APPDATA%\Claude\claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "deno-deploy": {
      "command": "deno",
      "args": [
        "run",
        "--allow-net",
        "--allow-read",
        "--allow-write",
        "--allow-run",
        "--allow-env",
        "--allow-sys",
        "/absolute/path/to/deno-deploy-mcp/main.ts"
      ]
    }
  }
}
```

Restart Claude Desktop after saving.

#### Claude Code

```bash
claude mcp add deno-deploy -- deno run \
  --allow-net --allow-read --allow-write \
  --allow-run --allow-env --allow-sys \
  /absolute/path/to/deno-deploy-mcp/main.ts
```

#### Any other MCP client

Run the server over stdio:

```bash
deno task start
```

---

## Optional: Deno Deploy API token

Some tools (`list_deployments`, `rollback_deployment`) use the Deno Deploy REST API and need a personal access token.

1. Go to <https://dash.deno.com/account#access-tokens>
2. Create a token
3. Set it as an environment variable before starting the MCP server:

```bash
export DENO_DEPLOY_TOKEN=your_token_here
```

Or add it to the MCP server config:

```json
{
  "mcpServers": {
    "deno-deploy": {
      "command": "deno",
      "args": ["run", "--allow-net", "--allow-read", "--allow-write", "--allow-run", "--allow-env", "--allow-sys", "/path/to/main.ts"],
      "env": {
        "DENO_DEPLOY_TOKEN": "your_token_here"
      }
    }
  }
}
```

---

## What you can do

Just talk to your AI assistant naturally. Examples:

> *"Scaffold a new Hono REST API in ~/projects/my-api"*
> *"Check if my project is ready to deploy"*
> *"Deploy my app to production"*
> *"Add a POST /users route to my app"*
> *"What does this error mean: Requires net access to..."*
> *"Add a Deno KV database to my app"*

---

## Tools reference

### Scaffolding

| Tool | What it does |
|---|---|
| `list_templates` | List all available templates |
| `scaffold_app` | Create a new app from a template |
| `scaffold_fresh_app` | Create a Fresh 2.x web app using the official init CLI |
| `detect_framework` | Identify which framework a project uses |
| `add_route` | Add a new route to an existing Hono app |
| `add_dependency` | Run `deno add jsr:...` or `npm:...` |

**Available templates:**

| Template | Description |
|---|---|
| `hono-api` | REST API using the Hono framework |
| `static-site` | Static file server + starter HTML page |
| `bare` | Minimal `Deno.serve` handler, no dependencies |
| `websocket` | WebSocket echo server with a browser test page |
| `cron-job` | Scheduled cron job + health-check endpoint |
| `kv-crud` | Full CRUD REST API backed by Deno KV |

### Deployment

| Tool | What it does |
|---|---|
| `check_setup` | Verify Deno version is >= 2.4.2 |
| `deploy_status` | Pre-flight check before deploying |
| `deploy_app` | Deploy to production (`deno deploy --prod`) |
| `preview_deploy` | Create a preview deployment |
| `create_deploy_app` | Register a new app on Deno Deploy |
| `list_deployments` | List recent deployments *(requires token)* |
| `rollback_deployment` | Re-deploy a previous version *(requires token)* |
| `open_dashboard` | Open the Deno Deploy console in your browser |
| `view_logs` | Fetch deployment logs |

### Environment variables

| Tool | What it does |
|---|---|
| `add_env_var` | Set an env var on a Deno Deploy app |
| `list_env_vars` | List all env vars |
| `delete_env_var` | Remove an env var |

### Databases

| Tool | What it does |
|---|---|
| `provision_database` | Provision a Deno KV or Postgres database and assign it to the app |
| `list_databases` | List provisioned databases |
| `scaffold_kv_crud` | Add KV CRUD routes for a resource to an existing app |

### Local development

| Tool | What it does |
|---|---|
| `run_dev` | Start `deno task dev` and return initial output |
| `start_tunnel` | Expose your local server publicly via Deno Deploy tunnel |
| `lint_and_fmt` | Run `deno fmt` and `deno lint` |

### Project health

| Tool | What it does |
|---|---|
| `audit_project` | Full health check: config, TypeScript, permissions, deps |
| `check_permissions` | Flag overly broad permissions in tasks |
| `explain_error` | Explain a Deno or deploy error with fix instructions |
| `generate_gitignore` | Write a `.gitignore` for Deno projects |

---

## Prompts

Prompts are pre-built workflows. In Claude Desktop, open the prompt picker and search for these by name. In Claude Code, use `/mcp`.

| Prompt | What it does |
|---|---|
| `build-and-deploy` | Scaffold an app and deploy it end-to-end |
| `build-rest-api` | Design and scaffold a full CRUD REST API |
| `add-auth` | Add JWT authentication to a Hono app |
| `troubleshoot-deploy` | Diagnose and fix deployment failures |
| `setup-database` | Provision a database and wire it into an app |

---

## Walkthrough: from zero to deployed

Here is a full example conversation:

**You:** Check my Deno setup

*→ runs `check_setup`*

**You:** Scaffold a Hono API called "todo-api" in ~/projects/todo-api

*→ runs `scaffold_app` with `hono-api` template*

**You:** Add a POST /todos route that stores a new todo

*→ runs `add_route`*

**You:** Audit the project

*→ runs `audit_project` — catches any issues before deploying*

**You:** Register it on Deno Deploy under my org "acme"

*→ runs `create_deploy_app` — opens browser to complete setup*

**You:** Deploy it

*→ runs `deploy_app --prod`*

**You:** Set a SECRET_KEY environment variable

*→ runs `add_env_var`*

**You:** Show me the dashboard

*→ runs `open_dashboard` — opens browser*

---

## Deploying to Deno Deploy itself

You can deploy this MCP server to Deno Deploy so it runs remotely, though most users prefer to run it locally since it needs filesystem and subprocess access to build and deploy your apps.

---

## Project structure

```
deno-deploy-mcp/
├── main.ts          # Entry point — wires everything together
├── utils.ts         # Shared: runCommand, readDenoConfig, Deno Deploy API helpers
├── templates.ts     # App template definitions
├── resources.ts     # MCP resources (template file contents, docs)
├── prompts.ts       # MCP prompt templates
├── deno.json        # Project config and tasks
└── tools/
    ├── scaffold.ts  # Scaffolding tools
    ├── deploy.ts    # Deployment tools
    ├── env.ts       # Environment variable tools
    ├── database.ts  # Database tools
    ├── dev.ts       # Local dev tools
    └── health.ts    # Audit and diagnostics tools
```

---

## License

MIT
