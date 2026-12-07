import { FastMCP } from '@prefecthq/fastmcp-ts/server';
import { z } from 'zod';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';
import { loadConfig } from '../../config';
import { completeChat } from '../../local/model';
import { rememberEpisode } from '../../local/memory';

const PROJECT_ROOT = loadConfig().paths.projectRoot;

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export const worldMcpServer = new FastMCP({
  name: 'blather-world',
  version: '1.0.0',
});

interface RunReplica {
  id: string;
  arm: string;
  status: string;
  rounds: Array<{ round: number; replicas: Array<{ role: string; content: string; tokens: number }> }>;
  memoryUpdates: Array<{ round: number; role: string; update: string; tokens: number }>;
  graph: { nodes: Array<{ id: number; label: string; type: string }>; edges: Array<{ from: number; to: number; type: string }> } | null;
  startedAt: string;
  completedAt: string;
}

interface RunData {
  id: string;
  projectId: string;
  version: number;
  config: any;
  mode: string;
  arm?: string;
  status: string;
  startedAt: string;
  completedAt?: string;
  replicas: RunReplica[];
  memoryUpdates: any[];
  graphs: any[];
  sha256?: string;
}

worldMcpServer.tool(
  {
    name: 'run-world',
    description: 'Run a BLATHER world (discussion) with specified roles, rounds, and model',
    input: z.object({
      projectId: z.string(),
      version: z.number(),
      config: z.object({
        roles: z.array(z.object({
          name: z.string(),
          goal: z.string(),
          style: z.string().optional(),
        })),
        rounds: z.number().min(1).max(10).default(3),
        model: z.string().default('qwen/qwen3-35b'),
        temperature: z.number().min(0).max(2).default(0.7),
        maxTokens: z.number().default(4000),
        case: z.string().optional(),
      }),
      mode: z.enum(['single', 'paired']).default('single'),
      arm: z.enum(['one', 'two']).optional(),
    }),
  },
  async (args: { projectId: string; version: number; config: any; mode: string; arm?: string }) => {
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const runPath = join(PROJECT_ROOT, 'runs', runId);
    mkdirSync(runPath, { recursive: true });
    mkdirSync(join(runPath, 'replicas'), { recursive: true });
    mkdirSync(join(runPath, 'memory'), { recursive: true });
    mkdirSync(join(runPath, 'graphs'), { recursive: true });

    const projectPath = join(PROJECT_ROOT, 'projects', args.projectId);
    const versionFile = join(projectPath, 'versions', `v${args.version}.json`);
    
    if (!existsSync(versionFile)) {
      throw new Error(`Project version not found: v${args.version}`);
    }
    
    const version = JSON.parse(readFileSync(versionFile, 'utf-8'));
    
    const run: RunData = {
      id: runId,
      projectId: args.projectId,
      version: args.version,
      config: args.config,
      mode: args.mode,
      arm: args.arm,
      status: 'started',
      startedAt: new Date().toISOString(),
      replicas: [],
      memoryUpdates: [],
      graphs: [],
    };
    
    writeFileSync(join(runPath, 'run.json'), JSON.stringify(run, null, 2));

    const replicas: RunReplica[] = [];
    const numReplicas = args.mode === 'paired' ? 2 : 1;
    
    for (let i = 0; i < numReplicas; i++) {
      const replicaId = `replica-${i + 1}`;
      const replica: RunReplica = {
        id: replicaId,
        arm: args.mode === 'paired' ? (i === 0 ? 'one' : 'two') : 'single',
        status: 'completed',
        rounds: [],
        memoryUpdates: [],
        graph: null,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
      };
      
      const said: string[] = [];
      for (let round = 1; round <= args.config.rounds; round++) {
        const replies: Array<{ role: string; content: string; tokens: number }> = [];
        for (const role of args.config.roles) {
          const answer = await completeChat([
            { role: 'system', content: `Ты роль «${role.name}». Задача: ${role.goal}. Сразу напиши короткий ответ по-русски. Не повторяй инструкцию. Ничего не записывай во внешние системы.` },
            { role: 'user', content: `Дело: ${args.config.case || 'без описания'}\nУже сказано:\n${said.join('\n') || 'пока ничего'}` },
          ], { maxTokens: 700 });
          const episode = rememberEpisode({
            projectId: args.projectId,
            runId,
            replicaId,
            round,
            role: role.name,
            content: answer.text,
            tokens: answer.tokens,
          });
          said.push(`${role.name}: ${answer.text}`);
          replies.push({ role: role.name, content: answer.text, tokens: answer.tokens });
          replica.memoryUpdates.push({ round, role: role.name, update: episode.id, tokens: answer.tokens });
        }
        replica.rounds.push({ round, replicas: replies });
      }
      
      replica.graph = {
        nodes: args.config.roles.map((r: any, idx: number) => ({ id: idx, label: r.name, type: 'role' })),
        edges: args.config.roles.slice(1).map((r: any, idx: number) => ({ from: 0, to: idx + 1, type: 'responds_to' })),
      };
      
      replicas.push(replica);
      
      writeFileSync(join(runPath, 'replicas', `${replicaId}.json`), JSON.stringify(replica, null, 2));
    }
    
    const completedRun: RunData = {
      ...run,
      replicas,
      status: 'completed',
      completedAt: new Date().toISOString(),
      sha256: sha256(JSON.stringify({ runId, replicas: replicas.map(r => r.id) })),
    };
    
    writeFileSync(join(runPath, 'run.json'), JSON.stringify(completedRun, null, 2));
    
    return { runId, run: { id: runId, status: completedRun.status, replicas: replicas.length, sha256: completedRun.sha256 } };
  }
);

worldMcpServer.tool(
  {
    name: 'get-run',
    description: 'Get run details by ID',
    input: z.object({
      runId: z.string(),
    }),
  },
  async (args: { runId: string }) => {
    const runPath = join(PROJECT_ROOT, 'runs', args.runId);
    const runFile = join(runPath, 'run.json');
    if (!existsSync(runFile)) {
      throw new Error(`Run not found: ${args.runId}`);
    }
    return JSON.parse(readFileSync(runFile, 'utf-8'));
  }
);

worldMcpServer.tool(
  {
    name: 'list-runs',
    description: 'List all runs for a project',
    input: z.object({
      projectId: z.string().optional(),
    }),
  },
  async (args: { projectId?: string }) => {
    const runsDir = join(PROJECT_ROOT, 'runs');
    if (!existsSync(runsDir)) return { runs: [] };
    
    const runs = [];
    for (const dir of readdirSync(runsDir, { withFileTypes: true })) {
      if (dir.isDirectory()) {
        const runFile = join(runsDir, dir.name, 'run.json');
        if (existsSync(runFile)) {
          const run = JSON.parse(readFileSync(runFile, 'utf-8'));
          if (!args.projectId || run.projectId === args.projectId) {
            runs.push({ id: run.id, projectId: run.projectId, version: run.version, mode: run.mode, status: run.status, startedAt: run.startedAt, completedAt: run.completedAt });
          }
        }
      }
    }
    return { runs };
  }
);

worldMcpServer.tool(
  {
    name: 'get-replica',
    description: 'Get replica details',
    input: z.object({
      runId: z.string(),
      replicaId: z.string(),
    }),
  },
  async (args: { runId: string; replicaId: string }) => {
    const replicaFile = join(PROJECT_ROOT, 'runs', args.runId, 'replicas', `${args.replicaId}.json`);
    if (!existsSync(replicaFile)) {
      throw new Error(`Replica not found: ${args.replicaId}`);
    }
    return JSON.parse(readFileSync(replicaFile, 'utf-8'));
  }
);

worldMcpServer.tool(
  {
    name: 'export-run-html',
    description: 'Export run as HTML report',
    input: z.object({
      runId: z.string(),
      format: z.enum(['full', 'summary', 'comparison']).default('full'),
    }),
  },
  async (args: { runId: string; format: string }) => {
    const runPath = join(PROJECT_ROOT, 'runs', args.runId);
    const runFile = join(runPath, 'run.json');
    if (!existsSync(runFile)) {
      throw new Error(`Run not found: ${args.runId}`);
    }
    
    const run = JSON.parse(readFileSync(runFile, 'utf-8'));
    
    const replicasDir = join(runPath, 'replicas');
    const replicas: any[] = [];
    if (existsSync(replicasDir)) {
      for (const file of readdirSync(replicasDir)) {
        if (file.endsWith('.json')) {
          replicas.push(JSON.parse(readFileSync(join(replicasDir, file), 'utf-8')));
        }
      }
    }
    
    const html = generateRunHtml(run, replicas, args.format);
    
    return { html, runId: args.runId, format: args.format };
  }
);

function generateRunHtml(run: any, replicas: any[], format: string): string {
  const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BLATHER — Run ${run.id}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; color: #1a1a1a; background: #fafafa; padding: 20px; }
    .container { max-width: 100%; margin: 0 auto; }
    header { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e0e0e0; }
    .logo { width: 48px; height: 48px; }
    h1 { font-size: 1.5rem; font-weight: 600; }
    .meta { color: #666; font-size: 0.875rem; margin-top: 4px; }
    .brand-tag { font-size: 0.75rem; color: #888; text-transform: uppercase; letter-spacing: 0.5px; }
    .status { display: inline-block; padding: 4px 10px; border-radius: 12px; font-size: 0.75rem; font-weight: 500; }
    .status-completed { background: #e8f5e9; color: #388e3c; }
    .status-started { background: #fff3e0; color: #f57c00; }
    section { margin-bottom: 32px; background: white; border-radius: 8px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    section h2 { font-size: 1.125rem; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #e0e0e0; }
    .replica { border: 1px solid #eee; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .replica-header { display: flex; justify-content: space-between; margin-bottom: 12px; }
    .round { margin: 8px 0; padding: 8px; background: #f5f5f5; border-radius: 4px; }
    .role { font-weight: 600; color: #1976d2; }
    .graph { font-family: monospace; font-size: 0.875rem; background: #f5f5f5; padding: 12px; border-radius: 4px; overflow-x: auto; }
    @media (max-width: 640px) { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <img src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><circle cx='24' cy='24' r='22' fill='%231976d2'/><text x='24' y='30' text-anchor='middle' fill='white' font-size='20' font-weight='bold'>P</text></svg>" alt="BLATHER" class="logo">
      <div>
        <h1>BLATHER — Run Report</h1>
        <div class="meta">Run: ${run.id} | Project: ${run.projectId} | v${run.version} | ${run.mode} | <span class="status status-${run.status}">${run.status}</span></div>
        <div class="brand-tag">Аналитика</div>
      </div>
    </header>

    <section>
      <h2>Configuration</h2>
      <p><strong>Roles:</strong> ${run.config.roles?.map((r: any) => r.name).join(', ') || 'N/A'}</p>
      <p><strong>Rounds:</strong> ${run.config.rounds || 'N/A'}</p>
      <p><strong>Model:</strong> ${run.config.model || 'N/A'}</p>
      <p><strong>Mode:</strong> ${run.mode}${run.arm ? ` (arm: ${run.arm})` : ''}</p>
      <p><strong>Started:</strong> ${run.startedAt}</p>
      <p><strong>Completed:</strong> ${run.completedAt || 'N/A'}</p>
    </section>

    ${replicas.map((replica: any) => `
    <section>
      <h2>Replica: ${replica.id} (${replica.arm})</h2>
      <div class="replica">
        <div class="replica-header">
          <span>Status: <span class="status status-${replica.status}">${replica.status}</span></span>
          <span>Rounds: ${replica.rounds?.length || 0}</span>
        </div>
        ${replica.rounds?.map((round: any) => `
        <div class="round">
          <strong>Round ${round.round}</strong>
          ${round.replicas?.map((r: any) => `
            <div><span class="role">${r.role}:</span> ${r.content} <em>(${r.tokens} tokens)</em></div>
          `).join('') || ''}
        </div>
        `).join('') || ''}
        ${replica.memoryUpdates?.length ? `
        <div><strong>Memory Updates:</strong>
          ${replica.memoryUpdates.map((m: any) => `<div>Round ${m.round} - ${m.role}: ${m.update} (${m.tokens} tokens)</div>`).join('')}
        </div>
        ` : ''}
        ${replica.graph ? `
        <div><strong>Graph:</strong>
          <div class="graph">Nodes: ${replica.graph.nodes?.length || 0}, Edges: ${replica.graph.edges?.length || 0}</div>
        </div>
        ` : ''}
      </div>
    </section>
    `).join('')}

    <section>
      <h2>SHA256</h2>
      <p>${run.sha256 || 'Not computed'}</p>
    </section>
  </div>
</body>
</html>`;
}