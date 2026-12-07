import { FastMCP } from '@prefecthq/fastmcp-ts/server';
import { z } from 'zod';
import { episodesForRun, loadEpisodes, rememberEpisode, searchEpisodes } from '../../local/memory';

export const memoryMcpServer = new FastMCP({
  name: 'blather-memory',
  version: '1.0.0',
});

memoryMcpServer.tool(
  {
    name: 'store-episode',
    description: 'Store an episode in memory (Neo4j/Graphiti)',
    input: z.object({
      projectId: z.string(),
      runId: z.string(),
      replicaId: z.string(),
      round: z.number(),
      role: z.string(),
      content: z.string(),
      tokens: z.number(),
      metadata: z.record(z.any()).optional(),
    }),
  },
  async (args: any) => {
    const episode = rememberEpisode({
      projectId: args.projectId,
      runId: args.runId,
      replicaId: args.replicaId,
      round: args.round,
      role: args.role,
      content: args.content,
      tokens: args.tokens,
    });
    return {
      episodeId: episode.id,
      stored: true,
      backend: 'local-file',
      timestamp: episode.createdAt,
    };
  }
);

memoryMcpServer.tool(
  {
    name: 'search-memory',
    description: 'Search memory for relevant episodes',
    input: z.object({
      projectId: z.string(),
      query: z.string(),
      limit: z.number().default(10),
      roles: z.array(z.string()).optional(),
      rounds: z.array(z.number()).optional(),
    }),
  },
  async (args: any) => {
    const found = searchEpisodes(args.query, process.cwd(), args.limit ?? 10)
      .filter((item) => !args.roles || args.roles.includes(item.episode.role))
      .filter((item) => !args.rounds || args.rounds.includes(item.episode.round));
    return {
      results: found.map((item) => ({
        episodeId: item.episode.id,
        role: item.episode.role,
        round: item.episode.round,
        content: item.episode.content,
        similarity: item.score,
        timestamp: item.episode.createdAt,
      })),
      backend: 'local-file',
      totalHits: found.length,
    };
  }
);

memoryMcpServer.tool(
  {
    name: 'get-conversation-graph',
    description: 'Get the conversation graph for a run/replica',
    input: z.object({
      runId: z.string(),
      replicaId: z.string(),
    }),
  },
  async (args: any) => {
    const episodes = episodesForRun(args.runId, args.replicaId);
    return {
      nodes: episodes.map((episode, index) => ({ id: index, label: episode.role, type: 'role', round: episode.round })),
      edges: episodes.slice(1).map((_, index) => ({ from: index, to: index + 1, type: 'responds_to', round: episodes[index + 1].round })),
      metadata: {
        runId: args.runId,
        replicaId: args.replicaId,
        totalNodes: episodes.length,
        totalEdges: Math.max(0, episodes.length - 1),
      },
    };
  }
);

memoryMcpServer.tool(
  {
    name: 'verify-memory-backend',
    description: 'Verify memory backend (Neo4j/Graphiti) is accessible',
    input: z.object({
      backend: z.enum(['neo4j', 'graphiti', 'both']).default('both'),
    }),
  },
  async () => {
    return {
      local: { status: 'on', episodes: loadEpisodes().length, file: '.blather/episodes.json' },
      neo4j: { status: 'off' },
      graphiti: { status: 'off' },
      checkedAt: new Date().toISOString(),
    };
  }
);

memoryMcpServer.tool(
  {
    name: 'compare-memory-backends',
    description: 'Compare two memory backends on same input',
    input: z.object({
      projectId: z.string(),
      runIdA: z.string(),
      runIdB: z.string(),
      replicaIdA: z.string(),
      replicaIdB: z.string(),
    }),
  },
  async (args: any) => {
    const runA = episodesForRun(args.runIdA, args.replicaIdA);
    const runB = episodesForRun(args.runIdB, args.replicaIdB);
    return {
      backendA: 'local-file',
      backendB: 'local-file',
      runA: { episodes: runA.length },
      runB: { episodes: runB.length },
      differences: { episodeCount: runB.length - runA.length },
      comparedAt: new Date().toISOString(),
    };
  }
);