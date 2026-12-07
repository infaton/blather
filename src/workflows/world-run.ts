import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';

const WorldRunInput = z.object({
  projectId: z.string(),
  version: z.number(),
  config: z.object({
    roles: z.array(z.object({
      name: z.string(),
      goal: z.string(),
      style: z.string().optional(),
    })),
    rounds: z.number().min(1).max(10).default(3),
    model: z.string().default('qwen/qwen3-35b'),
    temperature: z.number().min(0).max(2).default(0.7),
    maxTokens: z.number().default(4000),
    case: z.string().optional(),
  }),
  mode: z.enum(['single', 'paired']).default('single'),
  arm: z.enum(['one', 'two']).optional(),
});

const WorldRunOutput = z.object({
  runId: z.string(),
  run: z.any(),
  receipts: z.array(z.string()),
});

export const worldRunWorkflow = createWorkflow({
  id: 'world-run',
  inputSchema: WorldRunInput,
  outputSchema: WorldRunOutput,
})
  .then(createStep({
    id: 'execute-full-cycle',
    inputSchema: WorldRunInput,
    outputSchema: WorldRunOutput,
    execute: async ({ inputData, mastra }) => {
      const codemode = mastra.getTool('codemode');
      if (!codemode) throw new Error('codemode tool not found');
      const result = await (codemode as any).execute({
        code: `
          // 1. Read project and version
          const project = await blather.tools.project.getProject({ projectId: $input.projectId });
          const version = await blather.tools.project.getProjectVersion({ projectId: $input.projectId, version: $input.version });
          
          // 2. Run world
          const run = await blather.tools.world.runWorld({
            projectId: $input.projectId,
            version: $input.version,
            config: $input.config,
            mode: $input.mode,
            arm: $input.arm,
          });
          
          // 3. Store memory episodes
          let episodeCount = 0;
          if (run.run.replicas) {
            for (const replica of run.run.replicas) {
              if (replica.rounds) {
                for (const round of replica.rounds) {
                  if (round.replicas) {
                    for (const roleResponse of round.replicas) {
                      await blather.tools.graphiti.addEpisode({
                        projectId: run.run.projectId || 'unknown',
                        runId: run.runId,
                        replicaId: replica.id,
                        round: round.round,
                        role: roleResponse.role,
                        content: roleResponse.content,
                        tokens: roleResponse.tokens,
                        timestamp: new Date().toISOString(),
                        metadata: { arm: replica.arm, model: $input.config.model }
                      });
                      episodeCount++;
                    }
                  }
                }
              }
            }
          }
          
          // 4. Export HTML
          const exportResult = await blather.tools.world.exportRunHtml({ 
            runId: run.runId, 
            format: 'full' 
          });
          
          // 5. A person must approve before HTML is published or anything is written out.
          const approved = false;
          
          // 6. Publish HTML
          let receipts = [];
          if (approved) {
            const published = await blather.tools.publishHtml({
              html: exportResult.html,
              title: \`Run: \${run.runId}\`,
              folders: ['desktop', 'cabinet', 'mirofish']
            });
            receipts = published.receipts;
          }
          
          return { runId: run.runId, run: run.run, receipts };
        `,
        input: inputData,
      });
      return result as { runId: string; run: any; receipts: string[] };
    },
  }))
  .commit();