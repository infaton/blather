import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';

const ProjectCreationInput = z.object({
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
    model: z.string().default('qwen/qwen3-35b'),
  }).optional(),
});

const ProjectCreationOutput = z.object({
  projectId: z.string(),
  project: z.any(),
  version: z.any(),
  receipts: z.array(z.string()),
  selectedRow: z.any().nullable(),
});

export const projectCreationWorkflow = createWorkflow({
  id: 'project-creation',
  inputSchema: ProjectCreationInput,
  outputSchema: ProjectCreationOutput,
})
  .then(createStep({
    id: 'execute-full-cycle',
    inputSchema: z.object({
      name: z.string(),
      description: z.string().optional(),
      materials: z.array(z.any()).optional(),
      constraints: z.any().optional(),
    }),
    outputSchema: z.object({ projectId: z.string(), project: z.any(), version: z.any(), receipts: z.array(z.string()), selectedRow: z.any().nullable() }),
    execute: async ({ inputData, mastra }) => {
      const codemode = mastra.getTool('codemode');
      if (!codemode) throw new Error('codemode tool not found');
      const result = await (codemode as any).execute({
        code: `
          // 1. Create project
          const project = await palaver.tools.project.createProject({
            name: $input.name,
            description: $input.description,
            materials: $input.materials,
            constraints: $input.constraints,
          });
          
          // 2. Select next row for this project
          const queue = await palaver.tools.readWorkQueue({});
          const rows = queue.rows || [];
          const projectRows = rows.filter((r: any) => r.projectId === project.projectId && (r.status === 'В плане' || r.status === 'В работе'));
          let selectedRow = null;
          if (projectRows.length > 0) {
            projectRows.sort((a: any, b: any) => (b.wsjf || 0) - (a.wsjf || 0));
            selectedRow = projectRows[0];
            
            // 3. Update queue
            const row = queue.rows.find((r: any) => r.id === selectedRow.id);
            if (row) {
              row.status = 'В работе';
              row.startedAt = new Date().toISOString();
              await palaver.tools.writeWorkQueue({ queue });
            }
          }
          
          // 4. Publish project
          const html = \`<html><body><h1>PALAVER Project: \${project.project.name}</h1><p>\${project.project.description || ''}</p><p>Version: \${project.version.version}</p><p>SHA256: \${project.version.sha256}</p></body></html>\`;
          const published = await palaver.tools.publishHtml({
            html,
            title: \`Проект: \${project.project.name}\`,
            folders: ['desktop', 'cabinet', 'mirofish']
          });
          
          return { projectId: project.projectId, project: project.project, version: project.version, receipts: published.receipts, selectedRow };
        `,
        input: inputData,
      });
      return result as { projectId: string; project: any; version: any; receipts: string[]; selectedRow: any };
    },
  }))
  .commit();