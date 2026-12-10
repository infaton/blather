import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { caseDir } from './cases';
import { findDoor } from './doors';

export type ApprovalKind = 'read' | 'write' | 'money';

export interface Approval {
  id: string;
  door: string;
  kind: ApprovalKind;
  summary: string;
  status: 'noted' | 'pending' | 'approved';
  sent: false;
  createdAt: string;
  decidedAt?: string;
  caseId?: string;
  episodeId?: string;
  role?: string;
  localFile?: string;
}

export interface ApprovalLink {
  caseId?: string;
  episodeId?: string;
  role?: string;
}

function file(root: string): string {
  return path.join(root, '.blather', 'approvals.json');
}

export function loadApprovals(root = process.cwd()): Approval[] {
  const target = file(root);
  if (!fs.existsSync(target)) return [];
  const parsed = JSON.parse(fs.readFileSync(target, 'utf-8')) as Approval[];
  return Array.isArray(parsed) ? parsed : [];
}

function save(items: Approval[], root: string): void {
  const target = file(root);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(items, null, 2));
}

export function askDoor(
  doorId: string,
  kind: ApprovalKind,
  summary: string,
  root = process.cwd(),
  link: ApprovalLink = {},
): Approval {
  const door = findDoor(doorId);
  const text = summary.trim();
  if (!text) throw new Error('Say what should be done');
  if (kind !== 'read' && kind !== 'write' && kind !== 'money') {
    throw new Error('Kind must be read, write, or money');
  }
  const item: Approval = {
    id: crypto.randomUUID(),
    door: door.id,
    kind,
    summary: text,
    status: kind === 'read' ? 'noted' : 'pending',
    sent: false,
    createdAt: new Date().toISOString(),
    caseId: link.caseId,
    episodeId: link.episodeId,
    role: link.role,
  };
  const items = loadApprovals(root);
  items.unshift(item);
  save(items, root);
  return item;
}

export function approve(id: string, root = process.cwd()): Approval {
  const items = loadApprovals(root);
  const item = items.find((entry) => entry.id === id);
  if (!item) throw new Error(`Approval not found: ${id}`);
  if (item.status !== 'pending') throw new Error(`This item is already ${item.status}`);
  item.status = 'approved';
  item.sent = false;
  item.decidedAt = new Date().toISOString();
  keepAnswer(item, root);
  save(items, root);
  return item;
}

function keepAnswer(item: Approval, root: string): void {
  if (!item.caseId || item.caseId.includes('/') || item.caseId.includes('..')) return;
  const dir = caseDir(root, item.caseId);
  if (!fs.existsSync(path.join(dir, 'project.json'))) return;
  fs.mkdirSync(path.join(dir, 'answers'), { recursive: true });
  const relative = 'answers/ответ.txt';
  fs.writeFileSync(path.join(dir, relative), [
    item.summary.trim(),
    '',
    `Подтверждено: ${item.decidedAt ?? ''}`,
    'Этот файл только в папке дела. В 1С, в код и в деньги ничего не отправлено.',
    '',
  ].join('\n'));
  item.localFile = relative;
}
