import { EventEmitter } from 'node:events';
import { v4 as uuidv4 } from 'uuid';
import {
  BaseEvent,
  EventStore,
  EventQuery,
  EventHandler,
  Subscription,
  QualityGate,
  QualityGateResult,
  QualityGateContext,
  ConditionContext,
  RetryPolicy,
  ProcessDefinition,
  ProcessStep,
  ProcessContext,
  ProcessResult,
  createEvent,
  builtInQualityGates,
  BaseEventSchema,
} from './events.js';
import { loadState, saveState, stateFile } from './store.js';
import { z } from 'zod';

// ============================================================
// LOCAL EVENT STORE — файловое хранилище в .blather/events/
// ============================================================

export class LocalEventStore implements EventStore {
  private root: string;
  private handlers: Set<EventHandler> = new Set();
  private eventCache: Map<string, any> = new Map();

  constructor(root = process.cwd()) {
    this.root = root;
    this.ensureDir();
  }

  private ensureDir(): void {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(this.root, '.blather', 'events');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private eventFile(eventId: string): string {
    const path = require('path');
    return path.join(this.root, '.blather', 'events', `${eventId}.json`);
  }

  private indexFile(): string {
    const path = require('path');
    return path.join(this.root, '.blather', 'events', 'index.json');
  }

  private loadIndex(): Record<string, { type: string; createdAt: string }> {
    const fs = require('fs');
    const file = this.indexFile();
    if (!fs.existsSync(file)) return {};
    try {
      return JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch {
      return {};
    }
  }

  private saveIndex(index: Record<string, { type: string; createdAt: string }>): void {
    const fs = require('fs');
    fs.writeFileSync(this.indexFile(), JSON.stringify(index, null, 2));
  }

  async save(event: BaseEvent): Promise<void> {
    const fs = require('fs');
    const file = this.eventFile(event.id);
    fs.writeFileSync(file, JSON.stringify(event, null, 2));

    const index = this.loadIndex();
    index[event.id] = { type: event.type, createdAt: event.meta.createdAt };
    this.saveIndex(index);

    this.eventCache.set(event.id, event);

    // Notify handlers
    for (const handler of this.handlers) {
      try {
        await handler(event);
      } catch (e) {
        console.error('[EventBus] Handler error:', e);
      }
    }
  }

  async get(id: string): Promise<BaseEvent | null> {
    if (this.eventCache.has(id)) return this.eventCache.get(id);

    const fs = require('fs');
    const file = this.eventFile(id);
    if (!fs.existsSync(file)) return null;

    try {
      const content = fs.readFileSync(file, 'utf-8');
      const event = JSON.parse(content);
      this.eventCache.set(id, event);
      return event;
    } catch {
      return null;
    }
  }

  async query(filter: EventQuery): Promise<BaseEvent[]> {
    const index = this.loadIndex();
    const results: BaseEvent[] = [];

    for (const [id, meta] of Object.entries(index)) {
      if (filter.type && meta.type !== filter.type) continue;
      if (filter.fromDate && meta.createdAt < filter.fromDate) continue;
      if (filter.toDate && meta.createdAt > filter.toDate) continue;

      const event = await this.get(id);
      if (!event) continue;

      if (filter.qualityPassed !== undefined && event.quality.passed !== filter.qualityPassed) continue;
      if (filter.correlationId && event.meta.correlationId !== filter.correlationId) continue;
      if (filter.sourceEventId && event.meta.sourceEventId !== filter.sourceEventId) continue;
      if (filter.processId && event.meta.processId !== filter.processId) continue;

      results.push(event);
    }

    // Sort by createdAt desc
    results.sort((a, b) => new Date(b.meta.createdAt).getTime() - new Date(a.meta.createdAt).getTime());

    if (filter.offset) results.splice(0, filter.offset);
    if (filter.limit) results.splice(filter.limit);

    return results;
  }

  subscribe(handler: EventHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }
}

// ============================================================
// EVENT BUS — pub/sub с enforcement качества
// ============================================================

export class EventBus extends EventEmitter {
  private store: EventStore;
  private subscriptions: Map<string, Subscription> = new Map();
  private subscriptionsBySource: Map<string, Set<string>> = new Map();
  private runningProcesses: Map<string, AbortController> = new Map();

  constructor(store: EventStore) {
    super();
    this.store = store;
    // Listen to all stored events
    store.subscribe(this.onEvent.bind(this));
  }

  // Custom method that returns unsubscribe function
  onEventHandler(eventName: string, listener: (...args: any[]) => void): () => void {
    this.on(eventName, listener);
    return () => this.off(eventName, listener);
  }

  private async onEvent(event: BaseEvent): Promise<void> {
    this.emit('event', event);
    // Also emit by event type for direct pub/sub
    this.emit(event.type, event);

    // Find matching subscriptions
    const sourceSubs = this.subscriptionsBySource.get(event.type) || new Set();
    for (const subId of sourceSubs) {
      const sub = this.subscriptions.get(subId);
      if (!sub || !sub.enabled) continue;

      try {
        const shouldTrigger = await sub.condition(event, {
          eventStore: this.store,
          subscription: sub,
        });

        if (shouldTrigger) {
          await this.triggerSubscription(sub, event);
        }
      } catch (e) {
        console.error(`[EventBus] Subscription ${sub.id} condition error:`, e);
      }
    }
  }

  private async triggerSubscription(sub: Subscription, sourceEvent: BaseEvent): Promise<void> {
    // Create target event from source
    const targetEvent = this.createTargetEvent(sourceEvent, sub);

    // Run quality gates on source event
    const gateResults = await this.runQualityGates(sourceEvent, sub, 1);

    if (!this.allRequiredGatesPassed(gateResults, sub)) {
      console.log(`[EventBus] Quality gates failed for subscription ${sub.id}, not triggering`);
      this.emit('gate-failed', { subscription: sub, sourceEvent, gateResults });
      return;
    }

    // Save source event with updated quality
    sourceEvent.quality = {
      ...sourceEvent.quality,
      score: this.calculateQualityScore(gateResults, sub),
      passed: this.allRequiredGatesPassed(gateResults, sub),
      gates: gateResults.filter(g => g.passed).map(g => g.gateId),
    };
    sourceEvent.meta.updatedAt = new Date().toISOString();
    sourceEvent.meta.version += 1;
    await this.store.save(sourceEvent);

    // Start process if defined, otherwise just create target event
    const processId = uuidv4();
    const controller = new AbortController();
    this.runningProcesses.set(processId, controller);

    try {
      const processDef = await this.getProcessForSubscription(sub);
      let result: ProcessResult;

      if (processDef) {
        result = await this.runProcess(processDef, sourceEvent, sub, processId, controller.signal);
      } else {
        // No process - just create target event
        const targetEvent = this.createTargetEvent(sourceEvent, sub);
        targetEvent.meta.correlationId = sourceEvent.meta.correlationId || sourceEvent.id;
        await this.store.save(targetEvent);
        result = {
          success: true,
          targetEvent,
          attempts: 1,
          durationMs: 0,
          stepResults: {},
        };
      }

      if (result.success && result.targetEvent) {
        await this.store.save(result.targetEvent);
        this.emit('subscription-completed', { subscription: sub, sourceEvent, targetEvent: result.targetEvent });
      } else {
        // Handle retry
        await this.handleRetry(sub, sourceEvent, result, 1);
      }
    } finally {
      this.runningProcesses.delete(processId);
    }
  }

  private async runProcess(
    processDef: ProcessDefinition,
    sourceEvent: BaseEvent,
    sub: Subscription,
    processId: string,
    signal: AbortSignal
  ): Promise<ProcessResult> {
    const startTime = Date.now();
    const stepResults: Record<string, unknown> = {};
    let attempt = 1;
    const maxAttempts = processDef.retryPolicy.maxAttempts;

    while (attempt <= maxAttempts) {
      if (signal.aborted) {
        return { success: false, error: 'Process aborted', attempts: attempt, durationMs: Date.now() - startTime, stepResults };
      }

      try {
        // Run each step
        for (const step of processDef.steps) {
          if (signal.aborted) throw new Error('Process aborted');

          // Validate step input
          if (step.inputSchema) {
            const validation = step.inputSchema.safeParse(stepResults);
            if (!validation.success) {
              throw new Error(`Step ${step.id} input validation failed: ${validation.error.message}`);
            }
          }

          const context: ProcessContext = {
            processId,
            sourceEvent,
            targetEvent: {},
            eventStore: this.store,
            stepResults,
            attempt,
            maxAttempts,
            signal,
          };

          const stepOutput = await step.fn(stepResults, context);
          stepResults[step.id] = stepOutput;

          // Validate step output
          if (step.outputSchema) {
            const validation = step.outputSchema.safeParse(stepOutput);
            if (!validation.success) {
              throw new Error(`Step ${step.id} output validation failed: ${validation.error.message}`);
            }
          }
        }

        // All steps succeeded, run process-level quality gates
        const gateResults = await this.runQualityGates(
          { ...sourceEvent, payload: { ...sourceEvent.payload, ...stepResults } },
          sub,
          attempt
        );

        if (this.allRequiredGatesPassed(gateResults, sub)) {
          // Create target event from accumulated results
          const targetEvent = createEvent(sub.targetEventType, stepResults, {
            sourceEventId: sourceEvent.id,
            processId,
            correlationId: sourceEvent.meta.correlationId,
          });

          return {
            success: true,
            targetEvent,
            attempts: attempt,
            durationMs: Date.now() - startTime,
            stepResults,
          };
        }

        // Quality gates failed - retry
        if (attempt < maxAttempts) {
          const delay = this.calculateDelay(attempt, processDef.retryPolicy);
          await this.sleep(delay);
          attempt++;
          continue;
        }

        return {
          success: false,
          error: 'Quality gates failed after all attempts',
          attempts: attempt,
          durationMs: Date.now() - startTime,
          stepResults,
        };
      } catch (error) {
        if (attempt < maxAttempts) {
          const delay = this.calculateDelay(attempt, processDef.retryPolicy);
          await this.sleep(delay);
          attempt++;
          continue;
        }
        return {
          success: false,
          error: error instanceof Error ? error.message : String(error),
          attempts: attempt,
          durationMs: Date.now() - startTime,
          stepResults,
        };
      }
    }

    return { success: false, error: 'Max attempts exceeded', attempts: maxAttempts, durationMs: Date.now() - startTime, stepResults: {} };
  }

  private async handleRetry(sub: Subscription, sourceEvent: BaseEvent, result: ProcessResult, attempt: number): Promise<void> {
    if (attempt >= sub.retryPolicy.maxAttempts) {
      console.error(`[EventBus] Max attempts reached for subscription ${sub.id}`);
      this.emit('subscription-failed', { subscription: sub, sourceEvent, error: result.error });
      return;
    }

    const delay = this.calculateDelay(attempt, sub.retryPolicy);
    console.log(`[EventBus] Retrying subscription ${sub.id} in ${delay}ms (attempt ${attempt + 1})`);
    await this.sleep(this.calculateDelay(attempt, sub.retryPolicy));

    // Retry the subscription
    await this.triggerSubscription(sub, sourceEvent);
  }

  private async runQualityGates(event: BaseEvent, sub: Subscription, attempt: number): Promise<QualityGateResult[]> {
    const context: QualityGateContext = {
      eventStore: this.store,
      subscription: sub,
      attempt,
      maxAttempts: sub.retryPolicy.maxAttempts,
    }

    const allGates = [...builtInQualityGates, ...sub.qualityGates];
    const results: QualityGateResult[] = [];

    for (const gate of allGates) {
      try {
        const result = await gate.fn(event, context);
        results.push(result);
      } catch (e) {
        results.push({
          passed: false,
          score: 0,
          gateId: gate.id,
          message: e instanceof Error ? e.message : String(e),
        });
      }
    }

    return results;
  }

  private allRequiredGatesPassed(results: QualityGateResult[], sub: Subscription): boolean {
    const requiredGates = [...builtInQualityGates, ...sub.qualityGates].filter(g => g.required);
    return requiredGates.every(gate => results.some(r => r.gateId === gate.id && r.passed));
  }

  private calculateQualityScore(results: QualityGateResult[], sub: Subscription): number {
    const allGates = [...builtInQualityGates, ...sub.qualityGates];
    if (allGates.length === 0) return 1;

    const totalWeight = allGates.reduce((sum, g) => sum + g.weight, 0);
    const passedWeight = results
      .filter(r => r.passed)
      .reduce((sum, r) => {
        const gate = allGates.find(g => g.id === r.gateId);
        return sum + (gate?.weight || 0);
      }, 0);

    return totalWeight > 0 ? passedWeight / totalWeight : 1;
  }

  private createTargetEvent(sourceEvent: BaseEvent, sub: Subscription): BaseEvent {
    return createEvent(sub.targetEventType, {
      sourceEventId: sourceEvent.id,
      sourceEventType: sourceEvent.type,
      sourcePayload: sourceEvent.payload,
      triggeredBy: sub.name,
    }, {
      sourceEventId: sourceEvent.id,
      correlationId: sourceEvent.meta.correlationId || sourceEvent.id,
    });
  }

  private async getProcessForSubscription(sub: Subscription): Promise<ProcessDefinition | null> {
    // Try to find a process definition for this subscription
    // Could be stored in .blather/processes/ or registered dynamically
    return null; // For now, no automatic process
  }

  private calculateDelay(attempt: number, policy: RetryPolicy): number {
    const delay = Math.min(
      policy.baseDelayMs * Math.pow(policy.backoffMultiplier, attempt - 1),
      policy.maxDelayMs
    );
    // Add jitter
    return delay + Math.random() * 100;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ============================================================
  // PUBLIC API
  // ============================================================

  registerSubscription(sub: Subscription): void {
    this.subscriptions.set(sub.id, sub);
    if (!this.subscriptionsBySource.has(sub.sourceEventType)) {
      this.subscriptionsBySource.set(sub.sourceEventType, new Set());
    }
    this.subscriptionsBySource.get(sub.sourceEventType)!.add(sub.id);
    this.emit('subscription-registered', sub);
  }

  unregisterSubscription(subId: string): void {
    const sub = this.subscriptions.get(subId);
    if (sub) {
      const set = this.subscriptionsBySource.get(sub.sourceEventType);
      if (set) set.delete(subId);
      this.subscriptions.delete(subId);
      this.emit('subscription-unregistered', sub);
    }
  }

  getSubscription(id: string): Subscription | undefined {
    return this.subscriptions.get(id);
  }

  getAllSubscriptions(): Subscription[] {
    return Array.from(this.subscriptions.values());
  }

  async publish(event: BaseEvent): Promise<void> {
    await this.store.save(event);
    // The store.subscribe will trigger onEvent automatically
  }

  async publishAndWait(event: BaseEvent, timeoutMs = 30000): Promise<BaseEvent | null> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(null), timeoutMs);
      const handler = async (e: BaseEvent) => {
        if (e.meta.correlationId === event.id || e.meta.sourceEventId === event.id) {
          clearTimeout(timeout);
          this.off('event', handler);
          resolve(e);
        }
      };
      this.on('event', handler);
      this.store.save(event);
    });
  }

  getStore(): EventStore {
    return this.store;
  }
}

// ============================================================
// FACTORY
// ============================================================

let globalEventBus: EventBus | null = null;

export function createEventBus(root = process.cwd()): EventBus {
  const store = new LocalEventStore(root);
  return new EventBus(store);
}

export function getEventBus(root = process.cwd()): EventBus {
  if (!globalEventBus) {
    globalEventBus = createEventBus(root);
  }
  return globalEventBus;
}

// Re-export types
export type {
  BaseEvent,
  QualityGate,
  QualityGateResult,
  QualityGateContext,
  QualityGateFn,
  Subscription,
  SubscriptionConditionFn,
  ConditionContext,
  RetryPolicy,
  ProcessDefinition,
  ProcessStep,
  ProcessContext,
  ProcessResult,
  EventStore,
  EventQuery,
  EventHandler,
  EventNode,
  EventEdge,
  EventPath,
} from './events.js';

export {
  createEvent,
  createSubscription,
  createProcessDefinition,
  builtInQualityGates,
} from './events.js';