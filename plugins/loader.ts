import { Mastra } from '@mastra/core';
import { BlatherPlugin, BlatherPluginRegistry, BlatherPluginConfig, createPluginRegistry, loadPlugins } from './index';
import { projectsPlugin } from './projects/src';
import { worldsPlugin } from './worlds/src';
import { memoryPlugin } from './memory/src';
import { codeModePlugin } from './code-mode/src';
import { brandPlugin } from './brand/src';
import { cabinetPlugin } from './cabinet/src';
import { loginPlugin } from './login/src';

const BUILTIN_PLUGINS: BlatherPlugin[] = [
  projectsPlugin,
  worldsPlugin,
  memoryPlugin,
  codeModePlugin,
  brandPlugin,
  cabinetPlugin,
  loginPlugin,
];

export interface PluginLoaderOptions {
  config: {
    plugins?: Array<{
      name: string;
      enabled?: boolean;
      options?: Record<string, any>;
      path?: string; // For external plugins
    }>;
  };
  mastra: Mastra;
}

export async function loadAllPlugins(options: PluginLoaderOptions): Promise<BlatherPluginRegistry> {
  const { config, mastra } = options;
  const registry = createPluginRegistry();

  // Register builtin plugins
  for (const plugin of BUILTIN_PLUGINS) {
    registry.register(plugin);
  }

  // Register external plugins from config
  if (config.plugins) {
    for (const pluginConfig of config.plugins) {
      if (pluginConfig.path) {
        try {
          const module = await import(pluginConfig.path);
          const plugin = module.default || module;
          if (plugin && plugin.name && plugin.setup) {
            registry.register(plugin as BlatherPlugin);
          }
        } catch (e) {
          console.warn(`Failed to load external plugin ${pluginConfig.name}:`, e);
        }
      }
    }
  }

  // Build plugin configs from config
  const pluginConfigs: Record<string, BlatherPluginConfig> = {};
  if (config.plugins) {
    for (const pc of config.plugins) {
      pluginConfigs[pc.name] = {
        enabled: pc.enabled !== false,
        options: pc.options,
      };
    }
  }

  // Enable all builtin plugins by default if not explicitly configured
  for (const plugin of BUILTIN_PLUGINS) {
    if (!(plugin.name in pluginConfigs)) {
      pluginConfigs[plugin.name] = { enabled: true };
    }
  }

  // Load plugins in dependency order
  await loadPlugins(mastra, registry, pluginConfigs);

  return registry;
}

export { BUILTIN_PLUGINS };