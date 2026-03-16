import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { registerScaffoldTools } from "./tools/scaffold.ts";
import { registerDeployTools } from "./tools/deploy.ts";
import { registerEnvTools } from "./tools/env.ts";
import { registerDatabaseTools } from "./tools/database.ts";
import { registerDevTools } from "./tools/dev.ts";
import { registerHealthTools } from "./tools/health.ts";
import { registerResources } from "./resources.ts";
import { registerPrompts } from "./prompts.ts";

const server = new McpServer({
  name: "deno-deploy-mcp",
  version: "2.0.0",
});

registerScaffoldTools(server);
registerDeployTools(server);
registerEnvTools(server);
registerDatabaseTools(server);
registerDevTools(server);
registerHealthTools(server);
registerResources(server);
registerPrompts(server);

const transport = new StdioServerTransport();
await server.connect(transport);
