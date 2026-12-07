import { Driver } from 'neo4j-driver';

export interface Neo4jRecord {
  get(key: string): any;
  has(key: string): boolean;
  keys: string[];
  toObject(): Record<string, any>;
}

export interface Neo4jResult {
  records: Array<{ get(key: string): any; toObject(): Record<string, any> }>;
}

export class Neo4jMcpClient {
  private driver: Driver | null = null;
  private connected = false;

  async connect(uri?: string, username?: string, password?: string): Promise<void> {
    if (this.connected && this.driver) return;

    // Use environment variables as defaults if not provided
    const connectionUri = uri || process.env.NEO4J_URI || 'bolt://localhost:7687';
    const connectionUsername = username || process.env.NEO4J_USERNAME || 'neo4j';
    const connectionPassword = password || process.env.NEO4J_PASSWORD || 'password';

    const neo4j = await import('neo4j-driver');
    this.driver = neo4j.default.driver(connectionUri, neo4j.default.auth.basic(connectionUsername, connectionPassword));
    
    const session = this.driver.session();
    try {
      await session.run('RETURN 1');
      this.connected = true;
    } finally {
      await session.close();
    }
  }

  async runQuery(cypher: string, params: Record<string, any> = {}): Promise<Record<string, any>[]> {
    if (!this.driver) throw new Error('Neo4j client not connected');
    
    const session = this.driver.session();
    try {
      const result = await session.run(cypher, params);
      return result.records.map((record: any) => record.toObject ? record.toObject() : record);
    } finally {
      await session.close();
    }
  }

  async runWriteQuery(cypher: string, params: Record<string, any> = {}): Promise<any> {
    if (!this.driver) throw new Error('Neo4j client not connected');
    
    const session = this.driver.session();
    try {
      const result = await session.executeWrite(tx => tx.run(cypher, params));
      return result;
    } finally {
      await session.close();
    }
  }

  async searchEpisodes(projectId: string, query: string, limit = 10): Promise<any[]> {
    const cypher = `
      MATCH (e:Episode {projectId: $projectId})
      WHERE e.content CONTAINS $query
      RETURN e
      ORDER BY e.timestamp DESC
      LIMIT $limit
    `;
    return this.runQuery(cypher, { projectId, query, limit });
  }

  async getConversationGraph(runId: string, replicaId: string): Promise<any> {
    const cypher = `
      MATCH (n:Node {runId: $runId, replicaId: $replicaId})
      OPTIONAL MATCH (n)-[r]->(m)
      RETURN n, r, m
    `;
    return this.runQuery(cypher, { runId, replicaId });
  }

  async verifyConnection(): Promise<{ status: string; version?: string; database?: string; error?: string }> {
    if (!this.driver) return { status: 'not_connected' };
    
    try {
      const session = this.driver.session();
      const result = await session.run('CALL dbms.components() YIELD name, versions, edition RETURN name, versions, edition');
      await session.close();
      
      const record = result.records[0];
      return {
        status: 'connected',
        version: record.get('versions')?.[0],
        database: record.get('edition'),
      };
    } catch (e: any) {
      return { status: 'error', error: e.message };
    }
  }

  async disconnect(): Promise<void> {
    if (this.driver) {
      await this.driver.close();
      this.driver = null;
      this.connected = false;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }
}

export const neo4jMcpClient = new Neo4jMcpClient();