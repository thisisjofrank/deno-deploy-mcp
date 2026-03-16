// ---------------------------------------------------------------------------
// Shared utilities
// ---------------------------------------------------------------------------

export interface DenoConfig {
  name?: string;
  version?: string;
  imports?: Record<string, string>;
  tasks?: Record<string, string>;
  deploy?: {
    org?: string;
    app?: string;
    entrypoint?: string;
  };
}

export async function runCommand(
  cmd: string[],
  cwd?: string,
): Promise<{ success: boolean; output: string }> {
  const command = new Deno.Command(cmd[0], {
    args: cmd.slice(1),
    cwd,
    stdout: "piped",
    stderr: "piped",
  });
  const result = await command.output();
  const dec = new TextDecoder();
  return {
    success: result.success,
    output: (dec.decode(result.stdout) + dec.decode(result.stderr)).trim(),
  };
}

/** Spawn a long-running process and collect its output for up to `timeoutMs`.
 *  Stops early if a line containing `stopPattern` is seen. */
export async function spawnAndCapture(
  cmd: string[],
  cwd: string,
  timeoutMs = 8000,
  stopPattern?: RegExp,
): Promise<{ pid: number; output: string }> {
  const proc = new Deno.Command(cmd[0], {
    args: cmd.slice(1),
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).spawn();

  const dec = new TextDecoder();
  const chunks: string[] = [];

  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    const reader = proc.stdout.getReader();
    (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = dec.decode(value);
          chunks.push(text);
          if (stopPattern && stopPattern.test(text)) {
            clearTimeout(timer);
            resolve();
            break;
          }
        }
      } catch { /* timeout cancelled the read */ } finally {
        reader.releaseLock();
      }
    })();
  });

  return { pid: proc.pid, output: chunks.join("") };
}

export async function readDenoConfig(dir: string): Promise<DenoConfig | null> {
  for (const name of ["deno.json", "deno.jsonc"]) {
    try {
      const raw = await Deno.readTextFile(`${dir}/${name}`);
      // Strip single-line and block comments for jsonc support
      const cleaned = raw
        .replace(/\/\/[^\n]*/g, "")
        .replace(/\/\*[\s\S]*?\*\//g, "");
      return JSON.parse(cleaned) as DenoConfig;
    } catch { continue; }
  }
  return null;
}

export async function writeDenoConfig(dir: string, config: DenoConfig): Promise<void> {
  await Deno.writeTextFile(`${dir}/deno.json`, JSON.stringify(config, null, 2) + "\n");
}

export function detectFramework(config: DenoConfig): string {
  const all = [
    ...Object.keys(config.imports ?? {}),
    ...Object.values(config.imports ?? {}),
  ].join(" ");
  if (all.includes("hono")) return "hono";
  if (all.includes("fresh")) return "fresh";
  if (all.includes("oak")) return "oak";
  if (all.includes("express")) return "express";
  if (all.includes("fastify")) return "fastify";
  return "unknown";
}

export function openBrowser(url: string): void {
  const os = Deno.build.os;
  const cmd = os === "windows"
    ? ["cmd", "/c", "start", "", url]
    : os === "darwin"
    ? ["open", url]
    : ["xdg-open", url];
  new Deno.Command(cmd[0], { args: cmd.slice(1) }).spawn();
}

// ---------------------------------------------------------------------------
// Deno Deploy REST API helpers
// ---------------------------------------------------------------------------

const DEPLOY_API = "https://api.deno.com/v1";

async function deployFetch(path: string, options?: RequestInit): Promise<unknown> {
  const token = Deno.env.get("DENO_DEPLOY_TOKEN");
  if (!token) {
    throw new Error(
      "DENO_DEPLOY_TOKEN is not set.\n" +
        "Create a token at https://dash.deno.com/account#access-tokens and " +
        "add it as an environment variable.",
    );
  }
  const res = await fetch(`${DEPLOY_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`Deno Deploy API ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

export interface DeployOrg { id: string; name: string }
export interface DeployProject { id: string; name: string }
export interface DeployDeployment {
  id: string;
  createdAt: string;
  url?: string;
  domains?: string[];
  status?: string;
}

export async function getOrgId(orgName: string): Promise<string> {
  const orgs = await deployFetch("/organizations") as DeployOrg[];
  const org = orgs.find((o) => o.name === orgName);
  if (!org) {
    const names = orgs.map((o) => o.name).join(", ");
    throw new Error(`Organisation "${orgName}" not found. Available: ${names}`);
  }
  return org.id;
}

export async function getProjectId(orgName: string, projectName: string): Promise<string> {
  const orgId = await getOrgId(orgName);
  const projects = await deployFetch(`/organizations/${orgId}/projects`) as DeployProject[];
  const project = projects.find((p) => p.name === projectName);
  if (!project) {
    const names = projects.map((p) => p.name).join(", ");
    throw new Error(`Project "${projectName}" not found in "${orgName}". Available: ${names}`);
  }
  return project.id;
}

export async function apiListDeployments(
  orgName: string,
  projectName: string,
): Promise<DeployDeployment[]> {
  const projectId = await getProjectId(orgName, projectName);
  return await deployFetch(`/projects/${projectId}/deployments`) as DeployDeployment[];
}

export async function apiRedeploy(deploymentId: string): Promise<DeployDeployment> {
  return await deployFetch(`/deployments/${deploymentId}/redeploy`, {
    method: "POST",
    body: JSON.stringify({}),
  }) as DeployDeployment;
}
