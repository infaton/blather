import http from 'http';
import { approve, askDoor, loadApprovals } from './approval';
import { getCase, listCases } from './cases';
import { doorReport } from './doors';
import { loadEpisodes } from './memory';
import { probeModel } from './model';
import { parseRoles, runTalk } from './talk';
import {
  createProject,
  createWorld,
  loadState,
  recordCodeRun,
  setPluginEnabled,
  statsOf,
} from './store';

export interface ServerOptions {
  port?: number;
  host?: string;
  root?: string;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

export function startLocalServer(options: ServerOptions = {}): Promise<http.Server> {
  const root = options.root ?? process.cwd();
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 3000;

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      send(res, 204, {});
      return;
    }
    const url = new URL(req.url || '/', `http://${host}`);
    try {
      if (req.method === 'GET' && url.pathname === '/api/stats') {
        send(res, 200, statsOf(loadState(root)));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/activity') {
        send(res, 200, loadState(root).activity);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/desk') {
        send(res, 200, {
          model: await probeModel(1500),
          doors: doorReport(),
          cases: listCases(root),
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/cases') {
        send(res, 200, listCases(root));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/cases') {
        const body = JSON.parse((await readBody(req)) || '{}') as { name?: string; description?: string; material?: string };
        const phrase = String(body.material ?? body.description ?? '');
        const project = createProject(String(body.name ?? ''), String(body.description ?? phrase), root, phrase);
        const record = getCase(root, project.id);
        send(res, 201, record);
        return;
      }
      const caseMatch = url.pathname.match(/^\/api\/cases\/([^/]+)$/);
      if (req.method === 'GET' && caseMatch) {
        const id = decodeURIComponent(caseMatch[1]);
        const item = getCase(root, id);
        if (!item) {
          send(res, 404, { error: 'Дело не найдено' });
          return;
        }
        send(res, 200, {
          case: item,
          episodes: loadEpisodes(root).filter((episode) => episode.projectId === id),
          approvals: loadApprovals(root).filter((itemApproval) => itemApproval.caseId === id),
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/projects') {
        send(res, 200, loadState(root).projects);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/projects') {
        const body = JSON.parse((await readBody(req)) || '{}') as { name?: string; description?: string };
        const project = createProject(String(body.name ?? ''), String(body.description ?? ''), root);
        send(res, 201, project);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/worlds') {
        send(res, 200, loadState(root).worlds);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/worlds') {
        const body = JSON.parse((await readBody(req)) || '{}') as {
          name?: string;
          project?: string;
          replicas?: number;
          rounds?: number;
        };
        const world = createWorld(
          String(body.name ?? ''),
          String(body.project ?? ''),
          Number(body.replicas ?? 1),
          Number(body.rounds ?? 1),
          root,
        );
        send(res, 201, world);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/memory') {
        const state = loadState(root);
        send(res, 200, {
          episodes: state.episodes,
          stored: loadEpisodes(root).length,
          backend: 'local-file',
          neo4j: 'off',
          graphiti: 'off',
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/model') {
        send(res, 200, await probeModel());
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/doors') {
        send(res, 200, doorReport());
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/approvals') {
        send(res, 200, loadApprovals(root));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/doors/ask') {
        const body = JSON.parse((await readBody(req)) || '{}') as { door?: string; kind?: 'read' | 'write' | 'money'; summary?: string };
        send(res, 201, askDoor(String(body.door ?? ''), body.kind ?? 'read', String(body.summary ?? ''), root));
        return;
      }
      const approvalMatch = url.pathname.match(/^\/api\/approvals\/([^/]+)\/yes$/);
      if (req.method === 'POST' && approvalMatch) {
        send(res, 200, approve(decodeURIComponent(approvalMatch[1]), root));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/talk') {
        const body = JSON.parse((await readBody(req)) || '{}') as {
          task?: string;
          name?: string;
          caseId?: string;
          roles?: string;
          rounds?: number;
          replicas?: number;
        };
        const result = await runTalk({
          task: String(body.task ?? ''),
          name: body.name,
          caseId: body.caseId,
          roles: body.roles ? parseRoles(body.roles) : undefined,
          rounds: body.rounds,
          replicas: body.replicas,
          root,
        });
        send(res, 200, result);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/plugins') {
        send(res, 200, loadState(root).plugins);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/plugins') {
        const body = JSON.parse((await readBody(req)) || '{}') as { name?: string; enabled?: boolean };
        const plugin = setPluginEnabled(String(body.name ?? ''), Boolean(body.enabled), root);
        send(res, 200, plugin);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/status') {
        send(res, 200, {
          host,
          port: (server.address() as { port: number } | null)?.port ?? port,
          root,
          stateFile: `${root}/.blather/state.json`,
          database: 'file:.blather/data/blather-memory.db',
          neo4j: 'off',
          graphiti: 'off',
          memory: 'local-file',
          studio: 'not-included',
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/system') {
        send(res, 200, {
          nodeVersion: process.version,
          platform: process.platform,
          arch: process.arch,
          memoryMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
          uptimeMinutes: Math.floor(process.uptime() / 60),
        });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/codemode/execute') {
        const body = JSON.parse((await readBody(req)) || '{}') as { code?: string };
        const code = String(body.code ?? '').trim();
        if (!code) {
          send(res, 400, { error: 'No code provided' });
          return;
        }
        const { runCodeMode } = await import('./run-code');
        const result = await runCodeMode(code);
        const firstLine = code.split('\n').find((line) => line.trim()) ?? 'Code Mode run';
        recordCodeRun(firstLine.replace(/^\/\/\s*/, ''), root);
        send(res, 200, result);
        return;
      }
      send(res, 404, { error: 'Not found' });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : 'Request failed' });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}
