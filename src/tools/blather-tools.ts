import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { createHash } from 'crypto';

const PROJECT_ROOT = '/Users/delovdelo/Project/Blather';
const OBSIDIAN_ROOT = '/Users/delovdelo/Obsidian/Blather';

function ensureDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true });
}

function resolvePath(relPath: string): string {
  if (relPath.startsWith('Obsidian/')) {
    return join(OBSIDIAN_ROOT, relPath.slice('Obsidian/'.length));
  }
  return join(PROJECT_ROOT, relPath);
}

function sha256Sync(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export const blatherTools = {
  calculateWsjf: createTool({
    id: 'calculate-wsjf',
    description: 'Calculate WSJF (Weighted Shortest Job First) for a task',
    inputSchema: z.object({
      userBusinessValue: z.number().min(1).max(10),
      timeCriticality: z.number().min(1).max(10),
      riskReduction: z.number().min(1).max(10),
      jobSize: z.number().min(1).max(10),
    }),
    execute: async ({ userBusinessValue, timeCriticality, riskReduction, jobSize }) => {
      const costOfDelay = userBusinessValue + timeCriticality + riskReduction;
      const wsjf = costOfDelay / jobSize;
      return { wsjf: Math.round(wsjf * 100) / 100, costOfDelay, jobSize };
    },
  }),

  selectNextRow: createTool({
    id: 'select-next-row',
    description: 'Select next available row from work queue based on WSJF and dependencies',
    inputSchema: z.object({
      queue: z.any(),
    }),
    execute: async ({ queue }) => {
      const rows = queue.rows || [];
      let available = rows.filter((r: any) =>
        r.status === 'В плане' || r.status === 'В работе'
      );

      available = available.filter((r: any) => {
        if (!r.dependsOn || r.dependsOn.length === 0) return true;
        return r.dependsOn.every((depId: number) => {
          const dep = rows.find((row: any) => row.id === depId);
          return dep && dep.status === 'Готово';
        });
      });

      if (available.length === 0) {
        return { selected: null, reason: 'No available rows' };
      }

      available.sort((a: any, b: any) => (b.wsjf || 0) - (a.wsjf || 0));
      return { selected: available[0], reason: 'Highest WSJF with satisfied dependencies' };
    },
  }),

  validateWorkQueue: createTool({
    id: 'validate-work-queue',
    description: 'Validate work-queue.json structure',
    inputSchema: z.object({
      queue: z.any(),
    }),
    execute: async ({ queue }) => {
      const required = ['project', 'state', 'rows'];
      const missing = required.filter(k => !(k in queue));
      return {
        valid: missing.length === 0,
        missing,
        rowsCount: queue.rows?.length || 0,
      };
    },
  }),

  formatHtmlReport: createTool({
    id: 'format-html-report',
    description: 'Format a standard HTML report for BLATHER',
    inputSchema: z.object({
      title: z.string(),
      sections: z.array(z.object({
        heading: z.string(),
        content: z.string(),
      })),
      timestamp: z.string().optional(),
      brand: z.string().default('BLATHER'),
    }),
    execute: async ({ title, sections, timestamp, brand }) => {
      const ts = timestamp || new Date().toISOString().slice(0, 16).replace('T', ' ');
      const logoPath = join(PROJECT_ROOT, 'assets/brand/blather-logo.jpg');
      const logoBase64 = existsSync(logoPath) ? readFileSync(logoPath).toString('base64') : '';
      
      const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${brand} — ${title} — ${ts}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; color: #1a1a1a; background: #fafafa; padding: 20px; }
    .container { max-width: 100%; margin: 0 auto; }
    header { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e0e0e0; }
    .logo { width: 48px; height: 48px; }
    h1 { font-size: 1.5rem; font-weight: 600; }
    .meta { color: #666; font-size: 0.875rem; margin-top: 4px; }
    .brand-tag { font-size: 0.75rem; color: #888; text-transform: uppercase; letter-spacing: 0.5px; }
    section { margin-bottom: 32px; }
    section h2 { font-size: 1.125rem; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #e0e0e0; }
    @media (max-width: 640px) { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="container">
    <header>
      ${logoBase64 ? `<img src="data:image/jpg;base64,${logoBase64}" alt="${brand}" class="logo">` : ''}
      <div>
        <h1>${brand} — ${title}</h1>
        <div class="meta">${ts}</div>
        <div class="brand-tag">Аналитика</div>
      </div>
    </header>
    ${sections.map(s => `<section><h2>${s.heading}</h2>${s.content}</section>`).join('')}
  </div>
</body>
</html>`;
      return { html, timestamp: ts };
    },
  }),

  readObsidianFile: createTool({
    id: 'read-obsidian-file',
    description: 'Read a file from Obsidian vault',
    inputSchema: z.object({
      path: z.string(),
    }),
    execute: async ({ path }) => {
      const fullPath = resolvePath(path);
      if (!existsSync(fullPath)) {
        throw new Error(`File not found: ${fullPath}`);
      }
      return { content: readFileSync(fullPath, 'utf-8'), path: fullPath };
    },
  }),

  writeObsidianFile: createTool({
    id: 'write-obsidian-file',
    description: 'Write a file to Obsidian vault',
    inputSchema: z.object({
      path: z.string(),
      content: z.string(),
    }),
    execute: async ({ path, content }) => {
      const fullPath = resolvePath(path);
      ensureDir(fullPath);
      writeFileSync(fullPath, content);
      return { success: true, path: fullPath, bytes: Buffer.byteLength(content, 'utf-8') };
    },
  }),

  appendObsidianLog: createTool({
    id: 'append-obsidian-log',
    description: 'Append a timestamped entry to a log file in Obsidian',
    inputSchema: z.object({
      path: z.string(),
      content: z.string(),
    }),
    execute: async ({ path, content }) => {
      const fullPath = resolvePath(path);
      ensureDir(fullPath);
      const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
      const entry = `\n## ${timestamp}\n${content}\n`;
      writeFileSync(fullPath, entry, { flag: 'a' });
      return { success: true, path: fullPath };
    },
  }),

  publishHtml: createTool({
    id: 'publish-html',
    description: 'Publish HTML to Desktop, Cabinet, MiroFish folders',
    inputSchema: z.object({
      html: z.string(),
      title: z.string(),
      folders: z.array(z.enum(['desktop', 'cabinet', 'mirofish'])).default(['desktop', 'cabinet', 'mirofish']),
    }),
    execute: async ({ html, title, folders }) => {
      const receipts: string[] = [];
      const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const safeTitle = title.replace(/[<>:"|?*]/g, '_');
      const filename = `${title} — ${timestamp}.html`;

      if (folders.includes('desktop')) {
        const path = join('/Users/delovdelo/Desktop', filename);
        writeFileSync(path, html);
        receipts.push(`desktop:${path}`);
      }
      if (folders.includes('cabinet')) {
        const dir = '/Users/delovdelo/Кабинет/Blather/Дашборды';
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        const path = join(dir, filename);
        writeFileSync(path, html);
        receipts.push(`cabinet:${path}`);
      }
      if (folders.includes('mirofish')) {
        const dir = '/Users/delovdelo/Desktop/MiroFish/Blather';
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        const path = join(dir, filename);
        writeFileSync(path, html);
        receipts.push(`mirofish:${path}`);
      }
      return { receipts, timestamp };
    },
  }),

  readWorkQueue: createTool({
    id: 'read-work-queue',
    description: 'Read work-queue.json from Requirements',
    inputSchema: z.object({}),
    execute: async () => {
      const path = join(PROJECT_ROOT, 'Requirements/work-queue.json');
      if (!existsSync(path)) {
        throw new Error(`Work queue not found: ${path}`);
      }
      return JSON.parse(readFileSync(path, 'utf-8'));
    },
  }),

  writeWorkQueue: createTool({
    id: 'write-work-queue',
    description: 'Write work-queue.json to Requirements',
    inputSchema: z.object({
      queue: z.any(),
    }),
    execute: async ({ queue }) => {
      const path = join(PROJECT_ROOT, 'Requirements/work-queue.json');
      writeFileSync(path, JSON.stringify(queue, null, 2));
      return { success: true, path };
    },
  }),

  createSha256: createTool({
    id: 'create-sha256',
    description: 'Create SHA256 hash of content',
    inputSchema: z.object({
      content: z.string(),
    }),
    execute: async ({ content }) => {
      return { sha256: sha256Sync(content) };
    },
  }),
};