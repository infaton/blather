import { BlatherPlugin } from '../../../plugins/index';
import { brandMcpServer } from '../../../src/mcp/servers/brand-mcp';

export const brandPlugin: BlatherPlugin = {
  name: '@blather/plugin-brand',
  version: '1.0.0',
  description: 'Brand: logo, config, report header generation',
  dependencies: [],
  setup: async () => {},
  mcpServers: {
    brand: brandMcpServer,
  },
};

export default brandPlugin;