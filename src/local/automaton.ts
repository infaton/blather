import {
  ProcessDefinition,
  ProcessStep,
  ProcessContext,
  ProcessResult,
  ProcessStepFn,
  QualityGate,
  QualityGateResult,
  QualityGateContext,
  RetryPolicy,
  BaseEvent,
  EventStore,
  builtInQualityGates,
  createEvent,
} from './events.js';
import { v4 as uuidv4 } from 'uuid';
import { getEventBus } from './event-bus.js';

// ============================================================
// AUTOMATON — исполнитель процессов с quality gates и ретраями
// ============================================================

export class Automaton {
  private eventStore: EventStore;
  private runningProcesses: Map<string, { controller: AbortController; startTime: number }> = new Map();
  private processDefinitions: Map<string, ProcessDefinition> = new Map();

  constructor(eventStore: EventStore) {
    this.eventStore = eventStore;
  }

  registerProcess(def: ProcessDefinition): void {
    this.processDefinitions.set(def.id, def);
  }

  getProcess(id: string): ProcessDefinition | undefined {
    return this.processDefinitions.get(id);
  }

  getAllProcesses(): ProcessDefinition[] {
    return Array.from(this.processDefinitions.values());
  }

  // ============================================================
  // MAIN ENTRY POINT — запуск процесса от источника к цели
  // ============================================================

  async runProcess(
    processId: string,
    sourceEvent: BaseEvent,
    targetEventType: string,
    options: {
      correlationId?: string;
      extraPayload?: Record<string, unknown>;
      maxAttempts?: number;
      timeoutMs?: number;
      signal?: AbortSignal;
      onStepComplete?: (stepId: string, output: unknown) => void;
    } = {}
  ): Promise<ProcessResult> {
    console.log('[RUN] runProcess called:', processId);
    const def = this.processDefinitions.get(processId);
    if (!def) {
      return {
        success: false,
        error: `Process definition not found: ${processId}`,
        attempts: 0,
        durationMs: 0,
        stepResults: {},
      };
    }

    const maxAttempts = options.maxAttempts ?? def.retryPolicy.maxAttempts;
    const timeoutMs = options.timeoutMs ?? def.timeoutMs;
    const controller = new AbortController();
    const signal = options.signal || controller.signal;
    const startTime = Date.now();

    const combinedSignal = this.combineSignals(signal, controller.signal);

    this.runningProcesses.set(processId, { controller, startTime: Date.now() });

    let attempt = 1;
    let lastError: string | undefined;
    let accumulatedResults: Record<string, unknown> = options.extraPayload || {};

    try {
      while (attempt <= maxAttempts) {
        console.log('[RUN] While loop attempt:', attempt, 'maxAttempts:', maxAttempts);
        if (combinedSignal.aborted) {
          console.log('[RUN] Signal aborted');
          return { success: false, error: 'Aborted', attempts: attempt, durationMs: Date.now() - startTime, stepResults: accumulatedResults };
        }

        try {
          console.log('[RUN] Running steps:', def.steps.length);
          // Run all steps sequentially
          for (const step of def.steps) {
            console.log('[RUN] Processing step:', step.id);
            if (combinedSignal.aborted) throw new Error('Aborted');

            // Validate step input
            if (step.inputSchema) {
              const validation = step.inputSchema.safeParse(accumulatedResults);
              if (!validation.success) {
                throw new Error(`Step ${step.id} input validation failed: ${validation.error?.message || 'Unknown error'}`);
              }
            }

            // Build context for this step
            const context: ProcessContext = {
              processId,
              sourceEvent,
              targetEvent: {},
              eventStore: this.eventStore,
              stepResults: accumulatedResults,
              attempt,
              maxAttempts,
              signal: combinedSignal,
            };

            // Execute step
            const stepOutput = await step.fn(accumulatedResults, context);
            accumulatedResults[step.id] = stepOutput;

            // Validate step output
            if (step.outputSchema) {
              const validation = step.outputSchema.safeParse(stepOutput);
              if (!validation.success) {
                throw new Error(`Step ${step.id} output validation failed: ${validation.error?.message || 'Unknown error'}`);
              }
            }

            // Notify step completion
            if (options.onStepComplete) {
              options.onStepComplete(step.id, stepOutput);
            }
          }

          // All steps succeeded - run process-level quality gates
          const mergedEvent = {
            ...sourceEvent,
            payload: { ...sourceEvent.payload, ...accumulatedResults },
            meta: {
              ...sourceEvent.meta,
              updatedAt: new Date().toISOString(),
              version: sourceEvent.meta.version + 1,
            },
          };

          const gateResults = await this.runQualityGates(mergedEvent, processId, 1);

          if (this.allRequiredGatesPassed(gateResults, def)) {
            // Success - create target event
            const targetEvent = createEvent(
              targetEventType,
              accumulatedResults,
              {
                sourceEventId: sourceEvent.id,
                processId,
                correlationId: options.correlationId || sourceEvent.meta.correlationId || sourceEvent.id,
                qualityGates: gateResults.filter(g => g.passed).map(g => g.gateId),
              }
            );

            return {
              success: true,
              targetEvent,
              attempts: attempt,
              durationMs: Date.now() - startTime,
              stepResults: accumulatedResults,
            };
          }

          // Gates failed
          lastError = 'Quality gates failed';
          if (attempt < maxAttempts) {
            const delay = this.calculateDelay(attempt, def.retryPolicy);
            await this.sleep(delay);
            attempt++;
            continue;
          }

          return {
            success: false,
            error: 'Quality gates failed after all attempts',
            attempts: attempt,
            durationMs: Date.now() - startTime,
            stepResults: accumulatedResults,
          };
        } catch (error) {
          console.log('[RUN] Caught error:', error instanceof Error ? error.message : String(error));
          lastError = error instanceof Error ? error.message : String(error);
          if (attempt < maxAttempts) {
            const delay = this.calculateDelay(attempt, def.retryPolicy);
            await this.sleep(delay);
            attempt++;
            continue;
          }
          // No more attempts left, break out of the loop
          break;
        }
      }

      return {
        success: false,
        error: lastError || 'Max attempts exceeded',
        attempts: maxAttempts,
        durationMs: Date.now() - startTime,
        stepResults: accumulatedResults,
      };
    } finally {
      this.runningProcesses.delete(processId);
    }
  }

  // ============================================================
  // QUALITY GATES
  // ============================================================

  async runQualityGates(event: BaseEvent, processId: string, attempt: number): Promise<QualityGateResult[]> {
    const def = this.processDefinitions.get(processId);
    if (!def) return [];

    const allGates = [...builtInQualityGates, ...def.qualityGates];
    const context: QualityGateContext = {
      eventStore: this.eventStore,
      subscription: null as any, // No subscription context for direct process run
      attempt,
      maxAttempts: def.retryPolicy.maxAttempts,
    };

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

  private allRequiredGatesPassed(results: QualityGateResult[], def?: ProcessDefinition): boolean {
    const gates = def ? [...builtInQualityGates, ...def.qualityGates] : builtInQualityGates;
    const requiredGates = gates.filter(g => g.required);
    return requiredGates.every(gate => results.some(r => r.gateId === gate.id && r.passed));
  }

  // ============================================================
  // STEP BUILDERS — удобные фабрики шагов
  // ============================================================

  static createStep<Input, Output>(
    id: string,
    name: string,
    fn: ProcessStepFn,
    options: {
      inputSchema?: any;
      outputSchema?: any;
      retryable?: boolean;
    } = {}
  ): ProcessStep {
    return {
      id,
      name,
      fn,
      inputSchema: options.inputSchema,
      outputSchema: options.outputSchema,
      retryable: options.retryable ?? true,
    };
  }

  // Step that calls an external agent/tool
  static createAgentStep(
    id: string,
    name: string,
    agentFn: (input: Record<string, unknown>, context: ProcessContext) => Promise<Record<string, unknown>>,
    options: {
      inputSchema?: any;
      outputSchema?: any;
      retryable?: boolean;
    } = {}
  ): ProcessStep {
    return this.createStep(id, name, async (results, context) => {
      return agentFn(results, context);
    }, options);
  }

  // Step that transforms data
  static createTransformStep(
    id: string,
    name: string,
    transform: (input: Record<string, unknown>, context: ProcessContext) => Record<string, unknown>,
    options: {
      inputSchema?: any;
      outputSchema?: any;
      retryable?: boolean;
    } = {}
  ): ProcessStep {
    return this.createStep(id, name, async (results, context) => {
      return transform(results, context);
    }, options);
  }

  // Step that runs a condition check
  static createGateStep(
    id: string,
    name: string,
    condition: (results: Record<string, unknown>, context: ProcessContext) => boolean,
    options: { retryable?: boolean } = {}
  ): ProcessStep {
    return this.createStep(id, name, async (results, context) => {
      const passed = condition(results, context);
      if (!passed) throw new Error(`Gate ${name} failed`);
      return { gate: name, passed: true };
    }, options);
  }

  // Step that runs a sub-process
  static createSubProcessStep(
    id: string,
    name: string,
    subProcessId: string,
    automaton: Automaton,
    options: { retryable?: boolean } = {}
  ): ProcessStep {
    return this.createStep(id, name, async (results, context) => {
      const subResult = await automaton.runProcess(subProcessId, context.sourceEvent, 'subprocess-result', {
        extraPayload: results,
        signal: context.signal,
      });
      if (!subResult.success) throw new Error(`Sub-process failed: ${subResult.error}`);
      return subResult.stepResults;
    }, options);
  }

  // ============================================================
  // UTILITIES
  // ============================================================

  private calculateDelay(attempt: number, policy: RetryPolicy): number {
    const delay = Math.min(
      policy.baseDelayMs * Math.pow(policy.backoffMultiplier, attempt - 1),
      policy.maxDelayMs
    );
    return delay + Math.random() * 100; // jitter
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private combineSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
    const controller = new AbortController();
    const check = () => {
      if (a.aborted || b.aborted) controller.abort();
    };
    a.addEventListener('abort', check);
    b.addEventListener('abort', check);
    return controller.signal;
  }

  // ============================================================
  // RUNNING PROCESS TRACKING
  // ============================================================

  getRunningProcesses(): { processId: string; durationMs: number }[] {
    return Array.from(this.runningProcesses.entries()).map(([id, { startTime }]) => ({
      processId: id,
      durationMs: Date.now() - startTime,
    }));
  }

  abortProcess(processId: string): boolean {
    const running = this.runningProcesses.get(processId);
    if (running) {
      running.controller.abort();
      return true;
    }
    return false;
  }

  abortAll(): void {
    for (const running of this.runningProcesses.values()) {
      running.controller.abort();
    }
  }
}

// ============================================================
// PROCESS FACTORY — удобное создание определений процессов
// ============================================================

export function createProcess(
  name: string,
  steps: ProcessStep[],
  options: {
    description?: string;
    qualityGates?: QualityGate[];
    retryPolicy?: Partial<RetryPolicy>;
    timeoutMs?: number;
  } = {}
) {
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
  } as ProcessDefinition;
}

// ============================================================
// PRE-BUILT PROCESSES — шаблоны для частых сценариев
// ============================================================

export const processTemplates = {
  // Simple data transformation pipeline
  transform: (steps: ProcessStep[]) => createProcess('Transform', steps),

  // Agent-driven workflow
  agentWorkflow: (name: string, agentSteps: ProcessStep[]) =>
    createProcess(name, agentSteps, {
      description: 'Agent-driven workflow with quality gates',
      retryPolicy: { maxAttempts: 3, baseDelayMs: 2000 },
    }),

  // Multi-stage with gates
  staged: (stages: { name: string; steps: ProcessStep[]; gates?: QualityGate[] }[]) => {
    const steps: ProcessStep[] = [];
    const gates: QualityGate[] = [];

    for (const stage of stages) {
      steps.push(...stage.steps);
      if (stage.gates) gates.push(...stage.gates);
    }

    return createProcess('Staged Process', steps, {
      qualityGates: gates,
    });
  },

  // Simple linear pipeline
  linear: (steps: ProcessStep[]) => createProcess('Linear Pipeline', steps),
};

// Re-export core types
export type {
  ProcessDefinition,
  ProcessStep,
  ProcessContext,
  ProcessResult,
  ProcessStepFn,
  QualityGate,
  QualityGateResult,
  QualityGateContext,
  RetryPolicy,
  BaseEvent,
} from './events.js';

let globalAutomaton: Automaton | null = null;

export function getAutomaton(): Automaton {
  if (!globalAutomaton) {
    globalAutomaton = new Automaton(getEventBus().getStore());
  }
  return globalAutomaton;
}

export function createAutomaton(store?: any): Automaton {
  return new Automaton(store || getEventBus().getStore());
}

export { builtInQualityGates } from './events.js';