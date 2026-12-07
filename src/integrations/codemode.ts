import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import type { FastMCP } from '@prefecthq/fastmcp-ts/server';
import { neo4jMcpClient } from '../mcp/clients/neo4j-client';
import { graphitiMcpClient } from '../mcp/clients/graphiti-client';

export interface Neo4jClientInterface {
  searchEpisodes(projectId: string, query: string, limit?: number): Promise<any[]>;
  getConversationGraph(runId: string, replicaId: string): Promise<any>;
  verifyConnection(): Promise<any>;
  runQuery(cypher: string, params?: any): Promise<any>;
}

export interface GraphitiClientInterface {
  addEpisode(episode: any): Promise<any>;
  searchEpisodes(projectId: string, query: string, limit?: number): Promise<any[]>;
  getConversationGraph(runId: string, replicaId: string): Promise<any>;
  compareGraphs(runIdA: string, replicaIdA: string, runIdB: string, replicaIdB: string): Promise<any>;
  verifyConnection(): Promise<any>;
}

export interface CodeModeConfig {
  mcpServers: Record<string, FastMCP>;
  getMcpClients: () => Promise<{
    neo4j: Neo4jClientInterface;
    graphiti: GraphitiClientInterface;
  }>;
  localTools: Record<string, any>;
}

function kebabToCamel(str: string): string {
  return str.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function extractMcpTools(server: FastMCP): Record<string, any> {
  const tools: Record<string, any> = {};
  try {
    // FastMCP stores tools in private _tools Map
    const serverTools = (server as any)._tools || new Map();
    for (const [name, tool] of serverTools.entries()) {
      const camelName = kebabToCamel(name);
      tools[camelName] = async (args: any) => {
        const result = await (tool as any).handler(args);
        return result?.content?.[0]?.text ?? JSON.stringify(result);
      };
    }
  } catch {}
  return tools;
}

export function createCodeModeTool({ mcpServers, getMcpClients, localTools }: CodeModeConfig) {
  const serverToolsNamespace: Record<string, any> = {};

  Object.entries(localTools).forEach(([name, tool]) => {
    if (tool && typeof tool.execute === 'function') {
      serverToolsNamespace[name] = async (args: any) => tool.execute(args);
    } else {
      serverToolsNamespace[name] = tool;
    }
  });

  Object.entries(mcpServers).forEach(([serverName, server]) => {
    const extractedTools = extractMcpTools(server);
    Object.entries(extractedTools).forEach(([toolName, tool]) => {
      serverToolsNamespace[`${serverName}.${toolName}`] = tool;
    });
    
    // Also expose the server as an object with camelCase methods
    const serverObject: Record<string, any> = {};
    Object.entries(extractedTools).forEach(([toolName, tool]) => {
      serverObject[toolName] = extractedTools[toolName];
    });
    serverToolsNamespace[serverName] = serverObject;
  });

  return createTool({
    id: 'codemode',
    description: 'Code Mode: Execute TypeScript code with access to all BLATHER MCP tools, clients, and local tools. Write code that orchestrates multiple operations in one sandboxed execution.',
    inputSchema: z.object({
      code: z.string().describe('TypeScript code to execute. Available: blather.tools.<server>.<tool>(args), blather.tools.<client>.<method>(args), blather.tools.<localTool>(args). Return JSON.'),
      input: z.any().optional().describe('Input data passed to the code as $input'),
    }),
    execute: async ({ code, input }) => {
      // Get live connected MCP clients at execution time
      const mcpClients = await getMcpClients();

      const toolsNamespace: Record<string, any> = { ...serverToolsNamespace };

      // Neo4j client methods
      toolsNamespace['neo4j.searchEpisodes'] = async (projectId: string, query: string, limit?: number) => mcpClients.neo4j.searchEpisodes(projectId, query, limit);
      toolsNamespace['neo4j.getConversationGraph'] = async (runId: string, replicaId: string) => mcpClients.neo4j.getConversationGraph(runId, replicaId);
      toolsNamespace['neo4j.verifyConnection'] = async () => mcpClients.neo4j.verifyConnection();
      toolsNamespace['neo4j.runQuery'] = async (cypher: string, params?: any) => mcpClients.neo4j.runQuery(cypher, params);

      // Neo4j client - expose both as object and individual methods
      toolsNamespace['neo4j'] = {
        searchEpisodes: async (projectId: string, query: string, limit?: number) => mcpClients.neo4j.searchEpisodes(projectId, query, limit),
        getConversationGraph: async (runId: string, replicaId: string) => mcpClients.neo4j.getConversationGraph(runId, replicaId),
        verifyConnection: async () => mcpClients.neo4j.verifyConnection(),
        runQuery: async (cypher: string, params?: any) => mcpClients.neo4j.runQuery(cypher, params),
      };
      toolsNamespace['neo4j.searchEpisodes'] = async (projectId: string, query: string, limit?: number) => mcpClients.neo4j.searchEpisodes(projectId, query, limit);
      toolsNamespace['neo4j.getConversationGraph'] = async (runId: string, replicaId: string) => mcpClients.neo4j.getConversationGraph(runId, replicaId);
      toolsNamespace['neo4j.verifyConnection'] = async () => mcpClients.neo4j.verifyConnection();
      toolsNamespace['neo4j.runQuery'] = async (cypher: string, params?: any) => mcpClients.neo4j.runQuery(cypher, params);

      // Graphiti client - expose both as object and individual methods
      toolsNamespace['graphiti'] = {
        addEpisode: async (episode: any) => mcpClients.graphiti.addEpisode(episode),
        searchEpisodes: async (projectId: string, query: string, limit?: number) => mcpClients.graphiti.searchEpisodes(projectId, query, limit),
        getConversationGraph: async (runId: string, replicaId: string) => mcpClients.graphiti.getConversationGraph(runId, replicaId),
        compareGraphs: async (runIdA: string, replicaIdA: string, runIdB: string, replicaIdB: string) => mcpClients.graphiti.compareGraphs(runIdA, replicaIdA, runIdB, replicaIdB),
        verifyConnection: async () => mcpClients.graphiti.verifyConnection(),
      };
      toolsNamespace['graphiti.addEpisode'] = async (episode: any) => mcpClients.graphiti.addEpisode(episode);
      toolsNamespace['graphiti.searchEpisodes'] = async (projectId: string, query: string, limit?: number) => mcpClients.graphiti.searchEpisodes(projectId, query, limit);
      toolsNamespace['graphiti.getConversationGraph'] = async (runId: string, replicaId: string) => mcpClients.graphiti.getConversationGraph(runId, replicaId);
      toolsNamespace['graphiti.compareGraphs'] = async (runIdA: string, replicaIdA: string, runIdB: string, replicaIdB: string) => mcpClients.graphiti.compareGraphs(runIdA, replicaIdA, runIdB, replicaIdB);
      toolsNamespace['graphiti.verifyConnection'] = async () => mcpClients.graphiti.verifyConnection();

      const { VM } = await import('vm2');
      const vm = new VM({
        timeout: 60000,
        sandbox: {
          blather: { tools: toolsNamespace },
          $input: input,
          console: { log: (...args: any[]) => console.log('[blather-codemode]', ...args) },
          JSON,
          Promise,
          setTimeout,
          clearTimeout,
        },
      });

      const wrappedCode = `
        (async () => {
          ${code}
        })()
      `;

      try {
        const result = await vm.run(wrappedCode);
        return result;
      } catch (error: any) {
        return { error: error.message, stack: error.stack };
      }
    },
  });
}