import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  getTemplateFiles,
  TEMPLATE_DESCRIPTIONS,
  type Template,
} from "./templates.ts";

export function registerResources(server: McpServer) {
  // Index resource — lists all templates
  server.resource(
    "template-index",
    "template://index",
    { mimeType: "application/json" },
    (_uri) => ({
      contents: [
        {
          uri: "template://index",
          mimeType: "application/json",
          text: JSON.stringify(
            Object.entries(TEMPLATE_DESCRIPTIONS).map(([id, desc]) => ({
              id,
              desc,
              uri: `template://${id}`,
            })),
            null,
            2,
          ),
        },
      ],
    }),
  );

  // One resource per template
  const templates = Object.keys(TEMPLATE_DESCRIPTIONS) as Template[];
  for (const id of templates) {
    server.resource(
      `template-${id}`,
      `template://${id}`,
      { mimeType: "application/json" },
      (_uri) => {
        // Use a placeholder name so the LLM can see the structure
        const files = getTemplateFiles(id, "my-app");
        return {
          contents: [
            {
              uri: `template://${id}`,
              mimeType: "application/json",
              text: JSON.stringify(
                {
                  id,
                  description: TEMPLATE_DESCRIPTIONS[id],
                  files: Object.fromEntries(
                    Object.entries(files).map(([path, content]) => [
                      path,
                      content,
                    ]),
                  ),
                },
                null,
                2,
              ),
            },
          ],
        };
      },
    );
  }

  // Deno Deploy quick-reference docs resource
  server.resource(
    "deno-deploy-quickref",
    "docs://deno-deploy",
    { mimeType: "text/plain" },
    (_uri) => ({
      contents: [
        {
          uri: "docs://deno-deploy",
          mimeType: "text/plain",
          text: [
            "# Deno Deploy Quick Reference",
            "",
            "## Requirements",
            "- Deno >= 2.4.2",
            "",
            "## Core Commands",
            "  deno deploy --prod          # deploy to production",
            "  deno deploy                 # create preview deployment",
            "  deno deploy create --org X  # register new app",
            "  deno deploy env add K V     # set env variable",
            "  deno deploy env list        # list env variables",
            "  deno deploy logs            # view logs",
            "  deno run --tunnel -A main.ts # local dev tunnel",
            "",
            "## deno.json deploy config",
            '  "deploy": { "org": "my-org", "app": "my-app" }',
            "",
            "## Databases",
            "  deno deploy database provision my-db --kind denokv",
            "  deno deploy database assign my-db --app my-app",
            "",
            "## Environment variables in code",
            "  Deno.env.get('MY_VAR')",
            "",
            "## Docs",
            "  https://docs.deno.com/deploy/",
          ].join("\n"),
        },
      ],
    }),
  );
}
