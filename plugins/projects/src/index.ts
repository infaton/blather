import { BlatherPlugin } from '../../../plugins/index';
import { projectAgent } from '../../../src/agents/project-agent';
import { projectCreationWorkflow } from '../../../src/workflows/project-creation';
import { projectMcpServer } from '../../../src/mcp/servers/project-mcp';

export const projectsPlugin: BlatherPlugin = {
  name: '@blather/plugin-projects',
  version: '1.0.0',
  description: 'Project management: create, version, materials, queue',
  dependencies: [],
  setup: async () => {
    // Initialization if needed
  },
  agents: {
    projectAgent,
  },
  workflows: {
    projectCreation: projectCreationWorkflow,
  },
  mcpServers: {
    project: projectMcpServer,
  },
};

export default projectsPlugin;