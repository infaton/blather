import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { writeCaseFolder } from './cases';

export interface LocalProject {
  id: string;
  name: string;
  description: string;
  status: string;
  versions: number;
  createdAt: string;
  updatedAt: string;
}

export interface LocalWorld {
  id: string;
  name: string;
  project: string;
  replicas: number;
  rounds: number;
  status: string;
  createdAt: string;
}

export interface LocalEpisode {
  id: string;
  title: string;
  createdAt: string;
}

export interface LocalCodeRun {
  id: string;
  title: string;
  createdAt: string;
}

export interface LocalPlugin {
  name: string;
  enabled: boolean;
}

export interface LocalActivity {
  type: string;
  title: string;
  at: string;
}

export interface LocalState {
  projects: LocalProject[];
  worlds: LocalWorld[];
  episodes: LocalEpisode[];
  codeRuns: LocalCodeRun[];
  plugins: LocalPlugin[];
  activity: LocalActivity[];
}

export const BUILTIN_PLUGINS = [
  '@blather/plugin-projects',
  '@blather/plugin-worlds',
  '@blather/plugin-memory',
  '@blather/plugin-code-mode',
  '@blather/plugin-brand',
  '@blather/plugin-cabinet',
  '@blather/plugin-login',
];

export function stateFile(root = process.cwd()): string {
  return path.join(root, '.blather', 'state.json');
}

export function emptyState(): LocalState {
  return {
    projects: [],
    worlds: [],
    episodes: [],
    codeRuns: [],
    plugins: BUILTIN_PLUGINS.map((name) => ({ name, enabled: true })),
    activity: [],
  };
}

export function loadState(root = process.cwd()): LocalState {
  const file = stateFile(root);
  if (!fs.existsSync(file)) return emptyState();
  const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<LocalState>;
  const base = emptyState();
  return {
    projects: parsed.projects ?? base.projects,
    worlds: parsed.worlds ?? base.worlds,
    episodes: parsed.episodes ?? base.episodes,
    codeRuns: parsed.codeRuns ?? base.codeRuns,
    plugins: parsed.plugins?.length ? parsed.plugins : base.plugins,
    activity: parsed.activity ?? base.activity,
  };
}

export function saveState(state: LocalState, root = process.cwd()): void {
  const file = stateFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function remember(state: LocalState, type: string, title: string): void {
  state.activity.unshift({ type, title, at: new Date().toISOString() });
  state.activity = state.activity.slice(0, 20);
}

export function initProject(root = process.cwd()): string[] {
  const created: string[] = [];
  for (const folder of ['.blather', '.blather/data', '.blather/logs', '.blather/config', '.blather/Requirements', '.blather/obsidian']) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      created.push(dir);
    }
  }
  const file = stateFile(root);
  if (!fs.existsSync(file)) {
    saveState(emptyState(), root);
    created.push(file);
  }
  const queueFile = path.join(root, '.blather', 'Requirements', 'work-queue.json');
  if (!fs.existsSync(queueFile)) {
    fs.writeFileSync(queueFile, JSON.stringify({ project: 'BLATHER', state: 'new', rows: [] }, null, 2));
    created.push(queueFile);
  }
  const obsidianIndex = path.join(root, '.blather', 'obsidian', '00-BLATHER-индекс.md');
  if (!fs.existsSync(obsidianIndex)) {
    fs.writeFileSync(obsidianIndex, '# BLATHER\n\nЛокальная тетрадь готова.\n');
    created.push(obsidianIndex);
  }
  return created;
}

export function createProject(name: string, description: string, root = process.cwd(), material = ''): LocalProject {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Project name is required');
  const state = loadState(root);
  if (state.projects.some((item) => item.name === trimmed)) {
    throw new Error(`Project already exists: ${trimmed}`);
  }
  const project: LocalProject = {
    id: crypto.randomUUID(),
    name: trimmed,
    description: description.trim(),
    status: 'Planning',
    versions: 1,
    createdAt: today(),
    updatedAt: today(),
  };
  state.projects.push(project);
  remember(state, 'project', `Created project "${project.name}"`);
  saveState(state, root);
  writeCaseFolder(project, material || description, root);
  return project;
}

export function createWorld(
  name: string,
  project: string,
  replicas: number,
  rounds: number,
  root = process.cwd(),
): LocalWorld {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('World name is required');
  const state = loadState(root);
  const world: LocalWorld = {
    id: crypto.randomUUID(),
    name: trimmed,
    project: project.trim(),
    replicas: Number.isFinite(replicas) && replicas > 0 ? replicas : 1,
    rounds: Number.isFinite(rounds) && rounds > 0 ? rounds : 1,
    status: 'Planned',
    createdAt: today(),
  };
  state.worlds.push(world);
  remember(state, 'world', `World run planned: "${world.name}"`);
  saveState(state, root);
  return world;
}

export function setPluginEnabled(name: string, enabled: boolean, root = process.cwd()): LocalPlugin {
  const state = loadState(root);
  const plugin = state.plugins.find((item) => item.name === name);
  if (!plugin) throw new Error(`Unknown plugin: ${name}`);
  plugin.enabled = enabled;
  remember(state, 'plugin', `${enabled ? 'Enabled' : 'Disabled'} ${name}`);
  saveState(state, root);
  return plugin;
}

export function addNotebookEpisode(title: string, root = process.cwd()): LocalEpisode {
  const state = loadState(root);
  const episode: LocalEpisode = {
    id: crypto.randomUUID(),
    title: title.trim().slice(0, 180) || 'Episode',
    createdAt: new Date().toISOString(),
  };
  state.episodes.unshift(episode);
  remember(state, 'memory', episode.title);
  saveState(state, root);
  return episode;
}

export function setWorldStatus(id: string, status: string, root = process.cwd()): void {
  const state = loadState(root);
  const world = state.worlds.find((item) => item.id === id);
  if (!world) return;
  world.status = status;
  saveState(state, root);
}

export function recordCodeRun(title: string, root = process.cwd()): LocalCodeRun {
  const state = loadState(root);
  const run: LocalCodeRun = {
    id: crypto.randomUUID(),
    title: title.trim().slice(0, 120) || 'Code Mode run',
    createdAt: new Date().toISOString(),
  };
  state.codeRuns.push(run);
  remember(state, 'code', `Code Mode: ${run.title}`);
  saveState(state, root);
  return run;
}

export function statsOf(state: LocalState) {
  return {
    projects: state.projects.length,
    worlds: state.worlds.length,
    memoryEpisodes: state.episodes.length,
    codeRuns: state.codeRuns.length,
  };
}
