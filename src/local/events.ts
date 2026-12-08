import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type { EventBus } from './event-bus.js';

// ============================================================
// BASE EVENT SCHEMA — каждая сущность в системе это Event
// ============================================================

export const BaseEventSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  payload: z.record(z.unknown()),
  quality: z.object({
    score: z.number().min(0).max(1),
    passed: z.boolean(),
    gates: z.array(z.string()),
  }),
  meta: z.object({
    sourceEventId: z.string().uuid().optional(),
    processId: z.string().uuid().optional(),
    correlationId: z.string().uuid().optional(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    version: z.number().int().positive().default(1),
  }),
});

export type BaseEvent = z.infer<typeof BaseEventSchema>;

// ============================================================
// QUALITY GATE — контракт проверки качества/полноты
// ============================================================

export interface QualityGateResult {
  passed: boolean;
  score: number;
  gateId: string;
  message?: string;
  details?: Record<string, unknown>;
}

export type QualityGateFn = (event: BaseEvent, context: QualityGateContext) => Promise<QualityGateResult> | QualityGateResult;

export interface QualityGateContext {
  eventStore: EventStore;
  subscription: Subscription;
  attempt: number;
  maxAttempts: number;
}

export interface QualityGate {
  id: string;
  name: string;
  description: string;
  fn: QualityGateFn;
  required: boolean;
  weight: number;
}

// ============================================================
// EVENT STORE — персистентность событий
// ============================================================

export interface EventStore {
  save(event: BaseEvent): Promise<void>;
  get(id: string): Promise<BaseEvent | null>;
  query(filter: EventQuery): Promise<BaseEvent[]>;
  subscribe(handler: EventHandler): () => void;
}

export interface EventQuery {
  type?: string;
  correlationId?: string;
  sourceEventId?: string;
  processId?: string;
  qualityPassed?: boolean;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
}

export type EventHandler = (event: BaseEvent) => Promise<void> | void;

// ============================================================
// SUBSCRIPTION — связь между событиями с условиями и гейтами
// ============================================================

export interface Subscription {
  id: string;
  name: string;
  sourceEventType: string;
  targetEventType: string;
  condition: SubscriptionConditionFn;
  qualityGates: QualityGate[];
  retryPolicy: RetryPolicy;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type SubscriptionConditionFn = (sourceEvent: BaseEvent, context: ConditionContext) => Promise<boolean> | boolean;

export interface ConditionContext {
  eventStore: EventStore;
  subscription: Subscription;
}

export interface RetryPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  retryableErrors?: string[];
}

// ============================================================
// AUTOMATON / PROCESS — исполнитель между событиями
// ============================================================

export interface ProcessDefinition {
  id: string;
  name: string;
  description: string;
  steps: ProcessStep[];
  qualityGates: QualityGate[];
  retryPolicy: RetryPolicy;
  timeoutMs: number;
}

export interface ProcessStep {
  id: string;
  name: string;
  fn: ProcessStepFn;
  inputSchema?: z.ZodSchema;
  outputSchema?: z.ZodSchema;
  retryable: boolean;
}

export type ProcessStepFn = (input: Record<string, unknown>, context: ProcessContext) => Promise<Record<string, unknown>>;

export interface ProcessContext {
  processId: string;
  sourceEvent: BaseEvent;
  targetEvent: Partial<BaseEvent>;
  eventStore: EventStore;
  stepResults: Record<string, unknown>;
  attempt: number;
  maxAttempts: number;
  signal: AbortSignal;
}

export interface ProcessResult {
  success: boolean;
  targetEvent?: BaseEvent;
  error?: string;
  attempts: number;
  durationMs: number;
  stepResults: Record<string, unknown>;
}

// ============================================================
// EVENT MAP / GRAPH — карта событий и путей
// ============================================================

export interface EventNode {
  eventType: string;
  eventId: string;
  qualityScore: number;
  timestamp: string;
  subscriptions: Subscription[];
}

export interface EventEdge {
  from: EventNode;
  to: EventNode;
  subscription: Subscription;
  processId?: string;
  processResult?: ProcessResult;
}

export interface EventPath {
  nodes: EventNode[];
  edges: EventEdge[];
  totalQualityScore: number;
  estimatedDurationMs: number;
}

// ============================================================
// EVENT MAP TYPES
// ============================================================

export interface EventMapConfig {
  root?: string;
}

export interface PathFindOptions {
  maxDepth?: number;
  maxPaths?: number;
  minQualityScore?: number;
  includeDisabledSubscriptions?: boolean;
}

export interface PathResult {
  path: EventPath;
  totalQualityScore: number;
  estimatedSteps: number;
  bottlenecks: EventNode[];
}

export interface NextEventSuggestion {
  eventType: string;
  subscription: Subscription;
  qualityScore: number;
  reason: string;
}

// ============================================================
// FACTORY FUNCTIONS
// ============================================================

export function createEvent<T extends Record<string, unknown>>(
  type: string,
  payload: T,
  options: {
    sourceEventId?: string;
    processId?: string;
    correlationId?: string;
    qualityGates?: string[];
  } = {}
): BaseEvent {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    type,
    payload,
    quality: {
      score: 0,
      passed: false,
      gates: options.qualityGates || [],
    },
    meta: {
      sourceEventId: options.sourceEventId,
      processId: options.processId,
      correlationId: options.correlationId,
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
  };
}

export function createSubscription(
  name: string,
  sourceEventType: string,
  targetEventType: string,
  options: {
    condition?: SubscriptionConditionFn;
    qualityGates?: QualityGate[];
    retryPolicy?: Partial<RetryPolicy>;
    enabled?: boolean;
  } = {}
): Subscription {
  return {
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
  };
}

export function createProcessDefinition(
  name: string,
  steps: ProcessStep[],
  options: {
    description?: string;
    qualityGates?: QualityGate[];
    retryPolicy?: Partial<RetryPolicy>;
    timeoutMs?: number;
  } = {}
): ProcessDefinition {
  return {
    id: uuidv4(),
    name,
    description: options.description || '',
    steps,
    qualityGates: options.qualityGates || [],
    retryPolicy: {
      maxAttempts: 3,
      baseDelayMs: 1000,
      maxDelayMs: 30000,
      backoffMultiplier: 2,
      ...options.retryPolicy,
    },
    timeoutMs: options.timeoutMs || 300000,
  };
}

// ============================================================
// BUILT-IN QUALITY GATES
// ============================================================

export const builtInQualityGates: QualityGate[] = [
  {
    id: 'payload-complete',
    name: 'Payload Complete',
    description: 'All required payload fields are present and non-null',
    required: true,
    weight: 1,
    fn: async (event) => {
      const missing = Object.entries(event.payload)
        .filter(([, v]) => v === null || v === undefined)
        .map(([k]) => k);
      return {
        passed: missing.length === 0,
        score: missing.length === 0 ? 1 : 0,
        gateId: 'payload-complete',
        message: missing.length ? `Missing fields: ${missing.join(', ')}` : undefined,
        details: { missingFields: missing },
      };
    },
  },
  {
    id: 'quality-threshold',
    name: 'Quality Threshold',
    description: 'Event quality score meets minimum threshold',
    required: true,
    weight: 1,
    fn: async (event) => {
      const passed = event.quality.score >= 0.7;
      return {
        passed,
        score: event.quality.score,
        gateId: 'quality-threshold',
        message: passed ? undefined : `Quality score ${event.quality.score} below threshold 0.7`,
      };
    },
  },
];

// BaseEventSchema is already exported above