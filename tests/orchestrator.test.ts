import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { createEventBus, getEventBus, EventBus } from '../src/local/event-bus.js';
import { Orchestrator, getOrchestrator, createOrchestrator, OrchestratorConfig, Task } from '../src/local/orchestrator.js';
import { createEventBus as createEventBusFn } from '../src/local/event-bus.js';
import { createEvent } from '../src/local/events.js';
import { OrchestratorConfig, Task, AgentStatus } from '../src/local/orchestrator.js';
import { v4 as uuidv4 } from 'uuid';
import { SubscriptionRegistry } from '../src/local/subscriptions.js';
import { createProcess, processTemplates } from '../src/local/automaton.js';
import { agentTemplates } from '../src/local/agent-handler.js';

describe('Orchestrator Core', () => {
  let orchestrator: any;
  let eventBus: any;

  beforeEach(async () => {
    vi.resetModules();
    const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
    orchestrator = createOrch();
  });

  afterEach(async () => {
    if (orchestrator && orchestrator.state.status !== 'stopped') {
      await orchestrator.stop();
    }
    vi.resetModules();
  });

  describe('Orchestrator Lifecycle', () => {
    it('should start and stop correctly', async () => {
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      const orch = createOrch({ autoStartAgents: false });
      
      await orch.start();
      expect(orch.state.status).toBe('running');
      expect(orch.state.startTime).toBeDefined();
      
      await orch.stop();
      expect(orch.state.status).toBe('stopped');
    });

    it('should not start twice', async () => {
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      const orch = createOrch();
      
      await orch.start();
      await orch.start(); // Should not throw
      expect(orch.state.status).toBe('running');
      
      await orch.stop();
    });

    it('should restart correctly', async () => {
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      const orch = createOrch({ autoStartAgents: false });
      
      await orch.start();
      expect(orch.state.status).toBe('running');
      
      await orch.restart();
      expect(orch.state.status).toBe('running');
      
      await orch.stop();
    });
  });

  describe('Agent Management', () => {
    let orch: any;

    beforeEach(async () => {
      vi.resetModules();
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      orch = createOrch({ autoStartAgents: false });
    });

    afterEach(async () => {
      if (orch && orch.state.status !== 'stopped') {
        await orch.stop();
      }
    });

    it('should register and unregister agents', async () => {
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      const orch = createOrch({ autoStartAgents: false });
      
      await orch.registerAgent({ config: { name: 'test-agent', description: 'Test', subscriptions: [] } });
      
      const agent = orch.getAgentStatus('test-agent');
      expect(agent).toBeDefined();
      expect(agent!.name).toBe('test-agent');
      expect(agent!.status).toBe('idle');
      
      await orch.unregisterAgent('test-agent');
      expect(orch.getAgentStatus('test-agent')).toBeUndefined();
    });

    it('should find subscriptions by source and target', async () => {
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      const { createEventBus } = await import('../src/local/event-bus.js');
      const testRoot = '/tmp/test-subscriptions-' + Date.now();
      const bus = createEventBus(testRoot);
      const registry = new SubscriptionRegistry(bus);
      
      registry.createAndRegister('sub1', 'a', 'b');
      registry.createAndRegister('sub2', 'a', 'c');
      registry.createAndRegister('sub3', 'b', 'c');

      const fromA = registry.getBySource('a');
      expect(fromA.length).toBe(2);

      const toC = registry.getByTarget('c');
      expect(toC.length).toBe(2);
    });

    it('should build graph', async () => {
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      const { createEventBus } = await import('../src/local/event-bus.js');
      const testRoot = '/tmp/test-subscriptions-' + Date.now();
      const bus = createEventBus(testRoot);
      const registry = new SubscriptionRegistry(bus);
      
      registry.createAndRegister('sub1', 'a', 'b');
      registry.createAndRegister('sub2', 'b', 'c');

      const graph = registry.buildGraph();
      expect(graph.nodes).toContain('a');
      expect(graph.nodes).toContain('b');
      expect(graph.nodes).toContain('c');
      expect(graph.edges.length).toBe(2);
    });
  });

  describe('Automaton', () => {
    it('should create process with templates', () => {
      const process = createProcess('Test', [
        { id: 's1', name: 'Step 1', fn: async () => ({ ok: true }), retryable: true },
      ]);

      expect(process.id).toBeDefined();
      expect(process.name).toBe('Test');
      expect(process.steps.length).toBe(1);
    });

    it('should create process with templates', () => {
      const process = processTemplates.transform([
        { id: 's1', name: 'Transform', fn: async () => ({ transformed: true }), retryable: true },
      ]);

      expect(process.name).toBe('Transform');
      expect(process.steps.length).toBe(1);
    });
  });

  describe('Agent Integration', () => {
    it('should integrate with agent templates', async () => {
      const { createOrchestrator: createOrch } = await import('../src/local/orchestrator.js');
      const orch = createOrch({ autoStartAgents: false });
      
      // Register a logger agent
      const loggerConfig = {
        name: 'test-logger',
        description: 'Test logger',
        subscriptions: [
          {
            eventType: '*',
            handler: async (event: any) => [
              { type: 'log', payload: `Event: ${event.type} - ${JSON.stringify(event.payload).slice(0, 200)}` },
            ],
          },
        ],
      };
      
      await orch.registerAgent({ config: { name: 'test-logger', description: 'Test logger', subscriptions: [] } });
      
      const subs = orch.getAgentStatus('test-logger');
      expect(subs).toBeDefined();
      expect(subs!.name).toBe('test-logger');
    });
  });
});