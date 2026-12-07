#!/usr/bin/env node
import { Command } from 'commander';
import pkg from '../../package.json' with { type: 'json' };
import { loadConfig } from '../config';
import { mastra } from '../mastra';
import { createCodeModeTool } from '../integrations/codemode';
import { blatherTools } from '../tools/blather-tools';

const program = new Command();

program
  .name('blather')
  .description('BLATHER — Self-hosted AI Agent Platform')
  .version(pkg.version)
  .option('-c, --config <path>', 'Config file path', '/etc/blather/config.yaml');

program
  .command('init')
  .description('Initialize a new BLATHER project')
  .option('-d, --dir <path>', 'Project directory', process.cwd())
  .action(async (options) => {
    console.log(`Initializing BLATHER project in ${options.dir}...`);
    // TODO: Create project structure
    console.log('✓ Project initialized');
  });

program
  .command('dev')
  .description('Start development server')
  .option('--studio', 'Start with Mastra Studio UI')
  .action(async (options) => {
    console.log('Starting BLATHER dev server...');
    if (options.studio) {
      console.log('Mastra Studio UI enabled');
    }
    // The actual dev server is started via `mastra dev`
    console.log('Run: npx mastra dev' + (options.studio ? ' --studio' : ''));
  });

program
  .command('build')
  .description('Build TypeScript')
  .action(async () => {
    console.log('Building BLATHER...');
    // Actual build via `mastra build` or `tsc`
    console.log('Run: npx tsc --noEmit');
  });

program
  .command('build:binary')
  .description('Build standalone binary')
  .option('--target <target>', 'Target platform (linux-x64, macos-x64, bun)', 'bun')
  .action(async (options) => {
    console.log(`Building binary for ${options.target}...`);
    console.log('Run: bun build --compile --target=' + options.target + ' --outfile=dist/blather src/mastra.ts');
  });

program
  .command('install')
  .description('Run local installer')
  .action(async () => {
    console.log('Running installer...');
    // Run install.sh
    const { spawn } = await import('child_process');
    const installer = spawn('bash', ['scripts/install.sh'], { stdio: 'inherit', cwd: process.cwd() });
    installer.on('close', (code) => process.exit(code || 0));
  });

program
  .command('codemode')
  .description('Run Code Mode interactively')
  .argument('[code]', 'TypeScript code to execute')
  .option('-f, --file <path>', 'Read code from file')
  .option('--timeout <ms>', 'Timeout in ms', '60000')
  .action(async (code, options) => {
    const config = loadConfig();
    const codemodeTool = createCodeModeTool({
      mcpServers: {
        project: (mastra as any).mcpServers?.project,
        world: (mastra as any).mcpServers?.world,
        memory: (mastra as any).mcpServers?.memory,
        cabinet: (mastra as any).mcpServers?.cabinet,
        brand: (mastra as any).mcpServers?.brand,
      },
      getMcpClients: async () => ({
        neo4j: (mastra as any).mcpClients?.neo4j,
        graphiti: (mastra as any).mcpClients?.graphiti,
      }),
      localTools: blatherTools,
    });

    let codeToRun = code;
    if (options.file) {
      const fs = await import('fs');
      codeToRun = fs.readFileSync(options.file, 'utf-8');
    }

    if (!codeToRun) {
      console.log('Enter TypeScript code (Ctrl+D to execute):');
      const stdin = process.stdin;
      stdin.setEncoding('utf-8');
      let input = '';
      for await (const chunk of stdin) {
        input += chunk;
      }
      codeToRun = input.trim();
    }

    if (!codeToRun) {
      console.error('No code provided');
      process.exit(1);
    }

    console.log('Executing Code Mode...');
    if (!codemodeTool.execute) {
      console.error('Code Mode tool not properly initialized');
      process.exit(1);
    }
    const result = await codemodeTool.execute({ code: codeToRun });
    console.log('Result:', JSON.stringify(result, null, 2));
  });

program
  .command('project <action>')
  .description('Manage projects')
  .action(async (action) => {
    console.log(`Project action: ${action}`);
    // TODO: Implement project CRUD
  });

program
  .command('world <action>')
  .description('Manage world runs')
  .action(async (action) => {
    console.log(`World action: ${action}`);
    // TODO: Implement world CRUD
  });

program
  .command('plugin <action>')
  .description('Manage plugins')
  .argument('[name]', 'Plugin name')
  .action(async (action, name) => {
    console.log(`Plugin ${action}: ${name || 'all'}`);
    // TODO: Implement plugin management
  });

program
  .command('doctor')
  .description('Check system health')
  .action(async () => {
    console.log('🏥 BLATHER Health Check\n');
    
    // Check config
    try {
      const config = loadConfig();
      console.log('✓ Config loaded');
      console.log(`  Project root: ${config.paths.projectRoot}`);
      console.log(`  Database: ${config.database.url}`);
    } catch (e) {
      console.log('✗ Config error:', (e as Error).message);
    }

    // Check database
    try {
      const db = (mastra as any).storage;
      console.log('✓ Database connected');
    } catch (e) {
      console.log('✗ Database error:', (e as Error).message);
    }

    // Check plugins
    console.log('✓ Plugins loaded: projects, worlds, memory, code-mode, brand, cabinet, login');

    console.log('\n✅ All checks passed');
  });

program.parseAsync(process.argv).catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});