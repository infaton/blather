import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { getCase, listCases } from '../src/local/cases';
import {
  createProject,
  createWorld,
  initProject,
  loadState,
  setPluginEnabled,
  statsOf,
} from '../src/local/store';
import { startLocalServer } from '../src/local/server';

const roots: string[] = [];

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blather-store-'));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('local notebook', () => {
  it('starts empty and keeps a created project', () => {
    const root = tempRoot();
    initProject(root);
    expect(statsOf(loadState(root)).projects).toBe(0);
    const project = createProject('Site', 'A local site', root);
    expect(loadState(root).projects).toEqual([project]);
    expect(loadState(root).activity[0]?.title).toContain('Site');
  });

  it('refuses a second project with the same name', () => {
    const root = tempRoot();
    createProject('Site', '', root);
    expect(() => createProject('Site', '', root)).toThrow('already exists');
  });

  it('plans a world and can switch a plugin off', () => {
    const root = tempRoot();
    const world = createWorld('Talk', 'Site', 2, 3, root);
    expect(world.replicas).toBe(2);
    const plugin = setPluginEnabled('@blather/plugin-login', false, root);
    expect(plugin.enabled).toBe(false);
    expect(statsOf(loadState(root)).worlds).toBe(1);
  });

  it('keeps version 1 in the case folder and repairs a card that forgot it', () => {
    const root = tempRoot();
    const project = createProject('Site', 'A local site', root, 'Последние заказы');
    expect(getCase(root, project.id)?.currentVersion).toBe(1);
    expect(getCase(root, project.id)?.materials[0]?.content).toBe('Последние заказы');

    const brokenDir = path.join(root, 'projects', 'blather-broken');
    fs.mkdirSync(path.join(brokenDir, 'versions'), { recursive: true });
    fs.writeFileSync(path.join(brokenDir, 'versions', 'v1.json'), JSON.stringify({
      version: 1,
      sha256: 'abc',
      createdAt: '2026-12-07T00:00:00.000Z',
    }));
    fs.writeFileSync(path.join(brokenDir, 'project.json'), JSON.stringify({
      id: 'blather-broken',
      name: 'Test Project',
      description: 'A test project for BLATHER',
      materials: [{ type: 'text', content: 'Test material content', source: 'user' }],
      versions: [],
      currentVersion: 0,
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
    }));
    const repaired = listCases(root).find((item) => item.id === 'blather-broken');
    expect(repaired?.currentVersion).toBe(1);
    expect(repaired?.versions).toHaveLength(1);
    expect(repaired?.materials[0]?.content).toBe('Test material content');
  });

  it('serves the notebook over the local API', async () => {
    const root = tempRoot();
    const server = await startLocalServer({ port: 0, host: '127.0.0.1', root });
    const address = server.address();
    const port = address && typeof address === 'object' ? address.port : 0;
    try {
      const empty = await fetch(`http://127.0.0.1:${port}/api/stats`);
      expect(await empty.json()).toEqual({ projects: 0, worlds: 0, memoryEpisodes: 0, codeRuns: 0 });
      const created = await fetch(`http://127.0.0.1:${port}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'From the screen', description: 'Saved' }),
      });
      expect(created.status).toBe(201);
      const listed = await fetch(`http://127.0.0.1:${port}/api/projects`);
      const projects = await listed.json() as Array<{ name: string }>;
      expect(projects.map((item) => item.name)).toEqual(['From the screen']);
      const opened = await fetch(`http://127.0.0.1:${port}/api/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Заказы', description: 'Последние заказы поставщику', material: 'Пять последних заказов' }),
      });
      expect(opened.status).toBe(201);
      const record = await opened.json() as { id: string; currentVersion: number; materials: Array<{ content: string }> };
      expect(record.currentVersion).toBe(1);
      expect(record.materials[0]?.content).toBe('Пять последних заказов');
      const detail = await fetch(`http://127.0.0.1:${port}/api/cases/${record.id}`);
      const body = await detail.json() as { case: { name: string }; episodes: unknown[]; approvals: unknown[] };
      expect(body.case.name).toBe('Заказы');
      expect(body.episodes).toEqual([]);
      expect(body.approvals).toEqual([]);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
