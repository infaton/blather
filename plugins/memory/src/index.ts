import { BlatherPlugin } from '../../../plugins/index';
import { memoryAgent } from '../../../src/agents/memory-agent';
import { comparisonWorkflow } from '../../../src/workflows/comparison';
import { memoryMcpServer } from '../../../src/mcp/servers/memory-mcp';
import { neo4jMcpClient } from '../../../src/mcp/clients/neo4j-client';
import { graphitiMcpClient } from '../../../src/mcp/clients/graphiti-client';

export const memoryPlugin: BlatherPlugin = {
  name: '@blather/plugin-memory',
  version: '1.0.0',
  description: 'Memory: Neo4j, Graphiti, episodic storage, comparison',
  dependencies: ['@blather/plugin-projects'],
  setup: async () => {},
  agents: {
    memoryAgent,
  },
  workflows: {
    comparison: comparisonWorkflow,
  },
  mcpServers: {
    memory: memoryMcpServer,
  },
  mcpClients: {
    neo4j: neo4jMcpClient,
    graphiti: graphitiMcpClient,
  },
};

export default memoryPlugin;