import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface StoredEpisode {
  id: string;
  projectId: string;
  runId: string;
  replicaId: string;
  round: number;
  role: string;
  content: string;
  tokens: number;
  createdAt: string;
}

export function episodesFile(root = process.cwd()): string {
  return path.join(root, '.blather', 'episodes.json');
}

export function loadEpisodes(root = process.cwd()): StoredEpisode[] {
  const file = episodesFile(root);
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as StoredEpisode[];
  return Array.isArray(parsed) ? parsed : [];
}

export function rememberEpisode(
  input: Omit<StoredEpisode, 'id' | 'createdAt'>,
  root = process.cwd(),
): StoredEpisode {
  const episode: StoredEpisode = {
    ...input,
    content: input.content.trim(),
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  if (!episode.content) throw new Error('Episode text is empty');
  const episodes = loadEpisodes(root);
  episodes.unshift(episode);
  const file = episodesFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(episodes.slice(0, 500), null, 2));
  return episode;
}

export function searchEpisodes(query: string, root = process.cwd(), limit = 10): Array<{ episode: StoredEpisode; score: number }> {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 2);
  return loadEpisodes(root)
    .map((episode) => {
      const haystack = `${episode.role} ${episode.content}`.toLowerCase();
      const score = words.reduce((sum, word) => sum + (haystack.includes(word) ? 1 : 0), 0);
      return { episode, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function episodesForRun(runId: string, replicaId?: string, root = process.cwd()): StoredEpisode[] {
  return loadEpisodes(root).filter((episode) => {
    if (episode.runId !== runId) return false;
    if (replicaId && episode.replicaId !== replicaId) return false;
    return true;
  });
}
