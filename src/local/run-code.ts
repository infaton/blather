import { createCodeModeTool } from '../integrations/codemode';
import { blatherTools } from '../tools/blather-tools';

export async function runCodeMode(code: string): Promise<unknown> {
  const { mastra } = await import('../mastra');
  const runtime = mastra as {
    mcpServers?: Record<string, never>;
    mcpClients?: Record<string, never>;
  };
  const tool = createCodeModeTool({
    mcpServers: {
      project: runtime.mcpServers?.project as never,
      world: runtime.mcpServers?.world as never,
      memory: runtime.mcpServers?.memory as never,
      cabinet: runtime.mcpServers?.cabinet as never,
      brand: runtime.mcpServers?.brand as never,
    },
    getMcpClients: async () => ({
      neo4j: runtime.mcpClients?.neo4j as never,
      graphiti: runtime.mcpClients?.graphiti as never,
    }),
    localTools: blatherTools,
  });
  if (!tool.execute) throw new Error('Code Mode tool is not ready');
  return tool.execute({ code });
}
