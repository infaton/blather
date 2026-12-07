import { BlatherPlugin } from '../../../plugins/index';
import { createCodeModeTool } from '../../../src/integrations/codemode';
import { blatherTools } from '../../../src/tools/blather-tools';

export const codeModePlugin: BlatherPlugin = {
  name: '@blather/plugin-code-mode',
  version: '1.0.0',
  description: 'Code Mode: single tool call for complex multi-step operations',
  dependencies: [
    '@blather/plugin-projects',
    '@blather/plugin-worlds',
    '@blather/plugin-memory',
    '@blather/plugin-brand',
    '@blather/plugin-cabinet',
  ],
  setup: async (mastra: any, config: any) => {
    const options = config.options || {};

    const codemodeTool = createCodeModeTool({
      mcpServers: {
        project: mastra.mcpServers?.project,
        world: mastra.mcpServers?.world,
        memory: mastra.mcpServers?.memory,
        cabinet: mastra.mcpServers?.cabinet,
        brand: mastra.mcpServers?.brand,
      },
      getMcpClients: async () => ({
        neo4j: mastra.mcpClients?.neo4j,
        graphiti: mastra.mcpClients?.graphiti,
      }),
      localTools: blatherTools,
    });

    mastra.tools = mastra.tools || {};
    mastra.tools.codemode = codemodeTool;
  },
};

export default codeModePlugin;