import crypto from 'crypto';
import { askDoor, type Approval } from './approval';
import { completeChat, type ChatMessage } from './model';
import { rememberEpisode } from './memory';
import { addNotebookEpisode, createWorld, setWorldStatus } from './store';

export interface TalkRole {
  name: string;
  goal: string;
}

export interface TalkReply {
  replica: number;
  round: number;
  role: string;
  content: string;
  tokens: number;
  episodeId: string;
}

export type Completer = (messages: ChatMessage[]) => Promise<{ text: string; tokens: number }>;

const DEFAULT_ROLES: TalkRole[] = [
  { name: 'Черновик', goal: 'Предложить ответ по делу клиента. Ничего не записывать во внешние системы.' },
  { name: 'Проверка', goal: 'Найти слабое место черновика и сказать, какое действие должен подтвердить человек.' },
];

export function parseRoles(value: string): TalkRole[] {
  return value.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const splitAt = part.indexOf(':');
    if (splitAt === -1) return { name: part, goal: 'Ответить по делу. Ничего не записывать.' };
    return { name: part.slice(0, splitAt).trim(), goal: part.slice(splitAt + 1).trim() };
  }).filter((role) => role.name);
}

function bounded(value: number | undefined, fallback: number, max: number, label: string): number {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number) || number < 1) throw new Error(`${label} must be at least 1`);
  if (number > max) throw new Error(`${label} is capped at ${max} so one click cannot stall the machine`);
  return Math.floor(number);
}

export async function runTalk(input: {
  task: string;
  name?: string;
  caseId?: string;
  roles?: TalkRole[];
  rounds?: number;
  replicas?: number;
  root?: string;
  complete?: Completer;
}): Promise<{ worldId: string; runId: string; replies: TalkReply[]; approval: Approval | null }> {
  const task = input.task.trim();
  if (!task) throw new Error('The client task is empty');
  const root = input.root ?? process.cwd();
  const roles = input.roles?.length ? input.roles : DEFAULT_ROLES;
  if (roles.length > 6) throw new Error('Roles are capped at 6 for one talk');
  const rounds = bounded(input.rounds, 1, 10, 'Rounds');
  const replicas = bounded(input.replicas, 1, 4, 'Replicas');
  const complete = input.complete ?? ((messages) => completeChat(messages, { maxTokens: 700, timeoutMs: 120000 }));
  const caseId = input.caseId?.trim() || '';
  const world = createWorld(input.name?.trim() || task.slice(0, 80), caseId, replicas, rounds, root);
  const runId = crypto.randomUUID();
  const replies: TalkReply[] = [];
  const said: string[] = [];

  try {
    for (let replica = 1; replica <= replicas; replica += 1) {
      for (let round = 1; round <= rounds; round += 1) {
        for (const role of roles) {
          const messages: ChatMessage[] = [
            {
              role: 'system',
              content: `Ты роль «${role.name}». Задача: ${role.goal}. Сразу напиши короткий ответ по-русски, не больше шести предложений. Не повторяй эту инструкцию и не рассуждай по-английски. Не выдумывай запись в 1С, оплату и чужие факты.`,
            },
            {
              role: 'user',
              content: `Дело клиента:\n${task}\n\nУже сказано:\n${said.join('\n') || 'пока ничего'}`,
            },
          ];
          const answer = await complete(messages);
          const episode = rememberEpisode({
            projectId: caseId || world.project || 'local',
            runId,
            replicaId: `replica-${replica}`,
            round,
            role: role.name,
            content: answer.text,
            tokens: answer.tokens,
          }, root);
          addNotebookEpisode(`${role.name}: ${answer.text.slice(0, 140)}`, root);
          said.push(`${role.name}: ${answer.text}`);
          replies.push({
            replica,
            round,
            role: role.name,
            content: answer.text,
            tokens: answer.tokens,
            episodeId: episode.id,
          });
        }
      }
    }
  } catch (error) {
    setWorldStatus(world.id, 'Failed', root);
    throw error;
  }

  setWorldStatus(world.id, 'Answered', root);
  let check: TalkReply | undefined;
  for (let index = replies.length - 1; index >= 0; index -= 1) {
    if (replies[index].role === 'Проверка') {
      check = replies[index];
      break;
    }
  }
  const approval = check
    ? askDoor('chatmcp', 'write', check.content, root, {
      caseId: caseId || undefined,
      episodeId: check.episodeId,
      role: check.role,
    })
    : null;
  return { worldId: world.id, runId, replies, approval };
}
