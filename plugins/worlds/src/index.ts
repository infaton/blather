import { BlatherPlugin } from '../../../plugins/index';
import { worldAgent } from '../../../src/agents/world-agent';
import { worldRunWorkflow } from '../../../src/workflows/world-run';
import { worldMcpServer } from '../../../src/mcp/servers/world-mcp';

export const worldsPlugin: BlatherPlugin = {
  name: '@blather/plugin-worlds',
  version: '1.0.0',
  description: 'World runs: replicas, rounds, export HTML',
  dependencies: ['@blather/plugin-projects'],
  setup: async () => {},
  agents: {
    worldAgent,
  },
  workflows: {
    worldRun: worldRunWorkflow,
  },
  mcpServers: {
    world: worldMcpServer,
  },
};

export default worldsPlugin;