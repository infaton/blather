import { FastMCP } from '@prefecthq/fastmcp-ts/server';
import { z } from 'zod';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';
import { loadConfig } from '../../config';

const PROJECT_ROOT = loadConfig().paths.projectRoot;

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export const cabinetMcpServer = new FastMCP({
  name: 'blather-cabinet',
  version: '1.0.0',
});

cabinetMcpServer.tool(
  {
    name: 'create-case',
    description: 'Create a new case in cabinet (project + configuration)',
    input: z.object({
      projectId: z.string(),
      version: z.number(),
      config: z.object({
        roles: z.array(z.object({
          name: z.string(),
          goal: z.string(),
          style: z.string().optional(),
        })),
        rounds: z.number().min(1).max(10),
        model: z.string(),
        temperature: z.number().min(0).max(2).optional(),
        maxTokens: z.number().optional(),
      }),
      metadata: z.object({
        title: z.string().optional(),
        description: z.string().optional(),
        tags: z.array(z.string()).optional(),
      }).optional(),
    }),
  },
  async (args: any) => {
    const caseId = `case-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const casePath = join(PROJECT_ROOT, 'cabinet', 'cases', caseId);
    mkdirSync(casePath, { recursive: true });
    mkdirSync(join(casePath, 'exports'), { recursive: true });
    mkdirSync(join(casePath, 'runs'), { recursive: true });

    const caseData = {
      id: caseId,
      projectId: args.projectId,
      version: args.version,
      config: args.config,
      metadata: args.metadata || {},
      status: 'created',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      runs: [],
    };

    writeFileSync(join(casePath, 'case.json'), JSON.stringify(caseData, null, 2));

    return { caseId, case: caseData };
  }
);

cabinetMcpServer.tool(
  {
    name: 'get-case',
    description: 'Get case by ID',
    input: z.object({
      caseId: z.string(),
    }),
  },
  async (args: any) => {
    const casePath = join(PROJECT_ROOT, 'cabinet', 'cases', args.caseId, 'case.json');
    if (!existsSync(casePath)) {
      throw new Error(`Case not found: ${args.caseId}`);
    }
    return JSON.parse(readFileSync(casePath, 'utf-8'));
  }
);

cabinetMcpServer.tool(
  {
    name: 'list-cases',
    description: 'List all cases',
    input: z.object({
      projectId: z.string().optional(),
      status: z.enum(['created', 'running', 'completed', 'archived']).optional(),
    }),
  },
  async (args: any) => {
    const casesDir = join(PROJECT_ROOT, 'cabinet', 'cases');
    if (!existsSync(casesDir)) return { cases: [] };

    const cases = [];
    for (const dir of readdirSync(casesDir, { withFileTypes: true })) {
      if (dir.isDirectory()) {
        const caseFile = join(casesDir, dir.name, 'case.json');
        if (existsSync(caseFile)) {
          const caseData = JSON.parse(readFileSync(caseFile, 'utf-8'));
          if ((!args.projectId || caseData.projectId === args.projectId) &&
              (!args.status || caseData.status === args.status)) {
            cases.push({
              id: caseData.id,
              projectId: caseData.projectId,
              version: caseData.version,
              title: caseData.metadata?.title,
              status: caseData.status,
              createdAt: caseData.createdAt,
              runsCount: caseData.runs?.length || 0,
            });
          }
        }
      }
    }
    return { cases };
  }
);

cabinetMcpServer.tool(
  {
    name: 'run-case',
    description: 'Execute a case (run world with case config)',
    input: z.object({
      caseId: z.string(),
      mode: z.enum(['single', 'paired']).default('single'),
      arm: z.enum(['one', 'two']).optional(),
    }),
  },
  async (args: any) => {
    const casePath = join(PROJECT_ROOT, 'cabinet', 'cases', args.caseId, 'case.json');
    if (!existsSync(casePath)) {
      throw new Error(`Case not found: ${args.caseId}`);
    }

    const caseData = JSON.parse(readFileSync(casePath, 'utf-8'));
    
    // This would call the world-mcp server in real implementation
    // For now, return a mock run reference
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    
    // Update case with run reference
    caseData.runs = caseData.runs || [];
    caseData.runs.push({ runId, mode: args.mode, arm: args.arm, startedAt: new Date().toISOString() });
    caseData.status = 'running';
    caseData.updatedAt = new Date().toISOString();
    
    writeFileSync(casePath, JSON.stringify(caseData, null, 2));

    return { caseId: args.caseId, runId, status: 'started' };
  }
);

cabinetMcpServer.tool(
  {
    name: 'compare-cases',
    description: 'Compare two cases (their runs, outputs, graphs)',
    input: z.object({
      caseIdA: z.string(),
      caseIdB: z.string(),
      compare: z.enum(['config', 'runs', 'graphs', 'all']).default('all'),
    }),
  },
  async (args: any) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const executeTyped = async (toolName: string, args: any) => {
      const result = await (this as any).execute(toolName, args);
      return result as any;
    };
    
    const caseA = await executeTyped('get-case', { caseId: args.caseIdA });
    const caseB = await executeTyped('get-case', { caseId: args.caseIdB });
    
    const comparison: any = {
      caseA: { id: caseA.id, title: caseA.metadata?.title, version: caseA.version, config: caseA.config },
      caseB: { id: caseB.id, title: caseB.metadata?.title, version: caseB.version, config: caseB.config },
      differences: {},
    };

    if (args.compare === 'config' || args.compare === 'all') {
      comparison.differences.config = {
        rolesChanged: JSON.stringify(caseA.config.roles) !== JSON.stringify(caseB.config.roles),
        roundsChanged: caseA.config.rounds !== caseB.config.rounds,
        modelChanged: caseA.config.model !== caseB.config.model,
      };
    }

    if (args.compare === 'runs' || args.compare === 'all') {
      comparison.differences.runs = {
        caseA: { count: caseA.runs?.length || 0, latest: caseA.runs?.[caseA.runs.length - 1] },
        caseB: { count: caseB.runs?.length || 0, latest: caseB.runs?.[caseB.runs.length - 1] },
      };
    }

    return comparison;
  }
);

cabinetMcpServer.tool(
  {
    name: 'export-case-html',
    description: 'Export case as HTML report',
    input: z.object({
      caseId: z.string(),
      includeRuns: z.boolean().default(true),
      includeGraphs: z.boolean().default(true),
    }),
  },
  async (args: any) => {
    const casePath = join(PROJECT_ROOT, 'cabinet', 'cases', args.caseId, 'case.json');
    if (!existsSync(casePath)) {
      throw new Error(`Case not found: ${args.caseId}`);
    }

    const caseData = JSON.parse(readFileSync(casePath, 'utf-8'));
    const html = generateCaseHtml(caseData, args.includeRuns, args.includeGraphs);
    
    // Save to exports
    const exportsDir = join(PROJECT_ROOT, 'cabinet', 'cases', args.caseId, 'exports');
    mkdirSync(exportsDir, { recursive: true });
    const exportPath = join(exportsDir, `case-${caseData.id}-${new Date().toISOString().slice(0, 16).replace('T', ' ')}.html`);
    writeFileSync(exportPath, html);

    return { html, exportPath, caseId: args.caseId };
  }
);

function generateCaseHtml(caseData: any, includeRuns: boolean, includeGraphs: boolean): string {
  const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BLATHER Cabinet — Case ${caseData.id}</title>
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
    .status-created { background: #e3f2fd; color: #1976d2; }
    .status-running { background: #fff3e0; color: #f57c00; }
    .status-completed { background: #e8f5e9; color: #388e3c; }
    section { margin-bottom: 32px; background: white; border-radius: 8px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    section h2 { font-size: 1.125rem; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #e0e0e0; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #eee; }
    th { background: #f5f5f5; font-weight: 600; }
    .config-table td { font-family: monospace; font-size: 0.875rem; }
    @media (max-width: 640px) { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <img src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 48'><circle cx='24' cy='24' r='22' fill='%231976d2'/><text x='24' y='30' text-anchor='middle' fill='white' font-size='20' font-weight='bold'>P</text></svg>" alt="BLATHER" class="logo">
      <div>
        <h1>BLATHER Cabinet — Case ${caseData.id}</h1>
        <div class="meta">${caseData.metadata?.title || 'Untitled'} | Project: ${caseData.projectId} | v${caseData.version} | <span class="status status-${caseData.status}">${caseData.status}</span></div>
        <div class="brand-tag">Аналитика</div>
      </div>
    </header>

    <section>
      <h2>Configuration</h2>
      <table class="config-table">
        <tr><th>Project ID</th><td>${caseData.projectId}</td></tr>
        <tr><th>Version</th><td>${caseData.version}</td></tr>
        <tr><th>Rounds</th><td>${caseData.config.rounds}</td></tr>
        <tr><th>Model</th><td>${caseData.config.model}</td></tr>
        <tr><th>Roles</th><td>${caseData.config.roles?.map((r: any) => r.name).join(', ') || 'N/A'}</td></tr>
        <tr><th>Temperature</th><td>${caseData.config.temperature || 'N/A'}</td></tr>
        <tr><th>Max Tokens</th><td>${caseData.config.maxTokens || 'N/A'}</td></tr>
      </table>
    </section>

    ${includeRuns && caseData.runs?.length ? `
    <section>
      <h2>Runs (${caseData.runs.length})</h2>
      <table>
        <thead><tr><th>Run ID</th><th>Mode</th><th>Arm</th><th>Status</th><th>Started</th></tr></thead>
        <tbody>
          ${caseData.runs.map((run: any) => `
            <tr>
              <td>${run.runId}</td>
              <td>${run.mode}</td>
              <td>${run.arm || 'N/A'}</td>
              <td>${run.status || 'started'}</td>
              <td>${run.startedAt}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </section>
    ` : ''}

    <section>
      <h2>Metadata</h2>
      <p><strong>Created:</strong> ${caseData.createdAt}</p>
      <p><strong>Updated:</strong> ${caseData.updatedAt}</p>
      <p><strong>Description:</strong> ${caseData.metadata?.description || 'N/A'}</p>
      <p><strong>Tags:</strong> ${caseData.metadata?.tags?.join(', ') || 'N/A'}</p>
    </section>
  </div>
</body>
</html>`;
}