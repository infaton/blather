import { Mastra } from '@mastra/core';
import { LibSQLStore } from '@mastra/libsql';
import { projectMcpServer } from './mcp/servers/project-mcp';
import { worldMcpServer } from './mcp/servers/world-mcp';
import { memoryMcpServer } from './mcp/servers/memory-mcp';
import { cabinetMcpServer } from './mcp/servers/cabinet-mcp';
import { brandMcpServer } from './mcp/servers/brand-mcp';
import { neo4jMcpClient } from './mcp/clients/neo4j-client';
import { graphitiMcpClient } from './mcp/clients/graphiti-client';
import { createCodeModeTool } from './integrations/codemode';
import { blatherTools } from './tools/blather-tools';
import { projectAgent } from './agents/project-agent';
import { worldAgent } from './agents/world-agent';
import { memoryAgent } from './agents/memory-agent';
import { loginAgent } from './agents/login-agent';
import { projectCreationWorkflow } from './workflows/project-creation';
import { worldRunWorkflow } from './workflows/world-run';
import { comparisonWorkflow } from './workflows/comparison';
import { loginWorkflow } from './workflows/login-flow';
import { loadConfig } from './config';

// Load configuration from config module (YAML + env overrides)
const config = loadConfig();

const PROJECT_ROOT = config.paths.projectRoot;
const OBSIDIAN_ROOT = config.paths.obsidianRoot;

const storage = new LibSQLStore({
  url: config.database.url,
  id: config.database.id,
} as any);

// Lazy initialization of MCP clients
let mcpClientsInitialized = false;

async function getMcpClients(): Promise<{
  neo4j: typeof neo4jMcpClient;
  graphiti: typeof graphitiMcpClient;
}> {
  if (!mcpClientsInitialized) {
    await Promise.all([
      neo4jMcpClient.connect().catch(() => {}),
      graphitiMcpClient.connect().catch(() => {}),
    ]);
    mcpClientsInitialized = true;
  }
  return { neo4j: neo4jMcpClient, graphiti: graphitiMcpClient };
}

export const mastra = new Mastra({
  agents: {
    projectAgent,
    worldAgent,
    memoryAgent,
    loginAgent,
  },

  workflows: {
    projectCreation: projectCreationWorkflow,
    worldRun: worldRunWorkflow,
    comparison: comparisonWorkflow,
    loginFlow: loginWorkflow,
  },

  tools: {
    ...blatherTools,
    codemode: createCodeModeTool({
      mcpServers: {
        project: projectMcpServer,
        world: worldMcpServer,
        memory: memoryMcpServer,
        cabinet: cabinetMcpServer,
        brand: brandMcpServer,
      },
      getMcpClients,
      localTools: {
        ...blatherTools,
      },
    }),
  },

  storage,
});

// Export config for use in tools/integrations
export { config };