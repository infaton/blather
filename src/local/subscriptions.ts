import { EventBus, LocalEventStore, getEventBus, createEventBus } from './event-bus.js';
import {
  Subscription,
  QualityGate,
  QualityGateResult,
  QualityGateContext,
  SubscriptionConditionFn,
  ConditionContext,
  RetryPolicy,
  createSubscription as createSub,
  builtInQualityGates,
  BaseEvent,
  EventStore,
} from './events.js';
import { loadState, saveState, stateFile } from './store.js';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';

// ============================================================
// SUBSCRIPTION REGISTRY — управляет всеми подписками в системе
// ============================================================

export class SubscriptionRegistry {
  private bus: EventBus;
  private store: EventStore;
  private subscriptionsFile: string;
  private registry: Map<string, Subscription> = new Map();
  private bySource: Map<string, Set<string>> = new Map();
  private byTarget: Map<string, Set<string>> = new Map();
  private listeners: Map<string, Set<Function>> = new Map();

  constructor(bus: EventBus) {
    this.bus = bus;
    this.store = bus.getStore();
    // Get root from the store (LocalEventStore has root property)
    const root = (this.store as any).root || process.cwd();
    this.subscriptionsFile = path.join(root, '.blather', 'subscriptions.json');
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.subscriptionsFile)) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.subscriptionsFile, 'utf-8'));
      for (const sub of data) {
        this.registerInternal(sub);
      }
    } catch (e) {
      console.error('[SubscriptionRegistry] Failed to load subscriptions:', e);
    }
  }

  private save(): void {
    const data = Array.from(this.registry.values());
    fs.writeFileSync(this.subscriptionsFile, JSON.stringify(data, null, 2));
  }

  private registerInternal(sub: Subscription): void {
    this.registry.set(sub.id, sub);
    if (!this.bySource.has(sub.sourceEventType)) {
      this.bySource.set(sub.sourceEventType, new Set());
    }
    this.bySource.get(sub.sourceEventType)!.add(sub.id);

    if (!this.byTarget.has(sub.targetEventType)) {
      this.byTarget.set(sub.targetEventType, new Set());
    }
    this.byTarget.get(sub.targetEventType)!.add(sub.id);

    // Also register in EventBus
    this.bus.registerSubscription(sub);
  }

  register(sub: Subscription): void {
    this.registerInternal(sub);
    this.save();
    this.emit('registered', sub);
  }

  unregister(id: string): boolean {
    const sub = this.registry.get(id);
    if (!sub) return false;

    this.registry.delete(id);
    this.bySource.get(sub.sourceEventType)?.delete(id);
    this.byTarget.get(sub.targetEventType)?.delete(id);
    this.bus.unregisterSubscription(id);
    this.save();
    this.emit('unregistered', sub);
    return true;
  }

  get(id: string): Subscription | undefined {
    return this.registry.get(id);
  }

  getAll(): Subscription[] {
    return Array.from(this.registry.values());
  }

  getBySource(sourceEventType: string): Subscription[] {
    const ids = this.bySource.get(sourceEventType) || new Set();
    return Array.from(ids).map(id => this.registry.get(id)!).filter(Boolean);
  }

  getByTarget(targetEventType: string): Subscription[] {
    const ids = this.byTarget.get(targetEventType) || new Set();
    return Array.from(ids).map(id => this.registry.get(id)!).filter(Boolean);
  }

  getDownstream(eventType: string, visited = new Set<string>()): Subscription[] {
    if (visited.has(eventType)) return [];
    visited.add(eventType);

    const direct = this.getBySource(eventType);
    const indirect = direct.flatMap(sub =>
      this.getDownstream(sub.targetEventType, new Set(visited))
    );
    return [...direct, ...indirect];
  }

  getUpstream(eventType: string, visited = new Set<string>()): Subscription[] {
    if (visited.has(eventType)) return [];
    visited.add(eventType);

    const direct = this.getByTarget(eventType);
    const indirect = direct.flatMap(sub =>
      this.getUpstream(sub.sourceEventType, new Set(visited))
    );
    return [...direct, ...indirect];
  }

  // EventEmitter-like interface
  on(event: string, listener: Function): void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
  }

  off(event: string, listener: Function): void {
    this.listeners.get(event)?.delete(listener);
  }

  private emit(event: string, ...args: unknown[]): void {
    this.listeners.get(event)?.forEach(fn => fn(...args));
  }

  // Helper to create and register a subscription in one call
  createAndRegister(
    name: string,
    sourceEventType: string,
    targetEventType: string,
    options: {
      condition?: (source: any, ctx: { eventStore: any; subscription: any }) => boolean | Promise<boolean>;
      qualityGates?: any[];
      retryPolicy?: Partial<any>;
      enabled?: boolean;
    } = {}
  ): Subscription {
    const sub = {
      id: uuidv4(),
      name,
      sourceEventType,
      targetEventType,
      condition: options.condition || (() => true),
      qualityGates: options.qualityGates || [],
      retryPolicy: {
        maxAttempts: 3,
        baseDelayMs: 1000,
        maxDelayMs: 30000,
        backoffMultiplier: 2,
        ...options.retryPolicy,
      },
      enabled: options.enabled !== false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as Subscription;

    this.registerInternal(sub);
    this.save();
    return sub;
  }

  // Build event graph for visualization
  buildGraph(): { nodes: string[]; edges: { from: string; to: string; subscription: string }[] } {
    const nodes = new Set<string>();
    const edges: { from: string; to: string; subscription: string }[] = [];

    for (const sub of this.registry.values()) {
      nodes.add(sub.sourceEventType);
      nodes.add(sub.targetEventType);
      edges.push({
        from: sub.sourceEventType,
        to: sub.targetEventType,
        subscription: sub.id,
      });
    }

    return {
      nodes: Array.from(nodes),
      edges,
    };
  }
}

// ============================================================
// CONDITION HELPERS — готовые условия для подписок
// ============================================================

export const conditions = {
  always: (): boolean => true,

  payloadContains: (key: string, value?: unknown) =>
    async (event: any) => {
      if (!(key in event.payload)) return false;
      if (value === undefined) return true;
      return event.payload[key] === value;
    },

  payloadMatches: (pattern: Record<string, unknown>) =>
    async (event: any) => {
      for (const [key, expected] of Object.entries(pattern)) {
        if (event.payload[key] !== expected) return false;
      }
      return true;
    },

  qualityAbove: (threshold: number) =>
    async (event: any) => event.quality?.score >= threshold,

  qualityPassed: () =>
    async (event: any) => event.quality?.passed === true,

  hasCorrelationId: (correlationId?: string) =>
    async (event: any) => {
      if (!correlationId) return !!event.meta?.correlationId;
      return event.meta?.correlationId === correlationId;
    },

  and: (...fns: Array<(event: any) => boolean | Promise<boolean>>) =>
    async (event: any) => {
      for (const fn of fns) {
        if (!await fn(event)) return false;
      }
      return true;
    },

  or: (...fns: Array<(event: any) => boolean | Promise<boolean>>) =>
    async (event: any) => {
      for (const fn of fns) {
        if (await fn(event)) return true;
      }
      return false;
    },

  not: (fn: (event: any) => boolean | Promise<boolean>) =>
    async (event: any) => !(await fn(event)),

  custom: (fn: (event: any, ctx: any) => boolean | Promise<boolean>) => fn,
};

// ============================================================
// QUALITY GATE HELPERS
// ============================================================

export const qualityGates = {
  requiredFields: (...fields: string[]) => ({
    id: `required-${fields.join('-')}`,
    name: `Required Fields: ${fields.join(', ')}`,
    description: `Checks that ${fields.join(', ')} are present`,
    required: true,
    weight: 1,
    fn: async (event: any) => {
      const missing = fields.filter(f => !(f in event.payload) || event.payload[f] == null);
      return {
        passed: missing.length === 0,
        score: missing.length === 0 ? 1 : 0,
        gateId: `required-${fields.join('-')}`,
        message: missing.length ? `Missing: ${missing.join(', ')}` : undefined,
        details: { missingFields: missing },
      };
    },
  }),

  minScore: (threshold: number) => ({
    id: `min-score-${threshold}`,
    name: `Min Quality Score ${threshold}`,
    description: `Quality score must be >= ${threshold}`,
    required: true,
    weight: 1,
    fn: async (event: any) => {
      const score = event.quality?.score || 0;
      return {
        passed: score >= threshold,
        score,
        gateId: `min-score-${threshold}`,
        message: score >= threshold ? undefined : `Score ${score} < ${threshold}`,
      };
    },
  }),

  schemaValid: (schema: any) => ({
    id: 'schema-valid',
    name: 'Schema Validation',
    description: 'Payload matches expected schema',
    required: true,
    weight: 1,
    fn: async (event: any) => {
      const result = schema.safeParse(event.payload);
      return {
        passed: result.success,
        score: result.success ? 1 : 0,
        gateId: 'schema-valid',
        message: result.success ? undefined : result.error.message,
        details: result.success ? undefined : { errors: result.error.flatten() },
      };
    },
  }),

  custom: (id: string, name: string, fn: (event: any, ctx: any) => Promise<any>) => ({
    id,
    name,
    description: 'Custom quality gate',
    required: true,
    weight: 1,
    fn,
  }),
};

// ============================================================
// RETRY POLICY PRESETS
// ============================================================

export const retryPolicies = {
  fast: { maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 5000, backoffMultiplier: 2 },
  standard: { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30000, backoffMultiplier: 2 },
  patient: { maxAttempts: 5, baseDelayMs: 2000, maxDelayMs: 120000, backoffMultiplier: 1.5 },
  aggressive: { maxAttempts: 10, baseDelayMs: 100, maxDelayMs: 5000, backoffMultiplier: 1.2 },
};

// ============================================================
// FACTORY FUNCTIONS
// ============================================================

export function createSubscription(
  name: string,
  sourceEventType: string,
  targetEventType: string,
  options: {
    condition?: any;
    qualityGates?: any[];
    retryPolicy?: any;
    enabled?: boolean;
  } = {}
) {
  return {
    id: crypto.randomUUID(),
    name,
    sourceEventType,
    targetEventType,
    condition: options.condition || (() => true),
    qualityGates: options.qualityGates || [],
    retryPolicy: {
      maxAttempts: 3,
      baseDelayMs: 1000,
      maxDelayMs: 30000,
      backoffMultiplier: 2,
      ...options.retryPolicy,
    },
    enabled: options.enabled !== false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

// ============================================================
// GLOBAL REGISTRY
// ============================================================

let globalRegistry: SubscriptionRegistry | null = null;

export function getSubscriptionRegistry(): SubscriptionRegistry {
  if (!globalRegistry) {
    const bus = require('./event-bus.js').getEventBus();
    globalRegistry = new SubscriptionRegistry(bus);
  }
  return globalRegistry;
}

export function createSubscriptionRegistry(bus: any): SubscriptionRegistry {
  return new SubscriptionRegistry(bus);
}

export function resetSubscriptionRegistry(): void {
  globalRegistry = null;
}

// Re-export core types
export type {
  Subscription,
  QualityGate,
  QualityGateResult,
  QualityGateContext,
  SubscriptionConditionFn,
  ConditionContext,
  RetryPolicy,
} from './events.js';

export { builtInQualityGates } from './events.js';