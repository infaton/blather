import { EventBus, getEventBus } from './event-bus.js';
import { EventMap, getEventMap } from './event-map.js';
import { SubscriptionRegistry, getSubscriptionRegistry } from './subscriptions.js';
import { Automaton, getAutomaton } from './automaton.js';
import { Agent, AgentRegistry, getAgentRegistry, AgentConfig, AgentSubscriptionConfig } from './agent-handler.js';
import { TemplateExecutor, getTemplateExecutor, ProcessTemplateRegistry, getTemplateRegistry } from './process-templates.js';
import { createEvent, BaseEvent, Subscription, QualityGate, ProcessDefinition } from './events.js';
import { conditions, qualityGates, retryPolicies } from './subscriptions.js';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';

// ============================================================
// ORCHESTRATOR — центральный координатор агентов и процессов
// ============================================================

export interface OrchestratorConfig {
  autoStartAgents?: boolean;
  maxConcurrentProcesses?: number;
  defaultRetryPolicy?: any;
  healthCheckIntervalMs?: number;
}

export interface Task {
  id: string;
  type: string;
  payload: any;
  priority: number;
  status: 'pending' | 'assigned' | 'running' | 'completed' | 'failed' | 'retrying';
  assignedAgent?: string;
  createdAt: string;
  updatedAt: string;
  attempts: number;
  maxAttempts: number;
  result?: any;
  error?: string;
}

export interface AgentStatus {
  name: string;
  status: 'idle' | 'running' | 'paused' | 'error' | 'stopped';
  currentTask?: string;
  processedEvents: number;
  errors: string[];
  lastHeartbeat: string;
}

export interface ProcessStatus {
  id: string;
  templateId: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'retrying';
  currentStep?: string;
  progress: number;
  startedAt: string;
  updatedAt: string;
  assignedAgent?: string;
  error?: string;
}

export interface OrchestratorState {
  status: 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
  agents: Map<string, AgentStatus>;
  tasks: Map<string, Task>;
  processes: Map<string, any>;
  startTime?: string;
  lastHealthCheck?: string;
}

export class Orchestrator {
  private eventBus: any;
  private eventMap: any;
  private automaton: any;
  private eventStore: any;
  private subscriptionRegistry: any;
  private agentRegistry: any;
  private templateExecutor: any;
  private templateRegistry: any;

  private state: OrchestratorState;
  private config: OrchestratorConfig;
  private healthCheckTimer?: NodeJS.Timeout;
  private taskQueue: Task[] = [];
  private runningProcesses: Map<string, any> = new Map();
  private maxConcurrentProcesses: number;

  constructor(config: OrchestratorConfig = {}) {
    this.config = {
      autoStartAgents: true,
      maxConcurrentProcesses: 10,
      defaultRetryPolicy: { maxAttempts: 3, baseDelayMs: 5000, maxDelayMs: 60000, backoffMultiplier: 2 },
      healthCheckIntervalMs: 30000,
      ...config,
    };

    this.maxConcurrentProcesses = this.config.maxConcurrentProcesses || 10;

    // Initialize core services
    this.eventBus = getEventBus();
    this.eventMap = getEventMap(this.eventBus);
    this.automaton = getAutomaton();
    this.eventStore = this.eventBus.getStore();
    this.subscriptionRegistry = getSubscriptionRegistry();
    this.agentRegistry = getAgentRegistry();
    this.templateExecutor = getTemplateExecutor();
    this.templateRegistry = getTemplateRegistry();

    this.state = {
      status: 'stopped',
      agents: new Map(),
      tasks: new Map(),
      processes: new Map(),
    };

    // Initialize built-in orchestration subscriptions
    this.setupOrchestrationSubscriptions();
  }

  // ============================================================
  // ORCHESTRATION SUBSCRIPTIONS
  // ============================================================

  private setupOrchestrationSubscriptions(): void {
    // Subscribe to process completion events
    this.eventBus.onEventHandler('template.execution.complete', async (event: any) => {
      await this.handleProcessComplete(event);
    });

    this.eventBus.onEventHandler('template.execution.failed', async (event: any) => {
      await this.handleProcessFailed(event);
    });

    // Subscribe to agent status updates
    this.eventBus.onEventHandler('agent.heartbeat', async (event: any) => {
      await this.updateAgentStatus(event.payload);
    });

    this.eventBus.onEventHandler('agent.error', async (event: any) => {
      await this.handleAgentError(event.payload);
    });

    // Task assignment
    this.eventBus.onEventHandler('orchestrator.assign', async (event: any) => {
      await this.assignTask(event.payload);
    });

    // Process control
    this.eventBus.onEventHandler('orchestrator.start-process', async (event: any) => {
      await this.startProcess(event.payload);
    });

    this.eventBus.onEventHandler('orchestrator.stop-process', async (event: any) => {
      await this.stopProcess(event.payload.processId);
    });

    // Agent registration
    this.eventBus.onEventHandler('agent.register', async (event: any) => {
      await this.registerAgent(event.payload);
    });

    this.eventBus.onEventHandler('agent.unregister', async (event: any) => {
      await this.unregisterAgent(event.payload.agentName);
    });
  }

  // ============================================================
  // LIFECYCLE
  // ============================================================

  async start(): Promise<void> {
    if (this.state.status !== 'stopped') return;

    this.state.status = 'starting';
    console.log('[Orchestrator] Starting...');

    // Start health check timer
    this.startHealthCheck();

    // Auto-start built-in agents if configured
    if (this.config.autoStartAgents) {
      await this.startBuiltInAgents();
    }

    this.state.status = 'running';
    this.state.startTime = new Date().toISOString();
    console.log('[Orchestrator] Started successfully');

    // Publish orchestrator started event
    await this.getEventBusInstance().publish(createEvent('orchestrator.started', {
      timestamp: new Date().toISOString(),
      config: this.config,
    }));
  }

  async stop(): Promise<void> {
    if (this.state.status === 'stopped') return;

    this.state.status = 'stopping';
    console.log('[Orchestrator] Stopping...');

    // Stop health check
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = undefined;
    }

    // Stop all running processes
    for (const [processId, process] of this.runningProcesses) {
      await this.stopProcess(process.id);
    }

    // Shutdown all agents
    await this.agentRegistry.shutdownAll();

    this.state.status = 'stopped';
    console.log('[Orchestrator] Stopped');

    await this.getEventBusInstance().publish(createEvent('orchestrator.stopped', {
      timestamp: new Date().toISOString(),
    }));
  }

  async restart(): Promise<void> {
    await this.stop();
    await this.start();
  }

  // ============================================================
  // AGENT MANAGMENT
  // ============================================================

  private async startBuiltInAgents(): Promise<void> {
    const { agentTemplates } = require('./agent-handler.js');
    const agentRegistry = require('./agent-handler.js').getAgentRegistry();

    // Start logger agent
    const logger = agentTemplates.logger('system-logger');
    const loggerAgent = require('./agent-handler.js').createAgent(logger);
    loggerAgent.subscribe({
      eventType: '*',
      handler: async (event: any) => [
        { type: 'log', payload: `[${event.type}] ${JSON.stringify(event.payload).slice(0, 200)}` },
      ],
    });

    // Start mapper agent
    const mapper = agentTemplates.mapper('system-mapper');
    const mapperAgent = require('./agent-handler.js').createAgent(mapper);
    await mapperAgent.subscribe({
      eventType: 'task.created',
      handler: async (event: any, ctx: any) => {
        const suggestions = await ctx.agent.suggestNextEvents(event);
        return [
          { type: 'log', payload: `Next steps for ${event.type}: ${suggestions.map((s: any) => s.eventType).join(', ')}` },
        ];
      },
    });

    console.log('[Orchestrator] Built-in agents started');
  }

  async registerAgent(payload: { config: AgentConfig }): Promise<void> {
    const { agentHandler } = require('./agent-handler.js');
    const agent = require('./agent-handler.js').createAgent(payload.config);
    this.agentRegistry.register(agent);

    // Update state
    this.state.agents.set(payload.config.name, {
      name: payload.config.name,
      status: 'idle',
      processedEvents: 0,
      errors: [],
      lastHeartbeat: new Date().toISOString(),
    });

    await this.getEventBusInstance().publish(createEvent('agent.registered', {
      agentName: payload.config.name,
      timestamp: new Date().toISOString(),
    }));
  }

  async unregisterAgent(agentName: string): Promise<void> {
    this.agentRegistry.unregister(agentName);
    this.state.agents.delete(agentName);

    await this.getEventBusInstance().publish(createEvent('agent.unregistered', {
      agentName,
      timestamp: new Date().toISOString(),
    }));
  }

  async updateAgentStatus(payload: { agentName: string; status: string; currentTask?: string }): Promise<void> {
    const agentStatus = this.state.agents.get(payload.agentName);
    if (agentStatus) {
      agentStatus.status = payload.status as any;
      agentStatus.currentTask = payload.currentTask;
      agentStatus.lastHeartbeat = new Date().toISOString();
    }
  }

  async handleAgentError(payload: { agentName: string; error: string }): Promise<void> {
    const agentStatus = this.state.agents.get(payload.agentName);
    if (agentStatus) {
      agentStatus.status = 'error';
      agentStatus.errors.push(payload.error);
    }

    // Try to restart agent if configured
    await this.getEventBusInstance().publish(createEvent('orchestrator.agent-error', {
      agentName: payload.agentName,
      error: payload.error,
      timestamp: new Date().toISOString(),
    }));
  }

  // ============================================================
  // TASK MANAGEMENT
  // ============================================================

  createTask(input: Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'attempts' | 'status'>): Task {
    const task: Task = {
      ...input,
      id: uuidv4(),
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      attempts: 0,
    };

    this.state.tasks.set(task.id, task);
    this.taskQueue.push(task);
    this.taskQueue.sort((a, b) => b.priority - a.priority);

    this.getEventBusInstance().publish(createEvent('orchestrator.task-created', {
      taskId: task.id,
      type: task.type,
      priority: task.priority,
    }));

    return task;
  }

  async assignTask(payload: { taskId: string; agentName?: string }): Promise<void> {
    const task = this.state.tasks.get(payload.taskId);
    if (!task) return;

    let targetAgent = payload.agentName;
    
    if (!targetAgent) {
      // Auto-assign based on agent capabilities/load
      targetAgent = this.findBestAgent(payload.taskId);
    }

    if (!targetAgent) {
      task.status = 'pending';
      return;
    }

    task.status = 'assigned';
    task.assignedAgent = targetAgent;
    task.updatedAt = new Date().toISOString();

    const agent = this.agentRegistry.get(targetAgent);
    if (agent) {
      await agent.handleEvent(createEvent('orchestrator.task-assigned', {
        taskId: payload.taskId,
        task: this.state.tasks.get(payload.taskId),
      }));
    }

    await this.getEventBusInstance().publish(createEvent('orchestrator.task-assigned', {
      taskId: payload.taskId,
      agent: targetAgent,
    }));
  }

  private findBestAgent(taskId: string): string | undefined {
    // Simple load balancing - find agent with least tasks
    const agents = this.agentRegistry.getAll();
    let bestAgent: string | undefined;
    let minTasks = Infinity;

    for (const agent of this.agentRegistry.getAll()) {
      const agentTasks = Array.from(this.state.tasks.values())
        .filter(t => t.assignedAgent === agent.name && t.status !== 'completed').length;
      
      if (agentTasks < minTasks && agent.state.status === 'idle') {
        minTasks = agentTasks;
        bestAgent = agent.name;
      }
    }

    return bestAgent;
  }

  // ============================================================
  // PROCESS MANAGEMENT
  // ============================================================

  async startProcess(payload: { templateId: string; input: any; options?: any }): Promise<string> {
    const processId = `proc-${uuidv4()}`;
    
    const processStatus = {
      id: processId,
      templateId: payload.templateId,
      status: 'pending',
      progress: 0,
      currentStep: undefined,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      error: undefined,
    };

    this.runningProcesses.set(processId, { 
      id: processId, 
      templateId: payload.templateId,
      input: payload.input,
      options: payload.options,
      status: processStatus,
    });

    // Execute asynchronously
    this.executeProcess(processId, payload.templateId, payload.input, payload.options).catch(err => {
      console.error(`[Orchestrator] Process ${processId} failed:`, err);
    });

    return processId;
  }

  private async executeProcess(processId: string, templateId: string, input: any, options: any): Promise<void> {
    const process = this.runningProcesses.get(processId);
    if (!process) return;

    try {
      process.status.status = 'running';
      process.status.updatedAt = new Date().toISOString();

      const result = await require('./process-templates.js').getTemplateExecutor().execute(
        process.templateId,
        input,
        { maxAttempts: 3 }
      );

      if (result.success) {
        process.status.status = 'completed';
        process.status.progress = 100;
        process.result = result.result;
      } else {
        process.status.status = 'failed';
        process.error = result.error;
      }
    } catch (error) {
      process.status.status = 'failed';
      process.error = error instanceof Error ? error.message : String(error);
    } finally {
      process.status.updatedAt = new Date().toISOString();
      process.status.progress = process.status.status === 'completed' ? 100 : process.status.progress;
      
      await this.getEventBusInstance().publish(createEvent('orchestrator.process-complete', {
        processId: process.id,
        status: process.status.status,
        result: process.result,
        error: process.error,
      }));
    }
  }

  async stopProcess(processId: string): Promise<void> {
    const process = this.runningProcesses.get(processId);
    if (!process) return;

    // TODO: Implement process cancellation via automaton
    process.status.status = 'stopped';
    process.status.updatedAt = new Date().toISOString();

    this.runningProcesses.delete(processId);

    await this.getEventBusInstance().publish(createEvent('orchestrator.process-stopped', {
      processId,
      timestamp: new Date().toISOString(),
    }));
  }

  async handleProcessComplete(event: any): Promise<void> {
    const { processId, result } = event.payload;
    const process = this.runningProcesses.get(processId);
    
    if (process) {
      process.status.status = 'completed';
      process.status.progress = 100;
      process.status.updatedAt = new Date().toISOString();
      process.result = result;
    }
  }

  async handleProcessFailed(event: any): Promise<void> {
    const { processId, error, attempts } = event.payload;
    const process = this.runningProcesses.get(processId);
    
    if (process) {
      process.status.attempts = (process.status.attempts || 0) + 1;
      
      if (process.status.attempts < 3) {
        // Retry
        process.status.status = 'retrying';
        process.status.updatedAt = new Date().toISOString();
        
        // Retry with delay
        setTimeout(() => {
          this.executeProcess(processId, process.templateId, process.input, process.options).catch(console.error);
        }, 5000 * process.status.attempts);
      } else {
        process.status.status = 'failed';
        process.error = error;
        process.status.updatedAt = new Date().toISOString();
      }
    }
  }

  // ============================================================
  // HEALTH CHECK
  // ============================================================

  private startHealthCheck(): void {
    this.healthCheckTimer = setInterval(async () => {
      await this.performHealthCheck();
    }, this.config.healthCheckIntervalMs || 30000);
  }

  private async performHealthCheck(): Promise<void> {
    this.state.lastHealthCheck = new Date().toISOString();

    // Check agents
    for (const [name, status] of this.state.agents) {
      const lastHeartbeat = new Date(status.lastHeartbeat).getTime();
      const now = Date.now();
      
      if (now - lastHeartbeat > 60000) { // 1 minute timeout
        status.status = 'error';
        status.errors.push('Heartbeat timeout');
      }
    }

    // Check processes
    for (const [id, process] of this.runningProcesses) {
      const duration = Date.now() - new Date(process.status.startedAt).getTime();
      if (duration > 3600000) { // 1 hour timeout
        process.status.status = 'error';
        process.status.error = 'Process timeout';
        await this.stopProcess(id);
      }
    }

    // Publish health check event
    await this.getEventBusInstance().publish(createEvent('orchestrator.health-check', {
      timestamp: new Date().toISOString(),
      agents: Array.from(this.state.agents.entries()).map(([agentName, status]) => ({ agentName, ...status })),
      processes: Array.from(this.runningProcesses.entries()).map(([id, p]) => ({ id: p.id, ...p.status })),
      queueLength: this.taskQueue.length,
    }));
  }

  // ============================================================
  // STATUS & MONITORING
  // ============================================================

  getState(): OrchestratorState {
    return {
      ...this.state,
      agents: new Map(this.state.agents),
      tasks: new Map(this.state.tasks),
      processes: new Map(this.state.processes),
    };
  }

  getAgentStatus(name: string): AgentStatus | undefined {
    return this.state.agents.get(name);
  }

  getAllAgents(): AgentStatus[] {
    return Array.from(this.state.agents.values());
  }

  getTask(id: string): Task | undefined {
    return this.state.tasks.get(id);
  }

  getAllTasks(): Task[] {
    return Array.from(this.state.tasks.values());
  }

  getProcess(id: string): any {
    return this.runningProcesses.get(id);
  }

  getAllProcesses(): any[] {
    return Array.from(this.runningProcesses.values());
  }

  getQueueLength(): number {
    return this.taskQueue.length;
  }

  getRunningProcessCount(): number {
    return Array.from(this.runningProcesses.values())
      .filter(p => p.status.status === 'running').length;
  }

  // ============================================================
  // UTILITIES
  // ============================================================

  getEventBusInstance() {
    return getEventBus();
  }

  getEventMapInstance() {
    return getEventMap();
  }

  getAutomatonInstance() {
    return this.automaton;
  }

  getEventStoreInstance() {
    return this.eventStore;
  }

  getSubscriptionRegistryInstance() {
    return this.subscriptionRegistry;
  }

  getAgentRegistryInstance() {
    return this.agentRegistry;
  }

  getTemplateExecutorInstance() {
    return this.templateExecutor;
  }

  getTemplateRegistryInstance() {
    return this.templateRegistry;
  }
}

let globalOrchestrator: Orchestrator | null = null;

export function getOrchestrator(config?: OrchestratorConfig): Orchestrator {
  if (!globalOrchestrator) {
    globalOrchestrator = new Orchestrator(config);
  }
  return globalOrchestrator;
}

export function createOrchestrator(config?: OrchestratorConfig): Orchestrator {
  return new Orchestrator(config);
}

export function getOrchestratorInstance(): Orchestrator | null {
  return globalOrchestrator;
}

export function resetOrchestrator(): void {
  globalOrchestrator = null;
}