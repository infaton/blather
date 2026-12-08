import * as fs from 'fs';
import { parse } from 'yaml';
import { BlatherConfigSchema, developmentDefaults, productionDefaults, type BlatherConfig } from './schema.js';

const ENV_KEY_MAP: Record<string, string> = {
  BLATHER_APP_NAME: 'app.name',
  BLATHER_APP_VERSION: 'app.version',
  BLATHER_APP_ENV: 'app.env',
  BLATHER_APP_PORT: 'app.port',
  BLATHER_APP_HOST: 'app.host',
  BLATHER_PATHS_PROJECT_ROOT: 'paths.projectRoot',
  BLATHER_PATHS_OBSIDIAN_ROOT: 'paths.obsidianRoot',
  BLATHER_PATHS_DATA_DIR: 'paths.dataDir',
  BLATHER_PATHS_LOG_DIR: 'paths.logDir',
  BLATHER_PATHS_CONFIG_DIR: 'paths.configDir',
  BLATHER_DATABASE_TYPE: 'database.type',
  BLATHER_DATABASE_URL: 'database.url',
  BLATHER_DATABASE_ID: 'database.id',
  BLATHER_DATABASE_MIGRATIONS_DIR: 'database.migrationsDir',
  BLATHER_SECURITY_JWT_SECRET: 'security.jwtSecret',
  BLATHER_SECURITY_JWTSECRET: 'security.jwtSecret',
  BLATHER_SECURITY_SESSION_SECRET: 'security.sessionSecret',
  BLATHER_SECURITY_SESSIONSECRET: 'security.sessionSecret',
  BLATHER_SECURITY_API_KEY: 'security.apiKey',
  BLATHER_SECURITY_APIKEY: 'security.apiKey',
  BLATHER_SECURITY_SESSION_TTL_HOURS: 'security.session.ttlHours',
  BLATHER_SECURITY_SESSION_REMEMBER_ME_TTL_HOURS: 'security.session.rememberMeTtlHours',
  BLATHER_SECURITY_SESSION_COOKIE_NAME: 'security.session.cookieName',
  BLATHER_SECURITY_SESSION_COOKIE_SECURE: 'security.session.cookieSecure',
  BLATHER_SECURITY_SESSION_COOKIE_SAME_SITE: 'security.session.cookieSameSite',
  BLATHER_STORAGE_DATA_DIR: 'storage.dataDir',
  BLATHER_STORAGE_LOG_DIR: 'storage.logDir',
  BLATHER_STORAGE_UPLOAD_DIR: 'storage.uploadDir',
  BLATHER_LOGGING_LEVEL: 'logging.level',
  BLATHER_LOGGING_DIR: 'logging.dir',
  BLATHER_LOGGING_MAX_FILES: 'logging.maxFiles',
  BLATHER_LOGGING_MAX_SIZE: 'logging.maxSize',
  BLATHER_EXTERNAL_NEO4J_ENABLED: 'external.neo4j.enabled',
  BLATHER_EXTERNAL_NEO4J_URI: 'external.neo4j.uri',
  BLATHER_EXTERNAL_NEO4J_USERNAME: 'external.neo4j.username',
  BLATHER_EXTERNAL_NEO4J_PASSWORD: 'external.neo4j.password',
  BLATHER_EXTERNAL_GRAPHITI_ENABLED: 'external.graphiti.enabled',
  BLATHER_EXTERNAL_GRAPHITI_URL: 'external.graphiti.url',
  BLATHER_EXTERNAL_GRAPHITI_API_KEY: 'external.graphiti.apiKey',
  BLATHER_CODEMODE_ENABLED: 'codeMode.enabled',
  BLATHER_CODEMODE_TIMEOUT: 'codeMode.timeout',
  BLATHER_CODEMODE_MEMORY_LIMIT: 'codeMode.memoryLimit',
  BLATHER_CODEMODE_SANDBOX: 'codeMode.sandbox',
  BLATHER_BRAND_NAME: 'brand.name',
  BLATHER_BRAND_TAGLINE: 'brand.tagline',
  BLATHER_BRAND_LOGO_PATH: 'brand.logoPath',
};

const PRODUCTION_PLACEHOLDERS = new Set([
  'prod-jwt-secret-change-in-production-min-32-chars',
  'prod-session-secret-change-in-production-min-32-chars',
  'prod-api-key-change-in-production',
]);

function loadYamlConfig(configPath: string): Record<string, any> {
  if (!fs.existsSync(configPath)) return {};
  try { const content = fs.readFileSync(configPath, 'utf-8'); return (parse(content) as Record<string, any>) || {}; }
  catch (e) { console.warn('[Config] Failed to parse ' + configPath + ': ' + e); return {}; }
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
    if (!envKey.startsWith(prefix) || envValue === undefined) continue;
    const configKey = ENV_KEY_MAP[envKey] || envKey.slice(prefix.length).toLowerCase().replace(/_/g, '.');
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
  let config = deepMerge({}, process.env.NODE_ENV === 'production' ? productionDefaults : developmentDefaults);
  const yamlConfig = loadYamlConfig(configPath);
  if (Object.keys(yamlConfig).length > 0) config = deepMerge(config, yamlConfig);
  config = applyEnvOverrides(config, envPrefix);
  const result = BlatherConfigSchema.safeParse(config);
  if (!result.success) { const errors = result.error.errors.map(e => e.path.join('.') + ': ' + e.message).join('\n'); throw new Error('Config validation failed:\n' + errors); }
  if (result.data.app.env === 'production') {
    const { jwtSecret, sessionSecret, apiKey } = result.data.security;
    if (PRODUCTION_PLACEHOLDERS.has(jwtSecret) || PRODUCTION_PLACEHOLDERS.has(sessionSecret) || PRODUCTION_PLACEHOLDERS.has(apiKey)) {
      throw new Error('Config validation failed:\nproduction secrets must be set explicitly and cannot use placeholders');
    }
  }
  return result.data;
}

// Экспорт для использования в других модулях
export { BlatherConfigSchema, type BlatherConfig } from './schema.js';
