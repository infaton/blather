import { Automaton } from './src/local/automaton.js';
import { LocalEventStore } from './src/local/event-bus.js';
import { z } from 'zod';

async function testValidation() {
  console.log('Creating automaton...');
  const automaton = new Automaton(new LocalEventStore('/tmp/test-automaton-debug-' + Date.now()));

  const processDef = {
    id: 'validated-process',
    name: 'Validated Process',
    steps: [
      {
        id: 'step1',
        name: 'Step with schema',
        fn: async (results) => ({ output: 'ok' }),
        inputSchema: z.object({ required: z.string() }),
        retryable: false,
      },
    ],
    qualityGates: [],
    retryPolicy: { maxAttempts: 1, baseDelayMs: 10, maxDelayMs: 100, backoffMultiplier: 1 },
    timeoutMs: 5000,
  };

  automaton.registerProcess(processDef);

  const sourceEvent = {
    id: 'source-1',
    type: 'source.event',
    payload: {},
    quality: { score: 1, passed: true, gates: [] },
    meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 },
  };

  console.log('Running process...');
  const result = await automaton.runProcess('validated-process', sourceEvent, 'target.event', {
    maxAttempts: 1,
  });

  console.log('Result:', JSON.stringify(result, null, 2));
  console.log('Success:', result.success);
  console.log('Error:', result.error);
}

testValidation().catch(console.error);