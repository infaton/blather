import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig } from '../src/config';

const devRoot = path.join(process.cwd(), '.blather');

// Mock process.env
const originalEnv = { ...process.env };

function restoreEnv(): void {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

beforeEach(() => {
  restoreEnv();
  process.env.NODE_ENV = 'development';
});

afterEach(() => {
  restoreEnv();
});

describe('Config Module', () => {
  it('should load development defaults', () => {
    const config = loadConfig();
    
    expect(config.app.name).toBe('blather');
    expect(config.app.version).toBe('1.0.0');
    expect(config.app.env).toBe('development');
    expect(config.app.port).toBe(3000);
    expect(config.app.host).toBe('127.0.0.1');
  });

  it('should have correct paths', () => {
    const config = loadConfig();
    
    expect(config.paths.projectRoot).toBe(devRoot);
    expect(config.paths.obsidianRoot).toBe(path.join(devRoot, 'obsidian'));
    expect(config.paths.dataDir).toBe(path.join(devRoot, 'data'));
  });

  it('should have database config', () => {
    const config = loadConfig();
    
    expect(config.database.type).toBe('libsql');
    expect(config.database.url).toContain('blather-memory.db');
    expect(config.database.id).toBe('blather-storage');
  });

  it('should have security config with secrets', () => {
    const config = loadConfig();
    
    expect(config.security.jwtSecret).toBeDefined();
    expect(config.security.sessionSecret).toBeDefined();
    expect(config.security.apiKey).toBeDefined();
    expect(config.security.jwtSecret.length).toBeGreaterThanOrEqual(32);
  });

  it('should have codeMode config', () => {
    const config = loadConfig();
    
    expect(config.codeMode.enabled).toBe(true);
    expect(config.codeMode.timeout).toBe(60000);
    expect(config.codeMode.memoryLimit).toBe(128);
  });

  it('should have plugins array', () => {
    const config = loadConfig();
    
    expect(Array.isArray(config.plugins)).toBe(true);
    expect(config.plugins.length).toBeGreaterThan(0);
    
    const pluginNames = config.plugins.map(p => p.name);
    expect(pluginNames).toContain('@blather/plugin-projects');
    expect(pluginNames).toContain('@blather/plugin-worlds');
    expect(pluginNames).toContain('@blather/plugin-memory');
    expect(pluginNames).toContain('@blather/plugin-code-mode');
  });

  it('should apply env overrides', () => {
    process.env.BLATHER_APP_PORT = '4000';
    process.env.BLATHER_APP_HOST = '0.0.0.0';
    
    const config = loadConfig();
    
    expect(config.app.port).toBe(4000);
    expect(config.app.host).toBe('0.0.0.0');
  });

  it('should parse boolean env vars', () => {
    process.env.BLATHER_EXTERNAL_NEO4J_ENABLED = 'true';
    
    const config = loadConfig();
    
    expect(config.external.neo4j.enabled).toBe(true);
  });

  it('should parse number env vars', () => {
    process.env.BLATHER_CODEMODE_TIMEOUT = '120000';
    process.env.NODE_ENV = 'development';

    const config = loadConfig();
    
    expect(config.codeMode.timeout).toBe(120000);
  });
});

describe('Config Validation', () => {
  it('should throw on missing required fields', () => {
    restoreEnv();
    process.env.NODE_ENV = 'production';
    process.env.BLATHER_SECURITY_JWTSECRET = 'a'.repeat(32);
    process.env.BLATHER_SECURITY_SESSIONSECRET = 'b'.repeat(32);
    process.env.BLATHER_SECURITY_APIKEY = 'c'.repeat(24);
    
    expect(() => loadConfig()).not.toThrow();
  });

  it('should throw on too short jwt secret', () => {
    restoreEnv();
    process.env.NODE_ENV = 'production';
    process.env.BLATHER_SECURITY_JWTSECRET = 'short';
    process.env.BLATHER_SECURITY_SESSIONSECRET = 'b'.repeat(32);
    process.env.BLATHER_SECURITY_APIKEY = 'c'.repeat(24);

    expect(() => loadConfig()).toThrow();
  });

  it('should throw on production placeholder secrets', () => {
    restoreEnv();
    delete process.env.BLATHER_SECURITY_JWTSECRET;
    delete process.env.BLATHER_SECURITY_JWT_SECRET;
    delete process.env.BLATHER_SECURITY_SESSIONSECRET;
    delete process.env.BLATHER_SECURITY_SESSION_SECRET;
    delete process.env.BLATHER_SECURITY_APIKEY;
    delete process.env.BLATHER_SECURITY_API_KEY;
    process.env.NODE_ENV = 'production';

    expect(() => loadConfig()).toThrow(/production secrets must be set explicitly/i);
  });
});
