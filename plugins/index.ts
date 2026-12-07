import { Mastra } from '@mastra/core';

export type Tool = any;
export type Agent = any;
export type Workflow = any;
export type McpClient = any;
export type McpServerType = any;

export interface BlatherPlugin {
  name: string;
  version: string;
  description?: string;
  dependencies?: string[];
  setup(mastra: Mastra, config: BlatherPluginConfig): void | Promise<void>;
  tools?: Record<string, Tool>;
  agents?: Record<string, Agent>;
  workflows?: Record<string, Workflow>;
  mcpServers?: Record<string, McpServerType>;
  mcpClients?: Record<string, McpClient>;
}

export interface BlatherPluginConfig {
  enabled: boolean;
  options?: Record<string, any>;
}

export interface BlatherPluginRegistry {
  plugins: Map<string, BlatherPlugin>;
  register(plugin: BlatherPlugin): void;
  unregister(name: string): void;
  get(name: string): BlatherPlugin | undefined;
  getAll(): BlatherPlugin[];
  resolveDependencies(pluginName: string): string[];
}

export function createPluginRegistry(): BlatherPluginRegistry {
  const plugins = new Map<string, BlatherPlugin>();

  return {
    plugins,
    register(plugin: BlatherPlugin) {
      if (plugins.has(plugin.name)) {
        throw new Error(`Plugin ${plugin.name} already registered`);
      }
      plugins.set(plugin.name, plugin);
    },
    unregister(name: string) {
      plugins.delete(name);
    },
    get(name: string) {
      return plugins.get(name);
    },
    getAll() {
      return Array.from(plugins.values());
    },
    resolveDependencies(pluginName: string): string[] {
      const plugin = plugins.get(pluginName);
      if (!plugin) return [];
      return plugin.dependencies || [];
    },
  };
}

export async function loadPlugins(
  mastra: Mastra,
  registry: BlatherPluginRegistry,
  pluginConfigs: Record<string, BlatherPluginConfig>
): Promise<void> {
  const sorted = topologicalSort(registry.getAll(), (p) => p.dependencies || []);

  for (const plugin of sorted) {
    const config = pluginConfigs[plugin.name] || { enabled: true };
    if (!config.enabled) continue;

    const deps = registry.resolveDependencies(plugin.name);
    for (const dep of deps) {
      const depConfig = pluginConfigs[dep] || { enabled: true };
      if (!depConfig.enabled) {
        throw new Error(`Plugin ${plugin.name} requires ${dep} but it's disabled`);
      }
    }

    await plugin.setup(mastra, config);

    if (plugin.tools) {
      for (const [name, tool] of Object.entries(plugin.tools)) {
        (mastra as any).tools = (mastra as any).tools || {};
        (mastra as any).tools[name] = tool;
      }
    }
    if (plugin.agents) {
      for (const [name, agent] of Object.entries(plugin.agents)) {
        (mastra as any).agents = (mastra as any).agents || {};
        (mastra as any).agents[name] = agent;
      }
    }
    if (plugin.workflows) {
      for (const [name, workflow] of Object.entries(plugin.workflows)) {
        (mastra as any).workflows = (mastra as any).workflows || {};
        (mastra as any).workflows[name] = workflow;
      }
    }
    if (plugin.mcpServers) {
      for (const [name, server] of Object.entries(plugin.mcpServers)) {
        (mastra as any).mcpServers = (mastra as any).mcpServers || {};
        (mastra as any).mcpServers[name] = server;
      }
    }
    if (plugin.mcpClients) {
      for (const [name, client] of Object.entries(plugin.mcpClients)) {
        (mastra as any).mcpClients = (mastra as any).mcpClients || {};
        (mastra as any).mcpClients[name] = client;
      }
    }
  }
}

function topologicalSort<T>(items: T[], getDeps: (item: T) => string[]): T[] {
  const map = new Map<string, T>();
  items.forEach((item, i) => map.set((item as any).name || `item-${i}`, item));

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const result: T[] = [];

  function visit(name: string) {
    if (visited.has(name)) return;
    if (visiting.has(name)) throw new Error(`Circular dependency: ${name}`);
    visiting.add(name);

    const item = map.get(name);
    if (item) {
      for (const dep of getDeps(item)) {
        visit(dep);
      }
    }

    visiting.delete(name);
    visited.add(name);
    if (item) result.push(item);
  }

  for (const name of map.keys()) {
    visit(name);
  }

  return result;
}