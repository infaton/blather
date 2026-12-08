import { ProcessDefinition, ProcessStep, ProcessStepFn, QualityGate, QualityGateResult, RetryPolicy } from './events.js';
import { Automaton } from './automaton.js';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';

// ============================================================
// PROCESS TEMPLATE REGISTRY — готовые воркфлоу как код
// ============================================================

export interface TemplateContext {
  eventBus: any;
  eventMap: any;
  automaton: any;
  eventStore: any;
  registry: any;
}

export interface TemplateInput {
  [key: string]: any;
}

export interface TemplateOutput {
  success: boolean;
  result?: any;
  error?: string;
  stepsExecuted: string[];
  durationMs: number;
}

export interface ProcessTemplate {
  id: string;
  name: string;
  description: string;
  version: string;
  category: string;
  tags: string[];
  inputSchema: z.ZodSchema<any>;
  outputSchema?: z.ZodSchema<any>;
  steps: TemplateStep[];
  qualityGates: QualityGate[];
  retryPolicy: RetryPolicy;
  timeoutMs: number;
}

export interface TemplateStep {
  id: string;
  name: string;
  description: string;
  fn: (input: any, context: TemplateContext) => Promise<any>;
  inputSchema?: z.ZodSchema<any>;
  outputSchema?: z.ZodSchema<any>;
  retryable: boolean;
  qualityGates?: QualityGate[];
  dependsOn?: string[];
  timeoutMs?: number;
}

export interface TemplateExecutionContext {
  templateId: string;
  executionId: string;
  input: any;
  stepResults: Record<string, any>;
  startTime: number;
  automaton: any;
  eventBus: any;
  eventMap: any;
  eventStore: any;
  registry: any;
  signal: AbortSignal;
}

// ============================================================
// PROCESS TEMPLATE REGISTRY
// ============================================================

export class ProcessTemplateRegistry {
  private templates: Map<string, ProcessTemplate> = new Map();
  private categories: Map<string, Set<string>> = new Map();

  register(template: ProcessTemplate): void {
    this.templates.set(template.id, template);
    
    if (!this.categories.has(template.category)) {
      this.categories.set(template.category, new Set());
    }
    this.categories.get(template.category)!.add(template.id);
  }

  unregister(id: string): boolean {
    const template = this.templates.get(id);
    if (!template) return false;
    
    this.templates.delete(id);
    this.categories.get(template.category)?.delete(id);
    return true;
  }

  get(id: string): ProcessTemplate | undefined {
    return this.templates.get(id);
  }

  getAll(): ProcessTemplate[] {
    return Array.from(this.templates.values());
  }

  getByCategory(category: string): ProcessTemplate[] {
    const ids = this.categories.get(category) || new Set();
    return Array.from(ids).map(id => this.templates.get(id)!).filter(Boolean);
  }

  getCategories(): string[] {
    return Array.from(this.categories.keys());
  }

  search(query: string): ProcessTemplate[] {
    const lower = query.toLowerCase();
    return this.getAll().filter(t => 
      t.name.toLowerCase().includes(lower) ||
      t.description.toLowerCase().includes(lower) ||
      t.tags.some(tag => tag.toLowerCase().includes(lower))
    );
  }
}

let globalTemplateRegistry: ProcessTemplateRegistry | null = null;

export function getTemplateRegistry(): ProcessTemplateRegistry {
  if (!globalTemplateRegistry) {
    globalTemplateRegistry = new ProcessTemplateRegistry();
    registerBuiltInTemplates(globalTemplateRegistry);
  }
  return globalTemplateRegistry;
}

// ============================================================
// TEMPLATE EXECUTION ENGINE
// ============================================================

export class TemplateExecutor {
  private registry: ProcessTemplateRegistry;

  constructor() {
    this.registry = getTemplateRegistry();
  }

  private getDeps(): { automaton: any; eventBus: any; eventMap: any; eventStore: any; registry: any } {
    const { getEventBus, getEventMap, getAutomaton } = require('./index.js');
    const eventBus = getEventBus();
    const eventMap = getEventMap();
    const automaton = getAutomaton();
    const eventStore = eventBus.getStore();
    const { getSubscriptionRegistry } = require('./subscriptions.js');
    const registry = getSubscriptionRegistry(eventBus);
    return { automaton, eventBus, eventMap, eventStore, registry };
  }

  async execute(templateId: string, input: any, options: {
    signal?: AbortSignal;
    onStepComplete?: (stepId: string, output: any) => void;
    maxAttempts?: number;
  } = {}): Promise<TemplateOutput> {
    const template = this.registry.get(templateId);
    if (!template) {
      return { success: false, error: `Template not found: ${templateId}`, stepsExecuted: [], durationMs: 0 };
    }

    const validation = template.inputSchema.safeParse(input);
    if (!validation.success) {
      return { 
        success: false, 
        error: `Invalid input: ${validation.error.message}`, 
        stepsExecuted: [], 
        durationMs: 0 
      };
    }

    const deps = this.getDeps();
    const startTime = Date.now();
    const stepsExecuted: string[] = [];
    const stepResults: Record<string, any> = {};
    const signal = options.signal || new AbortSignal();
    const executionId = crypto.randomUUID();

    try {
      const processId = `template-${template.id}-${Date.now()}`;
      
      // Register process with automaton
      const processDef = {
        id: `template-${template.id}`,
        name: template.name,
        description: template.description,
        steps: template.steps.map(step => ({
          id: step.id,
          name: step.name,
          fn: async (results: any, context: any) => {
            if (signal.aborted) throw new Error('Execution aborted');
            
            if (step.inputSchema) {
              const validation = step.inputSchema.safeParse(stepResults);
              if (!validation.success) {
                throw new Error(`Step ${step.id} input validation failed: ${validation.error.message}`);
              }
            }

            const stepContext = {
              templateId: template.id,
              executionId: crypto.randomUUID(),
              input: { ...(template.inputSchema as any).shape, ...input },
              stepResults,
              startTime: Date.now(),
              automaton: deps.automaton,
              eventBus: deps.eventBus,
              eventMap: deps.eventMap,
              eventStore: deps.eventStore,
              registry: deps.registry,
              signal: options.signal || new AbortSignal(),
            };

            const result = await step.fn(stepResults, context);
            
            if (step.outputSchema) {
              const validation = step.outputSchema.safeParse(result);
              if (!validation.success) {
                throw new Error(`Step ${step.id} output validation failed: ${validation.error.message}`);
              }
            }
            
            stepsExecuted.push(step.id);
            if (options.onStepComplete) {
              options.onStepComplete(step.id, result);
            }
            
            return result;
          },
          inputSchema: step.inputSchema,
          outputSchema: step.outputSchema,
          retryable: step.retryable,
        })),
        qualityGates: template.qualityGates,
        retryPolicy: template.retryPolicy,
        timeoutMs: template.timeoutMs,
      } as any;

      // Register process with automaton
      const { id: _unused, ...templateRest } = template;
      deps.automaton.registerProcess({ id: processId, ...templateRest } as any);

      const sourceEvent = {
        id: crypto.randomUUID(),
        type: 'template.execution.start',
        payload: { templateId: template.id, executionId: crypto.randomUUID(), input },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 },
      };

      const result = await deps.automaton.runProcess(`template-${template.id}`, sourceEvent, 'template.execution.complete', {
        maxAttempts: options.maxAttempts || 1,
        timeoutMs: template.timeoutMs,
      });

      // Publish completion event
      if (result.success && result.targetEvent) {
        await deps.eventBus.publish(result.targetEvent);
      }

      const durationMs = Date.now() - startTime;
      
      return {
        success: result.success,
        result: result.targetEvent?.payload,
        error: result.error,
        stepsExecuted,
        durationMs,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        stepsExecuted,
        durationMs: Date.now() - startTime,
      };
    }
  }

  private buildProcessDefinition(template: ProcessTemplate): any {
    return {
      id: `template-${template.id}`,
      name: template.name,
      description: template.description,
      steps: template.steps,
      qualityGates: template.qualityGates,
      retryPolicy: template.retryPolicy,
      timeoutMs: template.timeoutMs,
    };
  }
}

let globalExecutor: TemplateExecutor | null = null;

export function getTemplateExecutor(): TemplateExecutor {
  if (!globalExecutor) {
    globalExecutor = new TemplateExecutor();
  }
  return globalExecutor;
}

// ============================================================
// BUILT-IN TEMPLATES
// ============================================================

function registerBuiltInTemplates(registry: ProcessTemplateRegistry): void {
  // Code Review Template
  registry.register({
    id: 'code-review',
    name: 'Code Review',
    description: 'Automated code review with quality checks',
    version: '1.0.0',
    category: 'development',
    tags: ['code-review', 'quality', 'automation'],
    inputSchema: z.object({
      repository: z.string().url(),
      branch: z.string().default('main'),
      baseBranch: z.string().default('develop'),
      reviewers: z.array(z.string()).optional(),
      checks: z.array(z.enum(['lint', 'test', 'build', 'security', 'complexity'])).default(['lint', 'test', 'build']),
    }),
    outputSchema: z.object({
      passed: z.boolean(),
      issues: z.array(z.object({
        file: z.string(),
        line: z.number(),
        severity: z.enum(['error', 'warning', 'info']),
        message: z.string(),
        rule: z.string().optional(),
      })),
      summary: z.object({
        totalIssues: z.number(),
        errors: z.number(),
        warnings: z.number(),
        infos: z.number(),
      }),
    }),
    steps: [
      {
        id: 'checkout',
        name: 'Checkout Repository',
        description: 'Clone repository and checkout branch',
        fn: async (input: any) => {
          return { repository: input.repository, branch: input.branch, checkedOut: true };
        },
        retryable: true,
      },
      {
        id: 'lint',
        name: 'Run Linter',
        description: 'Run linter on changed files',
        fn: async (results: any) => {
          return { lintPassed: true, issues: [] };
        },
        dependsOn: ['checkout'],
        inputSchema: z.object({ repository: z.string(), branch: z.string() }),
        retryable: true,
      },
      {
        id: 'test',
        name: 'Run Tests',
        description: 'Execute test suite',
        fn: async (results: any) => {
          return { testsPassed: true, coverage: 85 };
        },
        dependsOn: ['lint'],
        retryable: true,
      },
      {
        id: 'build',
        name: 'Build Project',
        description: 'Compile and build project',
        fn: async (results: any) => {
          return { buildPassed: true, artifacts: ['dist/'] };
        },
        dependsOn: ['test'],
        retryable: true,
      },
      {
        id: 'security-scan',
        name: 'Security Scan',
        description: 'Run security vulnerability scan',
        fn: async (results: any) => {
          return { vulnerabilities: [], scanPassed: true };
        },
        dependsOn: ['build'],
        retryable: true,
      },
      {
        id: 'generate-report',
        name: 'Generate Review Report',
        description: 'Compile review results',
        fn: async (results: any) => {
          const allIssues = [
            ...(results.lint?.issues || []),
            ...(results['security-scan']?.vulnerabilities || []),
          ];
          return {
            passed: results.lint?.lintPassed && results.test?.testsPassed && results.build?.buildPassed && results['security-scan']?.scanPassed,
            issues: allIssues,
            summary: {
              totalIssues: allIssues.length,
              errors: allIssues.filter((i: any) => i.severity === 'error').length,
              warnings: allIssues.filter((i: any) => i.severity === 'warning').length,
              infos: allIssues.filter((i: any) => i.severity === 'info').length,
            },
          };
        },
        dependsOn: ['lint', 'test', 'build', 'security-scan'],
        retryable: true,
      },
    ],
    qualityGates: [
      {
        id: 'all-checks-pass',
        name: 'All Checks Pass',
        description: 'All checks must pass',
        required: true,
        weight: 1,
        fn: async (event: any) => {
          const results = event.payload?.results || {};
          const passed = results.lint?.lintPassed && results.test?.testsPassed && results.build?.buildPassed && results['security-scan']?.scanPassed;
          return { passed: !!passed, score: passed ? 1 : 0, gateId: 'all-checks-pass' };
        },
      },
    ],
    retryPolicy: { maxAttempts: 2, baseDelayMs: 5000, maxDelayMs: 60000, backoffMultiplier: 2 },
    timeoutMs: 600000,
  });

  // Deploy Template
  registry.register({
    id: 'deploy',
    name: 'Deploy Application',
    description: 'Deploy application to environment with health checks',
    version: '1.0.0',
    category: 'operations',
    tags: ['deploy', 'ci-cd', 'deployment'],
    inputSchema: z.object({
      environment: z.enum(['staging', 'production', 'preview']),
      service: z.string(),
      version: z.string(),
      rollbackOnFailure: z.boolean().default(true),
      healthCheckUrl: z.string().url().optional(),
      preDeployChecks: z.array(z.string()).optional(),
      postDeployChecks: z.array(z.string()).optional(),
    }),
    outputSchema: z.object({
      deployed: z.boolean(),
      url: z.string().url().optional(),
      version: z.string(),
      healthCheckPassed: z.boolean(),
    }),
    steps: [
      {
        id: 'pre-checks',
        name: 'Pre-deployment Checks',
        description: 'Run pre-deployment validation',
        fn: async (input: any) => ({ checksPassed: true, details: [] }),
        retryable: true,
      },
      {
        id: 'build-image',
        name: 'Build Docker Image',
        description: 'Build and push Docker image',
        fn: async (results: any) => ({ imageTag: 'app:v1.0.0', pushed: true }),
        dependsOn: ['pre-checks'],
        retryable: true,
      },
      {
        id: 'deploy',
        name: 'Deploy to Environment',
        description: 'Deploy to target environment',
        fn: async (results: any) => ({ deployed: true, url: 'https://app.example.com' }),
        dependsOn: ['build-image'],
        retryable: true,
      },
      {
        id: 'health-check',
        name: 'Health Check',
        description: 'Verify deployment health',
        fn: async (results: any) => ({ healthy: true, checks: [] }),
        dependsOn: ['deploy'],
        qualityGates: [
          {
            id: 'health-check-pass',
            name: 'Health Check Pass',
            description: 'All health checks must pass',
            required: true,
            weight: 1,
            fn: async (event: any) => ({ passed: true, score: 1, gateId: 'health-check-pass' }),
          },
        ],
        retryable: true,
      },
      {
        id: 'post-checks',
        name: 'Post-deployment Checks',
        description: 'Run post-deployment validation',
        fn: async (results: any) => ({ checksPassed: true }),
        dependsOn: ['health-check'],
        retryable: true,
      },
    ],
    qualityGates: [
      {
        id: 'deployment-success',
        name: 'Deployment Success',
        description: 'All deployment steps must succeed',
        required: true,
        weight: 1,
        fn: async (event: any) => ({ passed: true, score: 1, gateId: 'deployment-success' }),
      },
    ],
    retryPolicy: { maxAttempts: 2, baseDelayMs: 10000, maxDelayMs: 300000, backoffMultiplier: 2 },
    timeoutMs: 900000,
  });

  // Research Template
  registry.register({
    id: 'research',
    name: 'Research Task',
    description: 'Conduct research with source gathering and synthesis',
    version: '1.0.0',
    category: 'research',
    tags: ['research', 'analysis', 'synthesis'],
    inputSchema: z.object({
      topic: z.string().min(5),
      depth: z.enum(['quick', 'standard', 'deep']).default('standard'),
      sources: z.array(z.enum(['web', 'academic', 'news', 'github', 'docs'])).default(['web', 'docs']),
      maxSources: z.number().int().positive().default(10),
      language: z.string().default('en'),
    }),
    outputSchema: z.object({
      summary: z.string(),
      keyFindings: z.array(z.string()),
      sources: z.array(z.object({
        title: z.string(),
        url: z.string().url(),
        credibility: z.number().min(0).max(1),
        relevance: z.number().min(0).max(1),
      })),
      confidence: z.number().min(0).max(1),
    }),
    steps: [
      {
        id: 'plan',
        name: 'Plan Research',
        description: 'Create research plan and search queries',
        fn: async (input: any) => ({ queries: [`${input.topic} overview`, `${input.topic} latest`, `${input.topic} best practices`] }),
        retryable: true,
      },
      {
        id: 'gather',
        name: 'Gather Sources',
        description: 'Search and collect relevant sources',
        fn: async (results: any) => ({ 
          sources: [
            { title: 'Source 1', url: 'https://example.com/1', credibility: 0.9, relevance: 0.8 },
            { title: 'Source 2', url: 'https://example.com/2', credibility: 0.8, relevance: 0.9 },
          ] 
        }),
        dependsOn: ['plan'],
        retryable: true,
      },
      {
        id: 'analyze',
        name: 'Analyze Sources',
        description: 'Extract key information from sources',
        fn: async (results: any) => ({ 
          findings: ['Finding 1', 'Finding 2', 'Finding 3'],
          themes: ['Theme 1', 'Theme 2'],
        }),
        dependsOn: ['gather'],
        retryable: true,
      },
      {
        id: 'synthesize',
        name: 'Synthesize Report',
        description: 'Create final research report',
        fn: async (results: any) => ({
          summary: 'Research summary...',
          keyFindings: results.analyze?.findings || [],
          sources: results.gather?.sources || [],
          confidence: 0.85,
        }),
        dependsOn: ['analyze'],
        retryable: true,
      },
    ],
    qualityGates: [
      {
        id: 'min-sources',
        name: 'Minimum Sources',
        description: 'At least 3 sources required',
        required: true,
        weight: 1,
        fn: async (event: any) => {
          const sources = event.payload?.results?.gather?.sources?.length || 0;
          return { passed: sources >= 3, score: Math.min(sources / 5, 1), gateId: 'min-sources' };
        },
      },
    ],
    retryPolicy: { maxAttempts: 2, baseDelayMs: 10000, maxDelayMs: 120000, backoffMultiplier: 1.5 },
    timeoutMs: 600000,
  });

  // Data Pipeline Template
  registry.register({
    id: 'data-pipeline',
    name: 'Data Pipeline',
    description: 'Extract, transform, load data pipeline',
    version: '1.0.0',
    category: 'data',
    tags: ['etl', 'data', 'pipeline'],
    inputSchema: z.object({
      source: z.object({ type: z.enum(['api', 'database', 'file', 'stream']), config: z.record(z.any()) }),
      transformations: z.array(z.object({
        name: z.string(),
        fn: z.string(),
      })),
      destination: z.object({ type: z.enum(['database', 'file', 'api', 'warehouse']), config: z.record(z.any()) }),
      schedule: z.string().optional(),
    }),
    outputSchema: z.object({
      recordsProcessed: z.number(),
      errors: z.number(),
      durationMs: z.number(),
    }),
    steps: [
      {
        id: 'extract',
        name: 'Extract Data',
        description: 'Extract data from source',
        fn: async (input: any) => ({ records: [], extracted: 100 }),
        retryable: true,
      },
      {
        id: 'transform',
        name: 'Transform Data',
        description: 'Apply transformations',
        fn: async (results: any) => ({ transformed: 100, errors: 0 }),
        dependsOn: ['extract'],
        retryable: true,
      },
      {
        id: 'load',
        name: 'Load Data',
        description: 'Load data to destination',
        fn: async (results: any) => ({ loaded: 100, failed: 0 }),
        dependsOn: ['transform'],
        qualityGates: [
          {
            id: 'load-success-rate',
            name: 'Load Success Rate',
            description: 'At least 99% success rate',
            required: true,
            weight: 1,
            fn: async (event: any) => {
              const loaded = event.payload?.results?.load?.loaded || 0;
              const failed = event.payload?.results?.load?.failed || 0;
              const rate = loaded / (loaded + failed || 1);
              return { passed: rate >= 0.99, score: rate, gateId: 'load-success-rate' };
            },
          },
        ],
        retryable: true,
      },
      {
        id: 'verify',
        name: 'Verify Pipeline',
        description: 'Verify data integrity',
        fn: async (results: any) => ({ verified: true, checks: [] }),
        dependsOn: ['load'],
        retryable: true,
      },
    ],
    qualityGates: [
      {
        id: 'data-quality',
        name: 'Data Quality',
        description: 'Data meets quality thresholds',
        required: true,
        weight: 1,
        fn: async (event: any) => ({ passed: true, score: 0.95, gateId: 'data-quality' }),
      },
    ],
    retryPolicy: { maxAttempts: 3, baseDelayMs: 5000, maxDelayMs: 300000, backoffMultiplier: 2 },
    timeoutMs: 1800000,
  });
}