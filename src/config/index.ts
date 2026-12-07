import * as fs from 'fs';
import * as path from 'path';
import { BlatherConfigSchema, developmentDefaults, productionDefaults, type BlatherConfig } from './schema.js';

let currentPath: string[] = [];

function loadYamlConfig(configPath: string): Record<string, any> {
  if (!fs.existsSync(configPath)) return {};
  try { const content = fs.readFileSync(configPath, 'utf-8'); return parseYaml(content); }
  catch (e) { console.warn('[Config] Failed to parse ' + configPath + ': ' + e); return {}; }
}

function parseYaml(content: string): Record<string, any> {
  const result: Record<string, any> = {};
  let currentPath: string[] = [];
  for (const line of content.split('\n')) {
    const trimmed = line.trim(); if (!trimmed || trimmed.startsWith('#')) continue;
    const indentMatch = line.match(/^(\s*)/); const indent = indentMatch ? indentMatch[1].length : 0; const level = Math.floor(indent / 2);
    const keyValueMatch = trimmed.match(/^([^:]+):\s*(.*)$/); if (!keyValueMatch) continue;
    const [, key, value] = keyValueMatch; const cleanKey = key.trim();
    currentPath = currentPath.slice(0, level); currentPath.push(cleanKey);
    let parsedValue: any = value.trim();
    if (parsedValue.startsWith('"') && parsedValue.endsWith('"')) parsedValue = parsedValue.slice(1, -1);
    else if (parsedValue.startsWith("'") && parsedValue.endsWith("'")) parsedValue = parsedValue.slice(1, -1);
    else if (parsedValue === 'true') parsedValue = true;
    else if (parsedValue === 'false') parsedValue = false;
    else if (!isNaN(Number(parsedValue)) && parsedValue !== '') parsedValue = Number(parsedValue);
    setNestedValue(result, currentPath, parsedValue);
  }
  return result;
}

function setNestedValue(obj: Record<string, any>, path: string[], value: any): void {
  let current = obj;
  for (let i = 0; i < path.length - 1; i++) { const key = path[i]; if (!(key in current) || typeof current[key] !== 'object') current[key] = {}; current = current[key]; }
  current[path[path.length - 1]] = value;
}

function deepMerge(target: any, source: any): any {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) result[key] = deepMerge(target[key] || {}, source[key]);
    else result[key] = source[key];
  }
  return result;
}

function applyEnvOverrides(config: any, prefix = 'BLATHER_'): any {
  const result = { ...config };
  for (const [envKey, envValue] of Object.entries(process.env)) {
    if (!envKey.startsWith('BLATHER_')) continue;
    const configKey = envKey.slice('BLATHER_'.length).toLowerCase().replace(/_/g, '.');
    let parsedValue: any = envValue;
    if (envValue === 'true') parsedValue = true;
    else if (envValue === 'false') parsedValue = false;
    else if (!isNaN(Number(envValue)) && envValue !== '') parsedValue = Number(envValue);
    setNestedValue(result, configKey.split('.'), parsedValue);
  }
  return result;
}

export interface ConfigLoaderOptions { configPath?: string; envPrefix?: string; }

export function loadConfig(options: ConfigLoaderOptions = {}): BlatherConfig {
  const { configPath = '/etc/blather/config.yaml', envPrefix = 'BLATHER_' } = options;
  const isProduction = process.env.NODE_ENV === 'production';
  let config = { ...(process.env.NODE_ENV === 'production' ? productionDefaults : developmentDefaults) };
  const yamlConfig = loadYamlConfig(configPath);
  if (Object.keys(yamlConfig).length > 0) config = deepMerge(config, yamlConfig);
  config = applyEnvOverrides(config);
  const result = BlatherConfigSchema.safeParse(config);
  if (!result.success) { const errors = result.error.errors.map(e => e.path.join('.') + ': ' + e.message).join('\n'); throw new Error('Config validation failed:\n' + errors); }
  return result.data;
}

// Экспорт для использования в других модулях
export { BlatherConfigSchema, type BlatherConfig } from './schema.js';