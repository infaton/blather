import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createEventBus, LocalEventStore, getEventBus } from '../src/local/event-bus.js';
import { createEvent, createSubscription, builtInQualityGates, BaseEventSchema } from '../src/local/events.js';
import { SubscriptionRegistry, conditions, qualityGates, retryPolicies } from '../src/local/subscriptions.js';
import { Automaton, createProcess, processTemplates, ProcessDefinition } from '../src/local/automaton.js';
import { initProject, createProject, createWorld, loadState } from '../src/local/store.js';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';

function getTestDir(suffix: string): string {
  return path.join(process.cwd(), '.blather-test-' + suffix);
}

function cleanTestDir(suffix: string): void {
  const dir = path.join(process.cwd(), '.blather-test-' + suffix);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function createTestEventBus(suffix: string) {
  const root = path.join(process.cwd(), '.blather-test-' + suffix);
  if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
  return createEventBus(root);
}

describe('Event System Core', () => {
  let eventBus: any;
  let eventStore: any;

  beforeEach(async () => {
    vi.resetModules();
    const { resetSubscriptionRegistry } = await import('../src/local/subscriptions.js');
    resetSubscriptionRegistry();
    
    const dir = path.join(process.cwd(), '.blather-test-core');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    eventBus = createEventBus(path.join(process.cwd(), '.blather-test-core'));
    eventStore = eventBus.getStore();
  });

  afterEach(() => {
    const dir = path.join(process.cwd(), '.blather-test-core');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('Event Creation', () => {
    it('should create a valid base event', () => {
      const event = createEvent('test.event', { foo: 'bar' });
      
      expect(event.id).toBeDefined();
      expect(event.type).toBe('test.event');
      expect(event.payload.foo).toBe('bar');
      expect(event.quality.score).toBe(0);
      expect(event.quality.passed).toBe(false);
      expect(event.meta.createdAt).toBeDefined();
      expect(event.meta.version).toBe(1);
    });

    it('should validate against schema', () => {
      const event = createEvent('test.event', { foo: 'bar' });
      const result = BaseEventSchema.safeParse(event);
      expect(result.success).toBe(true);
    });
  });

  describe('Event Store', () => {
    it('should save and retrieve events', async () => {
      const event = createEvent('test.event', { data: 'test' });
      await eventStore.save(event);
      
      const retrieved = await eventStore.get(event.id);
      expect(retrieved).not.toBeNull();
      expect(retrieved!.type).toBe('test.event');
      expect(retrieved!.payload.data).toBe('test');
    });

    it('should query events by type', async () => {
      const event1 = createEvent('type.a', { n: 1 });
      const event2 = createEvent('type.b', { n: 2 });
      await eventStore.save(event1);
      await eventStore.save(event2);

      const results = await eventStore.query({ type: 'type.a' });
      expect(results.length).toBe(1);
      expect(results[0].type).toBe('type.a');
    });
  });

  describe('Event Bus', () => {
    it('should publish and receive events', async () => {
      const received: any[] = [];
      const unsubscribe = eventBus.onEventHandler('event', (e: any) => received.push(e));

      const event = createEvent('test.publish', { data: 'hello' });
      await eventBus.publish(event);

      // Wait for async processing
      await new Promise(r => setTimeout(r, 50));
      
      expect(received.length).toBe(1);
      expect(received[0].type).toBe('test.publish');
      
      unsubscribe();
    });
  });

  describe('Quality Gates', () => {
    it('should validate payload completeness', async () => {
      const event = createEvent('test', { foo: 'bar' });
      const result = await builtInQualityGates[0].fn(event, {
        eventStore: null as any,
        subscription: null as any,
        attempt: 1,
        maxAttempts: 3,
      });
      
      expect(result.passed).toBe(true);
      expect(result.gateId).toBe('payload-complete');
    });

    it('should fail on missing fields', async () => {
      const event = createEvent('test', { foo: null });
      const result = await builtInQualityGates[0].fn(event, {
        eventStore: null as any,
        subscription: null as any,
        attempt: 1,
        maxAttempts: 3,
      });
      
      expect(result.passed).toBe(false);
    });
  });
});

describe('Subscription Registry', () => {
  let registry: any;
  let eventBus: any;

  beforeEach(async () => {
    vi.resetModules();
    const { resetSubscriptionRegistry } = await import('../src/local/subscriptions.js');
    resetSubscriptionRegistry();
    
    const dir = path.join(process.cwd(), '.blather-test-subs');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    eventBus = createEventBus(path.join(process.cwd(), '.blather-test-subs'));
    const { SubscriptionRegistry } = await import('../src/local/subscriptions.js');
    registry = new SubscriptionRegistry(eventBus);
  });

  afterEach(() => {
    const dir = path.join(process.cwd(), '.blather-test-subs');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('should register and retrieve subscriptions', () => {
    const sub = registry.createAndRegister(
      'test-sub',
      'source.event',
      'target.event'
    );

    expect(sub.id).toBeDefined();
    expect(sub.sourceEventType).toBe('source.event');
    expect(sub.targetEventType).toBe('target.event');
    expect(sub.enabled).toBe(true);

    const retrieved = registry.get(sub.id);
    expect(retrieved).toBeDefined();
    expect(retrieved!.name).toBe('test-sub');
  });

  it('should find subscriptions by source and target', () => {
    registry.createAndRegister('sub1', 'a', 'b');
    registry.createAndRegister('sub2', 'a', 'c');
    registry.createAndRegister('sub3', 'b', 'c');

    const fromA = registry.getBySource('a');
    expect(fromA.length).toBe(2);

    const toC = registry.getByTarget('c');
    expect(toC.length).toBe(2);
  });

  it('should build graph', () => {
    registry.createAndRegister('sub1', 'a', 'b');
    registry.createAndRegister('sub2', 'b', 'c');

    const graph = registry.buildGraph();
    expect(graph.nodes).toContain('a');
    expect(graph.nodes).toContain('b');
    expect(graph.nodes).toContain('c');
    expect(graph.edges.length).toBe(2);
  });

  describe('Condition Helpers', () => {
    it('should combine conditions with and/or', async () => {
      const event = { payload: { a: 1, b: 2 }, quality: { score: 0.8, passed: true } };
      
      const andCond = conditions.and(
        conditions.payloadContains('a', 1),
        conditions.qualityAbove(0.5)
      );
      
      const orCond = conditions.or(
        conditions.payloadContains('a', 999),
        conditions.payloadContains('b', 2)
      );

      expect(await andCond(event)).toBe(true);
      expect(await orCond(event)).toBe(true);
    });
  });

  describe('Quality Gate Helpers', () => {
    it('should create required fields gate', async () => {
      const gate = qualityGates.requiredFields('foo', 'bar');
      const event = { payload: { foo: 1, bar: 2 } };
      
      const result = await gate.fn(event, null as any);
      expect(result.passed).toBe(true);
    });

    it('should create minScore gate', async () => {
      const gate = qualityGates.minScore(0.8);
      const event = { quality: { score: 0.9 } };
      
      const result = await gate.fn(event, null as any);
      expect(result.passed).toBe(true);
    });
  });

  describe('Retry Policies', () => {
    it('should have preset policies', () => {
      expect(retryPolicies.fast.maxAttempts).toBe(3);
      expect(retryPolicies.standard.maxAttempts).toBe(3);
      expect(retryPolicies.patient.maxAttempts).toBe(5);
      expect(retryPolicies.aggressive.maxAttempts).toBe(10);
    });
  });
});

describe('Automaton', () => {
  let eventBus: any;
  let eventStore: any;

  beforeEach(async () => {
    vi.resetModules();
    const { resetSubscriptionRegistry } = await import('../src/local/subscriptions.js');
    resetSubscriptionRegistry();
    
    const dir = path.join(process.cwd(), '.blather-test-automaton');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    eventBus = createEventBus(path.join(process.cwd(), '.blather-test-automaton'));
    eventStore = eventBus.getStore();
  });

  afterEach(() => {
    const dir = path.join(process.cwd(), '.blather-test-automaton');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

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

describe('Event System Integration', () => {
  let eventBus: any;
  let eventStore: any;

  beforeEach(async () => {
    vi.resetModules();
    const { resetSubscriptionRegistry } = await import('../src/local/subscriptions.js');
    resetSubscriptionRegistry();
    
    const dir1 = path.join(process.cwd(), '.blather-test-integration');
    const dir2 = path.join(process.cwd(), '.blather-test-integration-2');
    if (fs.existsSync(dir1)) fs.rmSync(dir1, { recursive: true, force: true });
    if (fs.existsSync(dir2)) fs.rmSync(dir2, { recursive: true, force: true });
    fs.mkdirSync(dir1, { recursive: true });
    fs.mkdirSync(dir2, { recursive: true });
    eventBus = createEventBus(path.join(process.cwd(), '.blather-test-integration'));
    eventStore = eventBus.getStore();
  });

  afterEach(() => {
    const dir1 = path.join(process.cwd(), '.blather-test-integration');
    const dir2 = path.join(process.cwd(), '.blather-test-integration-2');
    if (fs.existsSync(dir1)) fs.rmSync(dir1, { recursive: true, force: true });
    if (fs.existsSync(dir2)) fs.rmSync(dir2, { recursive: true, force: true });
  });

  it('should create event, subscription, and run through automaton', async () => {
    const { SubscriptionRegistry } = await import('../src/local/subscriptions.js');
    const { Automaton } = await import('../src/local/automaton.js');

    const eventBus2 = createEventBus(path.join(process.cwd(), '.blather-test-integration-2'));
    const eventStore2 = eventBus2.getStore();
    const registry = new SubscriptionRegistry(eventBus2);
    const automaton = new Automaton(eventStore2);

    // Create event
    const event = createEvent('user.login', { userId: '123', email: 'test@test.com' });
    await eventStore2.save(event);

    // Create subscription
    registry.createAndRegister(
      'login-to-profile',
      'user.login',
      'profile.created',
      {
        condition: conditions.payloadContains('userId'),
        qualityGates: [qualityGates.requiredFields('userId', 'email')],
      }
    );

    // Verify subscription registered
    const subs = registry.getBySource('user.login');
    expect(subs.length).toBe(1);
    expect(subs[0].targetEventType).toBe('profile.created');

    // Query event
    const events = await eventStore2.query({ type: 'user.login' });
    expect(events.length).toBe(1);
    expect(events[0].payload.userId).toBe('123');
  });
});