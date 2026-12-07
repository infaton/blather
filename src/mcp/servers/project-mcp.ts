import { FastMCP } from '@prefecthq/fastmcp-ts/server';
import { z } from 'zod';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { createHash } from 'crypto';
import { loadConfig } from '../../config';

const roots = loadConfig().paths;
const PROJECT_ROOT = roots.projectRoot;
const OBSIDIAN_ROOT = roots.obsidianRoot;

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export const projectMcpServer = new FastMCP({
  name: 'blather-project',
  version: '1.0.0',
});

projectMcpServer.tool(
  {
    name: 'create-project',
    description: 'Create a new BLATHER project with materials and constraints',
    input: z.object({
      name: z.string(),
      description: z.string().optional(),
      materials: z.array(z.object({
        type: z.enum(['text', 'file', 'url']),
        content: z.string(),
        source: z.string().optional(),
      })).default([]),
      constraints: z.object({
        maxRoles: z.number().default(12),
        maxRounds: z.number().default(6),
        maxTokens: z.number().default(8000),
      }).optional(),
    }),
  },
  async (args: { name: string; description?: string; materials: any[]; constraints?: any }) => {
    const projectId = `blather-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const projectPath = join(PROJECT_ROOT, 'projects', projectId);
    mkdirSync(projectPath, { recursive: true });
    mkdirSync(join(projectPath, 'materials'), { recursive: true });
    mkdirSync(join(projectPath, 'versions'), { recursive: true });

    const project = {
      id: projectId,
      name: args.name,
      description: args.description || '',
      materials: args.materials,
      constraints: args.constraints || { maxRoles: 12, maxRounds: 6, maxTokens: 8000 },
      versions: [],
      currentVersion: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    writeFileSync(join(projectPath, 'project.json'), JSON.stringify(project, null, 2));

    // Save materials
    for (const [i, material] of args.materials.entries()) {
      const materialPath = join(projectPath, 'materials', `material-${i}.txt`);
      writeFileSync(materialPath, material.content);
    }

    // Create initial version
    const version = {
      version: 1,
      name: args.name,
      description: args.description || '',
      materials: args.materials,
      constraints: args.constraints,
      createdAt: new Date().toISOString(),
      sha256: sha256(JSON.stringify({ name: args.name, materials: args.materials })),
    };
    writeFileSync(join(projectPath, 'versions', 'v1.json'), JSON.stringify(version, null, 2));

    // Update work queue
    const queuePath = join(PROJECT_ROOT, 'Requirements/work-queue.json');
    if (existsSync(queuePath)) {
      const queue = JSON.parse(readFileSync(queuePath, 'utf-8'));
      // Add row for project creation tracking
      const newRow = {
        id: queue.rows.length + 1,
        title: `Проект: ${args.name}`,
        purpose: args.description || 'Создан через BLATHER',
        status: 'В плане',
        benefit: 5,
        urgency: 5,
        riskReduction: 5,
        size: 3,
        wsjf: 5.0,
        projectId: projectId,
      };
      queue.rows.push(newRow);
      writeFileSync(queuePath, JSON.stringify(queue, null, 2));
    }

    return { projectId, project, version };
  }
);

projectMcpServer.tool(
  {
    name: 'get-project',
    description: 'Get project by ID',
    input: z.object({
      projectId: z.string(),
    }),
  },
  async (args: { projectId: string }) => {
    const projectPath = join(PROJECT_ROOT, 'projects', args.projectId);
    const projectFile = join(projectPath, 'project.json');
    if (!existsSync(projectFile)) {
      throw new Error(`Project not found: ${args.projectId}`);
    }
    return JSON.parse(readFileSync(projectFile, 'utf-8'));
  }
);

projectMcpServer.tool(
  {
    name: 'list-projects',
    description: 'List all BLATHER projects',
    input: z.object({}),
  },
  async () => {
    const projectsDir = join(PROJECT_ROOT, 'projects');
    if (!existsSync(projectsDir)) return { projects: [] };
    
    const projects = [];
    for (const dir of readdirSync(projectsDir, { withFileTypes: true })) {
      if (dir.isDirectory()) {
        const projectFile = join(projectsDir, dir.name, 'project.json');
        if (existsSync(projectFile)) {
          const project = JSON.parse(readFileSync(projectFile, 'utf-8'));
          projects.push({ id: project.id, name: project.name, description: project.description, currentVersion: project.currentVersion, versionsCount: project.versions?.length || 0, updatedAt: project.updatedAt });
        }
      }
    }
    return { projects };
  }
);

projectMcpServer.tool(
  {
    name: 'save-project-version',
    description: 'Save a new version of a project (immutable revision)',
    input: z.object({
      projectId: z.string(),
      name: z.string().optional(),
      description: z.string().optional(),
      materials: z.array(z.any()).optional(),
      constraints: z.any().optional(),
    }),
  },
  async (args: { projectId: string; name?: string; description?: string; materials?: any[]; constraints?: any }) => {
    const projectPath = join(PROJECT_ROOT, 'projects', args.projectId);
    const projectFile = join(projectPath, 'project.json');
    if (!existsSync(projectFile)) {
      throw new Error(`Project not found: ${args.projectId}`);
    }
    
    const project = JSON.parse(readFileSync(projectFile, 'utf-8'));
    const newVersion = project.currentVersion + 1;
    
    const version = {
      version: newVersion,
      name: args.name || project.name,
      description: args.description || project.description,
      materials: args.materials || project.materials,
      constraints: args.constraints || project.constraints,
      createdAt: new Date().toISOString(),
      sha256: sha256(JSON.stringify({ 
        name: args.name || project.name, 
        materials: args.materials || project.materials 
      })),
    };
    
    writeFileSync(join(projectPath, 'versions', `v${newVersion}.json`), JSON.stringify(version, null, 2));
    
    // Update project
    project.currentVersion = newVersion;
    project.name = version.name;
    project.description = version.description;
    project.materials = version.materials;
    project.constraints = version.constraints;
    project.updatedAt = new Date().toISOString();
    project.versions = project.versions || [];
    project.versions.push({ version: newVersion, sha256: version.sha256, createdAt: version.createdAt });
    
    writeFileSync(projectFile, JSON.stringify(project, null, 2));
    
    return { projectId: args.projectId, version };
  }
);

projectMcpServer.tool(
  {
    name: 'get-project-version',
    description: 'Get specific project version',
    input: z.object({
      projectId: z.string(),
      version: z.number(),
    }),
  },
  async (args: { projectId: string; version: number }) => {
    const versionFile = join(PROJECT_ROOT, 'projects', args.projectId, 'versions', `v${args.version}.json`);
    if (!existsSync(versionFile)) {
      throw new Error(`Version not found: v${args.version}`);
    }
    return JSON.parse(readFileSync(versionFile, 'utf-8'));
  }
);

projectMcpServer.tool(
  {
    name: 'compare-project-versions',
    description: 'Compare two project versions',
    input: z.object({
      projectId: z.string(),
      versionA: z.number(),
      versionB: z.number(),
    }),
  },
  async (args: { projectId: string; versionA: number; versionB: number }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const executeTyped = async (toolName: string, args: any) => {
      const result = await (this as any).execute(toolName, args);
      return result as any;
    };
    
    const versionA = await executeTyped('get-project-version', { projectId: args.projectId, version: args.versionA });
    const versionB = await executeTyped('get-project-version', { projectId: args.projectId, version: args.versionB });
    
    // Simple comparison
    const changes = {
      nameChanged: versionA.name !== versionB.name,
      descriptionChanged: versionA.description !== versionB.description,
      materialsChanged: JSON.stringify(versionA.materials) !== JSON.stringify(versionB.materials),
      constraintsChanged: JSON.stringify(versionA.constraints) !== JSON.stringify(versionB.constraints),
    };
    
    return { versionA, versionB, changes };
  }
);

projectMcpServer.resource(
  {
    uri: 'blather://projects',
    name: 'All Projects Index',
    mimeType: 'application/json',
  },
  async () => {
    const projectsDir = join(PROJECT_ROOT, 'projects');
    if (!existsSync(projectsDir)) return { contents: [{ uri: 'blather://projects', text: '[]' }] };
    
    const projects = [];
    for (const dir of readdirSync(projectsDir, { withFileTypes: true })) {
      if (dir.isDirectory()) {
        const projectFile = join(projectsDir, dir.name, 'project.json');
        if (existsSync(projectFile)) {
          const project = JSON.parse(readFileSync(projectFile, 'utf-8'));
          projects.push({ id: project.id, name: project.name, currentVersion: project.currentVersion });
        }
      }
    }
    return { contents: [{ uri: 'blather://projects', text: JSON.stringify(projects, null, 2) }] };
  }
);