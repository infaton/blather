import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { approve, askDoor, loadApprovals } from '../src/local/approval';
import { doorReport } from '../src/local/doors';
import { loadEpisodes, searchEpisodes } from '../src/local/memory';
import { createProject } from '../src/local/store';
import { runTalk } from '../src/local/talk';

const roots: string[] = [];

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blather-kit-'));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  delete process.env.BLATHER_DOOR_CHATMCP;
  delete process.env.BLATHER_DOOR_INDEVRA;
  delete process.env.BLATHER_DOOR_EVENTCODE;
});

describe('local kit', () => {
  it('asks the model once per role and keeps the answer', async () => {
    const root = tempRoot();
    const seen: string[] = [];
    const result = await runTalk({
      task: 'Черновик рабочего места: последние заказы поставщику',
      rounds: 1,
      replicas: 1,
      root,
      roles: [
        { name: 'Черновик', goal: 'Предложить' },
        { name: 'Проверка', goal: 'Проверить' },
      ],
      complete: async (messages) => {
        seen.push(messages.map((message) => message.content).join('\n'));
        return { text: `Ответ ${seen.length}. Ничего не записано.`, tokens: 7 };
      },
    });

    expect(result.replies).toHaveLength(2);
    expect(result.replies[1].content).toContain('Ничего не записано');
    expect(result.approval?.status).toBe('pending');
    expect(result.approval?.sent).toBe(false);
    expect(result.approval?.role).toBe('Проверка');
    expect(result.approval?.episodeId).toBe(result.replies[1].episodeId);
    expect(loadEpisodes(root)).toHaveLength(2);
    expect(searchEpisodes('записано', root)).toHaveLength(2);
    expect(seen[1]).toContain('Черновик');
  });

  it('refuses a talk large enough to stall the machine', async () => {
    const root = tempRoot();
    await expect(runTalk({
      task: 'Слишком много копий',
      replicas: 5,
      root,
      complete: async () => ({ text: 'не должно вызваться', tokens: 1 }),
    })).rejects.toThrow(/capped at 4/);
    expect(loadEpisodes(root)).toHaveLength(0);
  });

  it('keeps a write waiting and does not send it after yes', () => {
    const root = tempRoot();
    const pending = askDoor('eventcode', 'money', 'Оплатить час программиста', root);
    expect(pending.status).toBe('pending');
    expect(pending.sent).toBe(false);
    const decided = approve(pending.id, root);
    expect(decided.status).toBe('approved');
    expect(decided.sent).toBe(false);
    expect(decided.localFile).toBeUndefined();
    expect(loadApprovals(root)[0].sent).toBe(false);
  });

  it('keeps the confirmed answer as a file in the case folder', () => {
    const root = tempRoot();
    const project = createProject('Заказы', 'Последние заказы', root, 'Пять последних заказов');
    const pending = askDoor('chatmcp', 'write', 'Проверенный ответ по заказам', root, {
      caseId: project.id,
      role: 'Проверка',
    });
    const decided = approve(pending.id, root);
    expect(decided.sent).toBe(false);
    expect(decided.localFile).toBe('answers/ответ.txt');
    const text = fs.readFileSync(path.join(root, 'projects', project.id, decided.localFile ?? ''), 'utf8');
    expect(text).toContain('Проверенный ответ по заказам');
    expect(text).toContain('В 1С, в код и в деньги ничего не отправлено');
  });

  it('reads a door without pretending the folder was opened', () => {
    const root = tempRoot();
    process.env.BLATHER_DOOR_CHATMCP = root;
    process.env.BLATHER_DOOR_INDEVRA = path.join(root, 'missing-indevra');
    delete process.env.BLATHER_DOOR_EVENTCODE;
    const report = doorReport();
    expect(report.find((door) => door.id === 'chatmcp')?.present).toBe(true);
    expect(report.find((door) => door.id === 'indevra')?.present).toBe(false);
    expect(report.find((door) => door.id === 'eventcode')?.configured).toBe(false);
    const noted = askDoor('chatmcp', 'read', 'Показать, на месте ли дверь', root);
    expect(noted.status).toBe('noted');
    expect(noted.sent).toBe(false);
  });
});
