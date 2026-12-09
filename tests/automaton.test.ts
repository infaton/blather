import { describe, it, expect } from 'vitest';
import { Automaton, getAutomaton, createAutomaton, createProcess, processTemplates } from '../src/local/automaton.js';
import { LocalEventStore } from '../src/local/event-bus.js';
import { v4 as uuidv4 } from 'uuid';

// Simple validation function instead of zod
const createValidator = (schema: Record<string, (val: any) => boolean>) => ({
  safeParse: (data: any) => {
    for (const [key, validator] of Object.entries(schema)) {
      if (!validator(data[key])) {
        return { success: false, error: { message: `Validation failed for ${key}` } };
      }
    }
    return { success: true };
  }
});

describe('Automaton Core', () => {
  describe('Automaton Core', () => {
    it('should register and run a simple process', async () => {
      const automaton = new Automaton(new LocalEventStore('/tmp/test-automaton-' + Date.now()));
      
      const processDef = {
        id: 'test-process',
        name: 'Test Process',
        description: 'Test',
        steps: [
          {
            id: 'step1',
            name: 'Step 1',
            fn: async (results: any) => {
              return { step1: 'done' };
            },
            retryable: true,
          },
          {
            id: 'step2',
            name: 'Step 2',
            fn: async (results: any) => {
              return { step2: 'done' };
            },
            retryable: true,
          },
        ],
        qualityGates: [],
        retryPolicy: { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100, backoffMultiplier: 1 },
        timeoutMs: 5000,
      };

      const sourceEvent: any = {
        id: 'source-1',
        type: 'source.event',
        payload: { initial: true },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 },
      };

      automaton.registerProcess(processDef);

      const result = await automaton.runProcess('test-process', sourceEvent, 'target.event', {
        maxAttempts: 1,
      });

      expect(result.success).toBe(true);
      expect(result.stepResults).toHaveProperty('step1');
      expect(result.stepResults).toHaveProperty('step2');
    });

    it('should handle step validation', async () => {
      const automaton = new Automaton(new LocalEventStore('/tmp/test-automaton-' + Date.now()));
      
      const processDef = {
        id: 'validated-process',
        name: 'Validated Process',
        steps: [
          {
            id: 'step1',
            name: 'Step with schema',
            fn: async (results: any) => ({ output: 'ok' }),
            inputSchema: createValidator({ required: (val: any) => typeof val === 'string' }),
            retryable: false,
          },
        ],
        qualityGates: [],
        retryPolicy: { maxAttempts: 1, baseDelayMs: 10, maxDelayMs: 100, backoffMultiplier: 1 },
        timeoutMs: 5000,
      };

      automaton.registerProcess(processDef);

      const sourceEvent: any = {
        id: 'source-1',
        type: 'source.event',
        payload: {},
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 },
      };

      const result = await automaton.runProcess('validated-process', sourceEvent, 'target.event', {
        maxAttempts: 1,
      });

      // Should fail due to missing required field
      expect(result.success).toBe(false);
    });

    it('should run quality gates', async () => {
      const automaton = new Automaton(new LocalEventStore('/tmp/test-automaton-' + Date.now()));
      
      const processDef = {
        id: 'gate-test',
        name: 'Gate Test',
        steps: [
          {
            id: 'step1',
            name: 'Step 1',
            fn: async (results: any) => {
              return { output: 'ok' };
            },
            retryable: true,
          },
        ],
        qualityGates: [
          {
            id: 'test-gate',
            name: 'Test Gate',
            description: 'Test gate',
            required: true,
            weight: 1,
            fn: async (event: any) => ({
              passed: true,
              score: 1,
              gateId: 'test-gate',
            }),
          },
        ],
        retryPolicy: { maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100, backoffMultiplier: 1 },
        timeoutMs: 5000,
      };

      automaton.registerProcess(processDef);

      const sourceEvent: any = {
        id: 'source-1',
        type: 'source.event',
        payload: { initial: true },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 },
      };

      const result = await automaton.runProcess('gate-test', sourceEvent, 'target.event', {
        maxAttempts: 1,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Process Templates', () => {
    it('should create process with templates', () => {
      const process = createProcess('Test', [
        { id: 's1', name: 'Step 1', fn: async () => ({ ok: true }), retryable: true },
      ]);

      expect(process.id).toBeDefined();
      expect(process.name).toBe('Test');
      expect(process.steps.length).toBe(1);
    });

    it('should create process with transform template', () => {
      const process = processTemplates.transform([
        { id: 's1', name: 'Transform', fn: async () => ({ transformed: true }), retryable: true },
      ]);

      expect(process.name).toBe('Transform');
      expect(process.steps.length).toBe(1);
    });
  });

  describe('Step Builders', () => {
    it('should create agent step', () => {
      const step = Automaton.createAgentStep('agent1', 'Agent Step', async (input) => ({ result: 'ok' }));
      expect(step.id).toBe('agent1');
      expect(step.name).toBe('Agent Step');
    });

    it('should create transform step', () => {
      const step = Automaton.createTransformStep('transform1', 'Transform', (input) => ({ transformed: input.value * 2 }));
      expect(step.id).toBe('transform1');
      expect(step.name).toBe('Transform');
    });

    it('should create gate step', () => {
      const step = Automaton.createGateStep('gate1', 'Quality Gate', (results) => results.value > 0);
      expect(step.id).toBe('gate1');
      expect(step.name).toBe('Quality Gate');
    });

    it('should create sub-process step', () => {
      const automaton = new Automaton(new LocalEventStore('/tmp/test-' + Date.now()));
      const step = Automaton.createSubProcessStep('sub1', 'Sub Process', 'sub-process-id', automaton);
      expect(step.id).toBe('sub1');
      expect(step.name).toBe('Sub Process');
    });
  });
});