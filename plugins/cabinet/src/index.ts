import { BlatherPlugin } from '../../../plugins/index';
import { cabinetMcpServer } from '../../../src/mcp/servers/cabinet-mcp';

export const cabinetPlugin: BlatherPlugin = {
  name: '@blather/plugin-cabinet',
  version: '1.0.0',
  description: 'Cabinet: cases, runs, comparison, export',
  dependencies: ['@blather/plugin-projects', '@blather/plugin-worlds', '@blather/plugin-memory'],
  setup: async () => {},
  mcpServers: {
    cabinet: cabinetMcpServer,
  },
};

export default cabinetPlugin;