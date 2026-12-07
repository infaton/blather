import { episodesForRun, rememberEpisode, searchEpisodes } from '../../local/memory';

export interface GraphitiEpisode {
  id: string;
  projectId: string;
  runId: string;
  replicaId: string;
  round: number;
  role: string;
  content: string;
  tokens: number;
  timestamp: string;
  metadata?: Record<string, any>;
}

export interface GraphitiSearchResult {
  episode: GraphitiEpisode;
  score: number;
  matchedContent: string;
}

export interface GraphitiGraph {
  nodes: Array<{ id: string; label: string; type: string; properties: Record<string, any> }>;
  edges: Array<{ from: string; to: string; type: string; properties: Record<string, any> }>;
}

export class GraphitiMcpClient {
  private baseUrl: string;
  private apiKey: string | null = null;
  private connected = false;

  constructor(baseUrl?: string, apiKey?: string) {
    this.baseUrl = baseUrl || process.env.GRAPHITI_URL || 'http://localhost:8000';
    this.apiKey = apiKey || process.env.GRAPHITI_API_KEY || null;
  }

  async connect(baseUrl?: string, apiKey?: string): Promise<void> {
    if (baseUrl) this.baseUrl = baseUrl;
    if (apiKey) this.apiKey = apiKey;
    try {
      const response = await fetch(`${this.baseUrl}/health`, {
        headers: this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {},
      });
      if (response.ok) {
        this.connected = true;
      }
    } catch {
      this.connected = false;
    }
  }

  async addEpisode(episode: Omit<GraphitiEpisode, 'id'>): Promise<GraphitiEpisode> {
    if (!this.connected) {
      const stored = rememberEpisode({
        projectId: episode.projectId,
        runId: episode.runId,
        replicaId: episode.replicaId,
        round: episode.round,
        role: episode.role,
        content: episode.content,
        tokens: episode.tokens,
      });
      return { ...episode, id: stored.id, timestamp: stored.createdAt };
    }

    const response = await fetch(`${this.baseUrl}/episodes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify(episode),
    });

    if (!response.ok) {
      throw new Error(`Graphiti API error: ${response.statusText}`);
    }

    return response.json() as Promise<GraphitiEpisode>;
  }

  async searchEpisodes(projectId: string, query: string, limit = 10): Promise<GraphitiSearchResult[]> {
    if (!this.connected) {
      return searchEpisodes(query).slice(0, limit).map((item) => ({
        episode: {
          id: item.episode.id,
          projectId: item.episode.projectId,
          runId: item.episode.runId,
          replicaId: item.episode.replicaId,
          round: item.episode.round,
          role: item.episode.role,
          content: item.episode.content,
          tokens: item.episode.tokens,
          timestamp: item.episode.createdAt,
        },
        score: item.score,
        matchedContent: item.episode.content,
      }));
    }

    const response = await fetch(`${this.baseUrl}/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify({ projectId, query, limit }),
    });

    if (!response.ok) {
      throw new Error(`Graphiti search error: ${response.statusText}`);
    }

    return response.json() as Promise<GraphitiSearchResult[]>;
  }

  async getConversationGraph(runId: string, replicaId: string): Promise<GraphitiGraph> {
    if (!this.connected) {
      const episodes = episodesForRun(runId, replicaId);
      return {
        nodes: episodes.map((episode, index) => ({
          id: String(index),
          label: episode.role,
          type: 'role',
          properties: { round: episode.round },
        })),
        edges: episodes.slice(1).map((_, index) => ({
          from: String(index),
          to: String(index + 1),
          type: 'responds_to',
          properties: { round: episodes[index + 1].round },
        })),
      };
    }

    const response = await fetch(`${this.baseUrl}/graph/${runId}/${replicaId}`, {
      headers: this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {},
    });

    if (!response.ok) {
      throw new Error(`Graphiti graph error: ${response.statusText}`);
    }

    return response.json() as Promise<GraphitiGraph>;
  }

  async compareGraphs(runIdA: string, replicaIdA: string, runIdB: string, replicaIdB: string): Promise<any> {
    if (!this.connected) {
      const runA = episodesForRun(runIdA, replicaIdA).length;
      const runB = episodesForRun(runIdB, replicaIdB).length;
      return {
        runA: { episodes: runA },
        runB: { episodes: runB },
        differences: { episodeCount: runB - runA },
      };
    }

    const response = await fetch(`${this.baseUrl}/compare`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {}),
      },
      body: JSON.stringify({ runIdA, replicaIdA, runIdB, replicaIdB }),
    });

    if (!response.ok) {
      throw new Error(`Graphiti compare error: ${response.statusText}`);
    }

    return response.json();
  }

  async verifyConnection(): Promise<{ status: string; version?: string; error?: string }> {
    if (!this.connected) return { status: 'not_connected' };
    
    try {
      const response = await fetch(`${this.baseUrl}/health`, {
        headers: this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {},
      });
      if (response.ok) {
        const data = await response.json() as any;
        return { status: 'connected', version: data.version };
      }
      return { status: 'error', error: `HTTP ${response.status}` };
    } catch (e: any) {
      return { status: 'error', error: e.message };
    }
  }

  isConnected(): boolean {
    return this.connected;
  }
}

export const graphitiMcpClient = new GraphitiMcpClient();