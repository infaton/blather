import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface CaseMaterial {
  type: string;
  content: string;
  source: string;
}

export interface CaseVersionRef {
  version: number;
  sha256: string;
  createdAt: string;
}

export interface CaseConstraints {
  maxRoles: number;
  maxRounds: number;
  maxTokens: number;
}

export interface CaseRecord {
  id: string;
  name: string;
  description: string;
  materials: CaseMaterial[];
  constraints: CaseConstraints;
  versions: CaseVersionRef[];
  currentVersion: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface CaseSeed {
  id: string;
  name: string;
  description: string;
  status: string;
  createdAt: string;
}

const DEFAULT_CONSTRAINTS: CaseConstraints = { maxRoles: 6, maxRounds: 4, maxTokens: 6000 };

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

export function projectsDir(root: string): string {
  return path.join(root, 'projects');
}

export function caseDir(root: string, id: string): string {
  return path.join(projectsDir(root), id);
}

export function writeCaseFolder(seed: CaseSeed, material: string, root: string): CaseRecord {
  const dir = caseDir(root, seed.id);
  fs.mkdirSync(path.join(dir, 'materials'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'versions'), { recursive: true });
  const text = material.trim();
  const materials: CaseMaterial[] = text ? [{ type: 'text', content: text, source: 'user' }] : [];
  if (text) fs.writeFileSync(path.join(dir, 'materials', 'material-0.txt'), text);
  const createdAt = new Date().toISOString();
  const constraints = DEFAULT_CONSTRAINTS;
  const versionBody = {
    version: 1,
    name: seed.name,
    description: seed.description,
    materials,
    constraints,
    createdAt,
    sha256: sha256(JSON.stringify({ name: seed.name, materials })),
  };
  fs.writeFileSync(path.join(dir, 'versions', 'v1.json'), JSON.stringify(versionBody, null, 2));
  const record: CaseRecord = {
    id: seed.id,
    name: seed.name,
    description: seed.description,
    materials,
    constraints,
    versions: [{ version: 1, sha256: versionBody.sha256, createdAt }],
    currentVersion: 1,
    status: seed.status,
    createdAt,
    updatedAt: createdAt,
  };
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(record, null, 2));
  return record;
}

function versionNumbersOnDisk(dir: string): number[] {
  const versionsDir = path.join(dir, 'versions');
  if (!fs.existsSync(versionsDir)) return [];
  return fs.readdirSync(versionsDir)
    .map((name) => /^v(\d+)\.json$/.exec(name)?.[1])
    .filter((value): value is string => Boolean(value))
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);
}

function asVersionRefs(raw: unknown, createdAt: string): CaseVersionRef[] {
  if (!Array.isArray(raw)) return [];
  const refs: CaseVersionRef[] = [];
  for (const item of raw) {
    if (typeof item === 'number' && item > 0) {
      refs.push({ version: item, sha256: '', createdAt });
      continue;
    }
    if (!item || typeof item !== 'object' || typeof (item as { version?: unknown }).version !== 'number') continue;
    const ref = item as Partial<CaseVersionRef>;
    refs.push({
      version: ref.version as number,
      sha256: typeof ref.sha256 === 'string' ? ref.sha256 : '',
      createdAt: typeof ref.createdAt === 'string' ? ref.createdAt : createdAt,
    });
  }
  return refs;
}

function readVersionStamp(dir: string, version: number, fallback: string): { sha256: string; createdAt: string } {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, 'versions', `v${version}.json`), 'utf-8')) as {
      sha256?: string;
      createdAt?: string;
    };
    return {
      sha256: typeof parsed.sha256 === 'string' ? parsed.sha256 : '',
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : fallback,
    };
  } catch {
    return { sha256: '', createdAt: fallback };
  }
}

export function readCase(dir: string): CaseRecord | null {
  const file = path.join(dir, 'project.json');
  if (!fs.existsSync(file)) return null;
  let raw: Partial<CaseRecord> & { versions?: unknown };
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<CaseRecord> & { versions?: unknown };
  } catch {
    return null;
  }
  if (!raw.id || !raw.name) return null;
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString();
  let versions = asVersionRefs(raw.versions, createdAt);
  if (versions.length === 0) {
    const onDisk = versionNumbersOnDisk(dir);
    if (onDisk.length > 0) {
      versions = onDisk.map((version) => {
        const stamp = readVersionStamp(dir, version, createdAt);
        return { version, sha256: stamp.sha256, createdAt: stamp.createdAt };
      });
      const currentVersion = Math.max(...onDisk);
      fs.writeFileSync(file, JSON.stringify({ ...raw, versions, currentVersion }, null, 2));
      raw.currentVersion = currentVersion;
    }
  }
  const materials = Array.isArray(raw.materials)
    ? raw.materials.filter((item): item is CaseMaterial => Boolean(item && typeof item.content === 'string')).map((item) => ({
      type: item.type || 'text',
      content: item.content,
      source: item.source || 'user',
    }))
    : [];
  const currentVersion = versions.length
    ? Math.max(typeof raw.currentVersion === 'number' ? raw.currentVersion : 0, ...versions.map((item) => item.version))
    : (typeof raw.currentVersion === 'number' ? raw.currentVersion : 0);
  return {
    id: raw.id,
    name: raw.name,
    description: typeof raw.description === 'string' ? raw.description : '',
    materials,
    constraints: raw.constraints?.maxRoles ? raw.constraints : DEFAULT_CONSTRAINTS,
    versions,
    currentVersion,
    status: typeof raw.status === 'string' ? raw.status : 'Planning',
    createdAt,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt,
  };
}

export function listCases(root: string): CaseRecord[] {
  const dir = projectsDir(root);
  if (!fs.existsSync(dir)) return [];
  const records: CaseRecord[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const record = readCase(path.join(dir, entry.name));
    if (record) records.push(record);
  }
  return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getCase(root: string, id: string): CaseRecord | null {
  if (!id || id.includes('/') || id.includes('..')) return null;
  return readCase(caseDir(root, id));
}
