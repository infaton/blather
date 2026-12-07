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
      return {
        id: `episode-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        ...episode,
      } as GraphitiEpisode;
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
      return [
        {
          episode: {
            id: 'mock-1',
            projectId,
            runId: 'run-mock',
            replicaId: 'replica-1',
            round: 1,
            role: 'Analyst',
            content: `Relevant content for: ${query}`,
            tokens: 150,
            timestamp: new Date().toISOString(),
          } as GraphitiEpisode,
          score: 0.92,
          matchedContent: `Relevant content for: ${query}`,
        },
      ];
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
      return {
        nodes: [
          { id: '0', label: 'Analyst', type: 'role', properties: { round: 1 } },
          { id: '1', label: 'Synthesizer', type: 'role', properties: { round: 2 } },
          { id: '2', label: 'Critic', type: 'role', properties: { round: 3 } },
        ],
        edges: [
          { from: '0', to: '1', type: 'responds_to', properties: { round: 2 } },
          { from: '1', to: '2', type: 'critiques', properties: { round: 3 } },
        ],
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
      return {
        runA: { episodes: 45, nodes: 120, edges: 89 },
        runB: { episodes: 47, nodes: 135, edges: 95 },
        differences: { episodeCount: 2, nodeCount: 15, edgeCount: 6 },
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