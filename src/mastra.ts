import fs from 'fs';
import path from 'path';
import { Mastra } from '@mastra/core';
import { LibSQLStore } from '@mastra/libsql';
import { blatherTools } from './tools/blather-tools';
import { loadConfig } from './config';
import { loadAllPlugins } from '../plugins/loader';

// Load configuration from config module (YAML + env overrides)
const config = loadConfig();

if (config.database.url.startsWith('file:')) {
  fs.mkdirSync(path.dirname(config.database.url.slice('file:'.length)), { recursive: true });
}

const storage = new LibSQLStore({
  url: config.database.url,
  id: config.database.id,
} as any);

// Create base Mastra instance
export const mastra = new Mastra({
  tools: {
    ...blatherTools,
  },
  storage,
});

// Load plugins asynchronously and export the readiness promise
export const mastraReady = loadAllPlugins({
  config: { plugins: config.plugins },
  mastra,
});

mastraReady.then((registry: any) => {
  console.log('[Blather] Loaded plugins:', Array.from(registry.plugins.keys()).join(', '));
}).catch((err: any) => {
  console.error('[Blather] Failed to load plugins:', err);
});

// Export config for use in tools/integrations
export { config };
