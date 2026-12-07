import { z } from 'zod';

export const BlatherConfigSchema = z.object({
  app: z.object({
    name: z.string().default('blather'),
    version: z.string().default('1.0.0'),
    env: z.enum(['development', 'staging', 'production']).default('production'),
    port: z.number().int().positive().default(3000),
    host: z.string().default('0.0.0.0'),
  }),
  paths: z.object({
    projectRoot: z.string().default('/var/lib/blather'),
    obsidianRoot: z.string().default('/var/lib/blather/obsidian'),
    dataDir: z.string().default('/var/lib/blather'),
    logDir: z.string().default('/var/log/blather'),
    configDir: z.string().default('/etc/blather'),
  }),
  database: z.object({
    type: z.literal('libsql'),
    url: z.string().default('file:/var/lib/blather/blather-memory.db'),
    id: z.string().default('blather-storage'),
    migrationsDir: z.string().default('/etc/blather/migrations'),
  }),
  security: z.object({
    jwtSecret: z.string().min(32),
    sessionSecret: z.string().min(32),
    apiKey: z.string().min(24),
    session: z.object({
      ttlHours: z.number().int().positive().default(12),
      rememberMeTtlHours: z.number().int().positive().default(168),
      cookieName: z.string().default('blather_session'),
      cookieSecure: z.boolean().default(true),
      cookieSameSite: z.enum(['strict', 'lax', 'none']).default('strict'),
    }),
  }),
  storage: z.object({
    dataDir: z.string().default('/var/lib/blather'),
    logDir: z.string().default('/var/log/blather'),
    uploadDir: z.string().default('/var/lib/blather/uploads'),
  }),
  logging: z.object({
    level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    dir: z.string().default('/var/log/blather'),
    maxFiles: z.number().int().positive().default(10),
    maxSize: z.string().default('10m'),
  }),
  external: z.object({
    neo4j: z.object({
      enabled: z.boolean().default(false),
      uri: z.string().default('bolt://localhost:7687'),
      username: z.string().default('neo4j'),
      password: z.string().default(''),
    }),
    graphiti: z.object({
      enabled: z.boolean().default(false),
      url: z.string().default('http://localhost:8000'),
      apiKey: z.string().optional(),
    }),
  }),
  mcp: z.object({
    servers: z.array(z.string()).default(['project', 'world', 'memory', 'cabinet', 'brand']),
  }),
  codeMode: z.object({
    enabled: z.boolean().default(true),
    timeout: z.number().int().positive().default(60000),
    memoryLimit: z.number().int().positive().default(128),
    sandbox: z.enum(['vm2', 'isolated-vm']).default('vm2'),
  }),
  brand: z.object({
    name: z.string().default('BLATHER'),
    tagline: z.string().default('Аналитика'),
    logoPath: z.string().default('assets/brand/blather-logo.jpg'),
  }),
  plugins: z.array(z.object({
    name: z.string(),
    enabled: z.boolean().default(true),
    options: z.record(z.any()).optional(),
    path: z.string().optional(),
  })).default([
    { name: '@blather/plugin-projects', enabled: true },
    { name: '@blather/plugin-worlds', enabled: true },
    { name: '@blather/plugin-memory', enabled: true },
    { name: '@blather/plugin-code-mode', enabled: true },
    { name: '@blather/plugin-brand', enabled: true },
    { name: '@blather/plugin-cabinet', enabled: true },
    { name: '@blather/plugin-login', enabled: true },
  ]),
});

export type BlatherConfig = z.infer<typeof BlatherConfigSchema>;

export const developmentDefaults = {
  app: { name: 'blather', version: '1.0.0', env: 'development', port: 3000, host: '127.0.0.1' },
  paths: {
    projectRoot: '/Users/delovdelo/Project/Blather',
    obsidianRoot: '/Users/delovdelo/Obsidian/Blather',
    dataDir: '/Users/delovdelo/Project/Blather/data',
    logDir: '/Users/delovdelo/Project/Blather/logs',
    configDir: '/Users/delovdelo/Project/Blather/config',
  },
  database: {
    type: 'libsql',
    url: 'file:/Users/delovdelo/Project/Blather/data/blather-memory.db',
    id: 'blather-storage',
    migrationsDir: '/Users/delovdelo/Project/Blather/config/migrations',
  },
  security: {
    jwtSecret: 'dev-jwt-secret-change-in-production-min-32-chars',
    sessionSecret: 'dev-session-secret-change-in-production-min-32-chars',
    apiKey: 'dev-api-key-change-in-production',
    session: { ttlHours: 12, rememberMeTtlHours: 168, cookieName: 'blather_session', cookieSecure: true, cookieSameSite: 'strict' },
  },
  external: { neo4j: { enabled: false }, graphiti: { enabled: false } },
  logging: { level: 'debug' },
  codeMode: { enabled: true, sandbox: 'vm2' },
  storage: { dataDir: '/Users/delovdelo/Project/Blather/data', logDir: '/Users/delovdelo/Project/Blather/logs', uploadDir: '/Users/delovdelo/Project/Blather/uploads' },
  mcp: { servers: ['project', 'world', 'memory', 'cabinet', 'brand'] },
  brand: { name: 'BLATHER', tagline: 'Аналитика', logoPath: 'assets/brand/blather-logo.jpg' },
  plugins: [
    { name: '@blather/plugin-projects', enabled: true },
    { name: '@blather/plugin-worlds', enabled: true },
    { name: '@blather/plugin-memory', enabled: true },
    { name: '@blather/plugin-code-mode', enabled: true },
    { name: '@blather/plugin-brand', enabled: true },
    { name: '@blather/plugin-cabinet', enabled: true },
    { name: '@blather/plugin-login', enabled: true },
  ],
} as const;

export const productionDefaults = {
  app: { name: 'blather', version: '1.0.0', env: 'production', port: 3000, host: '0.0.0.0' },
  paths: { projectRoot: '/var/lib/blather', obsidianRoot: '/var/lib/blather/obsidian', dataDir: '/var/lib/blather', logDir: '/var/log/blather', configDir: '/etc/blather' },
  database: { type: 'libsql', url: 'file:/var/lib/blather/blather-memory.db', id: 'blather-storage', migrationsDir: '/etc/blather/migrations' },
  security: { jwtSecret: 'prod-jwt-secret-change-in-production-min-32-chars', sessionSecret: 'prod-session-secret-change-in-production-min-32-chars', apiKey: 'prod-api-key-change-in-production', session: { ttlHours: 12, rememberMeTtlHours: 168, cookieName: 'blather_session', cookieSecure: true, cookieSameSite: 'strict' } },
  external: { neo4j: { enabled: false }, graphiti: { enabled: false } },
  logging: { level: 'info' },
  codeMode: { enabled: true, sandbox: 'vm2' },
  storage: { dataDir: '/var/lib/blather', logDir: '/var/log/blather', uploadDir: '/var/lib/blather/uploads' },
  mcp: { servers: ['project', 'world', 'memory', 'cabinet', 'brand'] },
  brand: { name: 'BLATHER', tagline: 'Аналитика', logoPath: 'assets/brand/blather-logo.jpg' },
  plugins: [
    { name: '@blather/plugin-projects', enabled: true },
    { name: '@blather/plugin-worlds', enabled: true },
    { name: '@blather/plugin-memory', enabled: true },
    { name: '@blather/plugin-code-mode', enabled: true },
    { name: '@blather/plugin-brand', enabled: true },
    { name: '@blather/plugin-cabinet', enabled: true },
    { name: '@blather/plugin-login', enabled: true },
  ],
} as const;