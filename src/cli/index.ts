#!/usr/bin/env node
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Command } from 'commander';
import pkg from '../../package.json' with { type: 'json' };
import { approve, askDoor, loadApprovals } from '../local/approval';
import { doorReport } from '../local/doors';
import { mastraReady } from '../mastra';
import { probeModel } from '../local/model';
import { parseRoles, runTalk } from '../local/talk';
import {
  createProject,
  createWorld,
  initProject,
  loadState,
  setPluginEnabled,
} from '../local/store';

const program = new Command();

program
  .name('blather')
  .description('BLATHER — Self-hosted AI Agent Platform')
  .version(pkg.version)
  .option('-c, --config <path>', 'Config file path', '/etc/blather/config.yaml');

function die(error: unknown): never {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

function run(command: string, args: string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit', cwd: process.cwd() });
    child.on('error', (error) => {
      console.error(error.message);
      resolve(127);
    });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

program
  .command('init')
  .description('Create the local project folders and an empty notebook')
  .option('-d, --dir <path>', 'Project directory', process.cwd())
  .action((options: { dir: string }) => {
    const created = initProject(options.dir);
    console.log(`BLATHER notebook is ready in ${options.dir}`);
    if (created.length === 0) console.log('Already initialized');
    else created.forEach((item) => console.log(`  created ${item}`));
  });

program
  .command('dev')
  .description('Start the local API for the screen')
  .option('--studio', 'Note about Mastra Studio')
  .option('-p, --port <port>', 'Port', '3000')
  .action(async (options: { studio?: boolean; port: string }) => {
    if (options.studio) {
      console.log('Mastra Studio is not included in this release.');
      console.log('Open the screen with: cd web && npm install && npm run dev');
    }
    const { startLocalServer } = await import('../local/server');
    const port = Number(options.port);
    try {
      const server = await startLocalServer({ port, host: '127.0.0.1' });
      const address = server.address();
      const actual = address && typeof address === 'object' ? address.port : port;
      console.log(`BLATHER is listening on http://127.0.0.1:${actual}`);
      console.log('The screen reads this address. Stop with Ctrl+C.');
    } catch (error) {
      die(error);
    }
  });

program
  .command('build')
  .description('Check TypeScript')
  .action(async () => {
    const local = path.join(process.cwd(), 'node_modules', '.bin', 'tsc');
    const code = fs.existsSync(local)
      ? await run(local, ['--noEmit'])
      : await run('npx', ['tsc', '--noEmit']);
    process.exit(code);
  });

program
  .command('build:binary')
  .description('Build a standalone program with bun')
  .option('--target <target>', 'linux-x64, macos-arm64, or bun', 'bun')
  .action(async (options: { target: string }) => {
    const targets: Record<string, { target: string; outfile: string }> = {
      bun: { target: 'bun', outfile: 'dist/blather' },
      'linux-x64': { target: 'bun-linux-x64', outfile: 'dist/blather-linux' },
      linux: { target: 'bun-linux-x64', outfile: 'dist/blather-linux' },
      'macos-arm64': { target: 'bun-darwin-arm64', outfile: 'dist/blather-macos' },
      macos: { target: 'bun-darwin-arm64', outfile: 'dist/blather-macos' },
    };
    const chosen = targets[options.target];
    if (!chosen) {
      die(new Error(`Unknown target ${options.target}. Use linux-x64, macos-arm64, or bun.`));
    }
    fs.mkdirSync(path.dirname(chosen.outfile), { recursive: true });
    const code = await run('bun', [
      'build',
      '--compile',
      `--target=${chosen.target}`,
      `--outfile=${chosen.outfile}`,
      'src/cli/index.ts',
    ]);
    process.exit(code);
  });

program
  .command('install')
  .description('Run the local installer')
  .action(async () => {
    const code = await run('bash', ['scripts/install.sh']);
    process.exit(code);
  });

program
  .command('codemode')
  .description('Run Code Mode')
  .argument('[code]', 'TypeScript code to execute')
  .option('-f, --file <path>', 'Read code from file')
  .action(async (code: string | undefined, options: { file?: string }) => {
    await mastraReady;
    let codeToRun = code;
    if (options.file) codeToRun = fs.readFileSync(options.file, 'utf-8');
    if (!codeToRun) {
      console.log('Enter TypeScript code (Ctrl+D to execute):');
      let input = '';
      for await (const chunk of process.stdin) input += chunk;
      codeToRun = input.trim();
    }
    if (!codeToRun) die(new Error('No code provided'));
    const { runCodeMode } = await import('../local/run-code');
    const { recordCodeRun } = await import('../local/store');
    const result = await runCodeMode(codeToRun);
    recordCodeRun(codeToRun.split('\n')[0] ?? 'Code Mode run');
    console.log(JSON.stringify(result, null, 2));
  });

program
  .command('project')
  .description('List or create projects in the local notebook')
  .argument('<action>', 'list, create, or show')
  .argument('[name]', 'Project name')
  .option('-d, --description <text>', 'Description', '')
  .action((action: string, name: string | undefined, options: { description: string }) => {
    try {
      if (action === 'list') {
        const projects = loadState().projects;
        if (projects.length === 0) console.log('No projects yet. Create one with: blather project create "Name"');
        else projects.forEach((item) => console.log(`${item.id}  ${item.status}  ${item.name}`));
        return;
      }
      if (action === 'create') {
        const project = createProject(name ?? '', options.description);
        console.log(`Created ${project.name} (${project.id})`);
        return;
      }
      if (action === 'show') {
        const project = loadState().projects.find((item) => item.name === name || item.id === name);
        if (!project) die(new Error(`Project not found: ${name ?? ''}`));
        console.log(JSON.stringify(project, null, 2));
        return;
      }
      die(new Error('Use list, create, or show'));
    } catch (error) {
      die(error);
    }
  });

program
  .command('world')
  .description('List, plan, or run a talk in the local notebook')
  .argument('<action>', 'list, create, or run')
  .argument('[name]', 'World name')
  .option('-p, --project <name>', 'Project name', '')
  .option('--replicas <n>', 'Replicas', '1')
  .option('--rounds <n>', 'Rounds', '1')
  .option('--task <text>', 'What the client asked', '')
  .option('--roles <list>', 'Name:goal pairs, separated by semicolon', '')
  .action(async (action: string, name: string | undefined, options: { project: string; replicas: string; rounds: string; task: string; roles: string }) => {
    try {
      if (action === 'list') {
        const worlds = loadState().worlds;
        if (worlds.length === 0) console.log('No world runs yet. Plan one with: blather world create "Name"');
        else worlds.forEach((item) => console.log(`${item.id}  ${item.status}  ${item.name}`));
        return;
      }
      if (action === 'create') {
        const world = createWorld(name ?? '', options.project, Number(options.replicas), Number(options.rounds));
        console.log(`Planned ${world.name} (${world.id})`);
        return;
      }
      if (action === 'run') {
        const result = await runTalk({
          task: options.task || name || '',
          name: name || undefined,
          roles: options.roles ? parseRoles(options.roles) : undefined,
          rounds: Number(options.rounds),
          replicas: Number(options.replicas),
        });
        console.log(`Talk ${result.runId}`);
        result.replies.forEach((reply) => {
          console.log(`\n${reply.role} (копия ${reply.replica}, круг ${reply.round})`);
          console.log(reply.content);
        });
        return;
      }
      die(new Error('Use list, create, or run'));
    } catch (error) {
      die(error);
    }
  });

program
  .command('door')
  .description('See the three doors, or ask one of them. Writes wait for a person.')
  .argument('<action>', 'list or ask')
  .option('--door <id>', 'chatmcp, indevra, or eventcode', 'chatmcp')
  .option('--kind <kind>', 'read, write, or money', 'read')
  .option('--text <text>', 'What to do', '')
  .action((action: string, options: { door: string; kind: 'read' | 'write' | 'money'; text: string }) => {
    try {
      if (action === 'list') {
        doorReport().forEach((door) => {
          const where = door.present ? 'папка на месте' : door.configured ? 'папка не найдена' : 'путь не задан';
          console.log(`${door.title}  ${where}  запись закрыта`);
          console.log(`  ${door.forWhom}`);
        });
        return;
      }
      if (action === 'ask') {
        const item = askDoor(options.door, options.kind, options.text);
        console.log(`${item.id}  ${item.door}  ${item.kind}  ${item.status}  отправлено: нет`);
        console.log(item.summary);
        return;
      }
      die(new Error('Use list or ask'));
    } catch (error) {
      die(error);
    }
  });

program
  .command('approve')
  .description('List decisions or let a person say yes. Yes does not send anything.')
  .argument('<action>', 'list or yes')
  .argument('[id]', 'Approval id')
  .action((action: string, id: string | undefined) => {
    try {
      if (action === 'list') {
        const items = loadApprovals();
        if (items.length === 0) console.log('Решений пока нет.');
        items.forEach((item) => console.log(`${item.id}  ${item.door}  ${item.kind}  ${item.status}  отправлено: нет`));
        return;
      }
      if (action === 'yes') {
        if (!id) die(new Error('Approval id is required'));
        const item = approve(id);
        console.log(`${item.id}  ${item.status}  отправлено: нет. В 1С и в деньги это не ушло.`);
        return;
      }
      die(new Error('Use list or yes'));
    } catch (error) {
      die(error);
    }
  });

program
  .command('kit')
  .description('Check the local model, the three doors, and the local memory')
  .action(async () => {
    const model = await probeModel();
    console.log(`Модель: ${model.ok ? 'отвечает' : 'не отвечает'}  ${model.model}`);
    console.log(`Адрес: ${model.baseURL}`);
    if (!model.ok) console.log(model.detail);
    doorReport().forEach((door) => {
      console.log(`${door.title}: ${door.present ? 'на месте' : 'не подключена'}, запись закрыта`);
    });
    console.log(`Память: местный файл, записей ${loadState().episodes.length}. Neo4j и Graphiti выключены.`);
    const waiting = loadApprovals().filter((item) => item.status === 'pending').length;
    console.log(`Ждут слова человека: ${waiting}`);
  });

program
  .command('plugin')
  .description('List or switch built-in plugins')
  .argument('<action>', 'list, enable, or disable')
  .argument('[name]', 'Plugin name')
  .action((action: string, name: string | undefined) => {
    try {
      if (action === 'list') {
        loadState().plugins.forEach((item) => console.log(`${item.enabled ? 'on ' : 'off'}  ${item.name}`));
        return;
      }
      if (action === 'enable' || action === 'disable') {
        if (!name) die(new Error('Plugin name is required'));
        const plugin = setPluginEnabled(name, action === 'enable');
        console.log(`${plugin.enabled ? 'Enabled' : 'Disabled'} ${plugin.name}`);
        return;
      }
      die(new Error('Use list, enable, or disable'));
    } catch (error) {
      die(error);
    }
  });

program
  .command('doctor')
  .description('Check the local notebook and the database')
  .action(async () => {
    await mastraReady;
    let failed = false;
    console.log('BLATHER health check');
    try {
      const { loadConfig } = await import('../config');
      const config = loadConfig();
      console.log(`Config loaded. Project root: ${config.paths.projectRoot}`);
      console.log(`Database: ${config.database.url}`);
    } catch (error) {
      failed = true;
      console.log(`Config error: ${error instanceof Error ? error.message : error}`);
    }
    try {
      await import('../mastra');
      console.log('Database store opened');
    } catch (error) {
      failed = true;
      console.log(`Database error: ${error instanceof Error ? error.message : error}`);
    }
    const plugins = loadState().plugins;
    console.log(`Plugins recorded: ${plugins.filter((item) => item.enabled).length} on, ${plugins.filter((item) => !item.enabled).length} off`);
    plugins.forEach((item) => console.log(`  ${item.enabled ? 'on ' : 'off'}  ${item.name}`));
    if (failed) process.exit(1);
  });

program
  .command('deploy')
  .description('Cloud deploy is not part of this release')
  .action(() => {
    console.error('This release does not deploy to Cloudflare. Keep the program on this machine.');
    process.exit(1);
  });

program.parseAsync(process.argv).catch((error) => {
  die(error);
});
