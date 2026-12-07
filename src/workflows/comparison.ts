import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';

const ComparisonInput = z.object({
  type: z.enum(['runs', 'cases', 'projects', 'memory-backends']),
  idA: z.string(),
  idB: z.string(),
  projectId: z.string().optional(),
});

const ComparisonOutput = z.object({
  comparison: z.any(),
  receipts: z.array(z.string()),
});

export const comparisonWorkflow = createWorkflow({
  id: 'comparison',
  inputSchema: ComparisonInput,
  outputSchema: ComparisonOutput,
})
  .then(createStep({
    id: 'execute-comparison',
    inputSchema: ComparisonInput,
    outputSchema: ComparisonOutput,
    execute: async ({ inputData, mastra }) => {
      const codemode = mastra.getTool('codemode');
      if (!codemode) throw new Error('codemode tool not found');
      const result = await (codemode as any).execute({
        code: `
          let comparison;
          
          if ($input.type === 'runs') {
            comparison = { type: 'runs', idA: $input.idA, idB: $input.idB, status: 'not-run' };
          } else if ($input.type === 'cases') {
            comparison = await blather.tools.cabinet.compareCases({
              caseIdA: $input.idA,
              caseIdB: $input.idB,
              compare: 'all'
            });
          } else if ($input.type === 'projects') {
            comparison = await blather.tools.project.compareProjectVersions({
              projectId: $input.projectId,
              versionA: parseInt($input.idA),
              versionB: parseInt($input.idB),
            });
          } else if ($input.type === 'memory-backends') {
            comparison = await blather.tools.memory.compareMemoryBackends({
              runIdA: $input.idA,
              runIdB: $input.idB,
              replicaIdA: 'replica-1',
              replicaIdB: 'replica-1',
            });
          }
          
          // Publish comparison
          const html = \`<html><body><h1>BLATHER Comparison</h1><pre>\${JSON.stringify(comparison, null, 2)}</pre></body></html>\`;
          const published = await blather.tools.publishHtml({
            html,
            title: \`Comparison: \${$input.type}\`,
            folders: ['desktop', 'cabinet', 'mirofish']
          });
          
          return { comparison, receipts: published.receipts };
        `,
        input: inputData,
      });
      return result as { comparison: any; receipts: string[] };
    },
  }))
  .commit();