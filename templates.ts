// ---------------------------------------------------------------------------
// App templates
// ---------------------------------------------------------------------------

export type Template =
  | "hono-api"
  | "static-site"
  | "bare"
  | "websocket"
  | "cron-job"
  | "kv-crud";

export const TEMPLATE_DESCRIPTIONS: Record<Template, string> = {
  "hono-api": "REST API using the Hono framework",
  "static-site": "Static file server with a starter HTML page",
  "bare": "Minimal HTTP server with no dependencies",
  "websocket": "WebSocket echo server",
  "cron-job": "Scheduled cron job with a health-check HTTP endpoint",
  "kv-crud": "Full REST CRUD API backed by Deno KV",
};

export function getTemplateFiles(
  template: Template,
  name: string,
): Record<string, string> {
  switch (template) {
    case "hono-api": return honoApi(name);
    case "static-site": return staticSite(name);
    case "bare": return bare(name);
    case "websocket": return websocket(name);
    case "cron-job": return cronJob(name);
    case "kv-crud": return kvCrud(name);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function denoJson(
  name: string,
  imports: Record<string, string>,
  tasks: Record<string, string>,
): string {
  return JSON.stringify({ name, version: "0.1.0", imports, tasks, deploy: {} }, null, 2) + "\n";
}

// ---------------------------------------------------------------------------
// Template definitions
// ---------------------------------------------------------------------------

function honoApi(name: string): Record<string, string> {
  return {
    "deno.json": denoJson(
      name,
      { "@hono/hono": "jsr:@hono/hono@^4" },
      {
        dev: "deno run --allow-net main.ts",
        start: "deno run --allow-net main.ts",
      },
    ),
    "main.ts":
      `import { Hono } from "@hono/hono";\n` +
      `\n` +
      `const app = new Hono();\n` +
      `\n` +
      `app.get("/", (c) => c.json({ message: "Hello from ${name}!" }));\n` +
      `\n` +
      `app.get("/health", (c) => c.json({ status: "ok" }));\n` +
      `\n` +
      `Deno.serve(app.fetch);\n`,
  };
}

function staticSite(name: string): Record<string, string> {
  return {
    "deno.json": denoJson(
      name,
      {},
      {
        dev: "deno run --allow-net --allow-read main.ts",
        start: "deno run --allow-net --allow-read main.ts",
      },
    ),
    "main.ts":
      `Deno.serve(async (req) => {\n` +
      `  const url = new URL(req.url);\n` +
      `  let path = "./public" + url.pathname;\n` +
      `  if (path.endsWith("/")) path += "index.html";\n` +
      `\n` +
      `  try {\n` +
      `    const file = await Deno.open(path);\n` +
      `    return new Response(file.readable);\n` +
      `  } catch {\n` +
      `    return new Response("Not found", { status: 404 });\n` +
      `  }\n` +
      `});\n`,
    "public/index.html":
      `<!DOCTYPE html>\n` +
      `<html lang="en">\n` +
      `<head>\n` +
      `  <meta charset="UTF-8" />\n` +
      `  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n` +
      `  <title>${name}</title>\n` +
      `</head>\n` +
      `<body>\n` +
      `  <h1>Welcome to ${name}</h1>\n` +
      `  <p>Edit <code>public/index.html</code> to get started.</p>\n` +
      `</body>\n` +
      `</html>\n`,
  };
}

function bare(name: string): Record<string, string> {
  return {
    "deno.json": denoJson(
      name,
      {},
      {
        dev: "deno run --allow-net main.ts",
        start: "deno run --allow-net main.ts",
      },
    ),
    "main.ts":
      `Deno.serve((req) => {\n` +
      `  const url = new URL(req.url);\n` +
      `\n` +
      `  if (url.pathname === "/") {\n` +
      `    return new Response("Hello from ${name}!", {\n` +
      `      headers: { "content-type": "text/plain" },\n` +
      `    });\n` +
      `  }\n` +
      `\n` +
      `  return new Response("Not found", { status: 404 });\n` +
      `});\n`,
  };
}

function websocket(name: string): Record<string, string> {
  return {
    "deno.json": denoJson(
      name,
      {},
      {
        dev: "deno run --allow-net main.ts",
        start: "deno run --allow-net main.ts",
      },
    ),
    "main.ts":
      `Deno.serve((req) => {\n` +
      `  // Serve a simple HTML client for non-WebSocket requests\n` +
      `  if (req.headers.get("upgrade") !== "websocket") {\n` +
      `    return new Response(\n` +
      `      \`<!DOCTYPE html><html><body>\n` +
      `<script>\n` +
      `  const ws = new WebSocket(\\\`ws://\\\${location.host}\\\`);\n` +
      `  ws.onmessage = (e) => console.log("received:", e.data);\n` +
      `  ws.onopen = () => ws.send("hello from browser");\n` +
      `</script>\n` +
      `<p>Open DevTools console to see WebSocket messages.</p>\n` +
      `</body></html>\`,\n` +
      `      { headers: { "content-type": "text/html" } },\n` +
      `    );\n` +
      `  }\n` +
      `\n` +
      `  const { socket, response } = Deno.upgradeWebSocket(req);\n` +
      `\n` +
      `  socket.onopen = () => {\n` +
      `    console.log("client connected");\n` +
      `    socket.send(JSON.stringify({ type: "welcome", service: "${name}" }));\n` +
      `  };\n` +
      `\n` +
      `  socket.onmessage = (e) => {\n` +
      `    console.log("received:", e.data);\n` +
      `    socket.send(e.data); // echo\n` +
      `  };\n` +
      `\n` +
      `  socket.onclose = () => console.log("client disconnected");\n` +
      `  socket.onerror = (err) => console.error("ws error:", err);\n` +
      `\n` +
      `  return response;\n` +
      `});\n`,
  };
}

function cronJob(name: string): Record<string, string> {
  return {
    "deno.json": denoJson(
      name,
      {},
      {
        dev: "deno run --allow-net --allow-env main.ts",
        start: "deno run --allow-net --allow-env main.ts",
      },
    ),
    "main.ts":
      `// Runs every hour. Edit the cron expression to change the schedule.\n` +
      `// Cron docs: https://docs.deno.com/deploy/api/runtime-cron\n` +
      `Deno.cron("${name}-job", "0 * * * *", async () => {\n` +
      `  const now = new Date().toISOString();\n` +
      `  console.log(\`[cron] ${name} running at \${now}\`);\n` +
      `\n` +
      `  // TODO: add your job logic here\n` +
      `\n` +
      `  console.log("[cron] done");\n` +
      `});\n` +
      `\n` +
      `// Health-check endpoint — required to keep the deployment alive\n` +
      `Deno.serve((req) => {\n` +
      `  if (new URL(req.url).pathname === "/health") {\n` +
      `    return Response.json({ status: "ok", service: "${name}" });\n` +
      `  }\n` +
      `  return new Response("Not found", { status: 404 });\n` +
      `});\n`,
  };
}

function kvCrud(name: string): Record<string, string> {
  return {
    "deno.json": denoJson(
      name,
      { "@hono/hono": "jsr:@hono/hono@^4" },
      {
        dev: "deno run --allow-net --allow-env main.ts",
        start: "deno run --allow-net --allow-env main.ts",
      },
    ),
    "main.ts":
      `import { Hono } from "@hono/hono";\n` +
      `\n` +
      `const app = new Hono();\n` +
      `const kv = await Deno.openKv();\n` +
      `\n` +
      `// List all items\n` +
      `app.get("/items", async (c) => {\n` +
      `  const items: unknown[] = [];\n` +
      `  for await (const entry of kv.list<unknown>({ prefix: ["items"] })) {\n` +
      `    items.push(entry.value);\n` +
      `  }\n` +
      `  return c.json(items);\n` +
      `});\n` +
      `\n` +
      `// Get one item\n` +
      `app.get("/items/:id", async (c) => {\n` +
      `  const result = await kv.get<unknown>(["items", c.req.param("id")]);\n` +
      `  if (result.value === null) return c.json({ error: "Not found" }, 404);\n` +
      `  return c.json(result.value);\n` +
      `});\n` +
      `\n` +
      `// Create item\n` +
      `app.post("/items", async (c) => {\n` +
      `  const body = await c.req.json<Record<string, unknown>>();\n` +
      `  const id = crypto.randomUUID();\n` +
      `  const item = { id, ...body, createdAt: new Date().toISOString() };\n` +
      `  await kv.set(["items", id], item);\n` +
      `  return c.json(item, 201);\n` +
      `});\n` +
      `\n` +
      `// Update item\n` +
      `app.put("/items/:id", async (c) => {\n` +
      `  const id = c.req.param("id");\n` +
      `  const existing = await kv.get<Record<string, unknown>>(["items", id]);\n` +
      `  if (existing.value === null) return c.json({ error: "Not found" }, 404);\n` +
      `  const body = await c.req.json<Record<string, unknown>>();\n` +
      `  const updated = { ...existing.value, ...body, id, updatedAt: new Date().toISOString() };\n` +
      `  await kv.set(["items", id], updated);\n` +
      `  return c.json(updated);\n` +
      `});\n` +
      `\n` +
      `// Delete item\n` +
      `app.delete("/items/:id", async (c) => {\n` +
      `  await kv.delete(["items", c.req.param("id")]);\n` +
      `  return c.json({ ok: true });\n` +
      `});\n` +
      `\n` +
      `Deno.serve(app.fetch);\n`,
  };
}
