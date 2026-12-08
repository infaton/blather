import { EventBus, getEventBus } from './event-bus.js';
import { EventMap, getEventMap, resetEventMap } from './event-map.js';
import { SubscriptionRegistry, getSubscriptionRegistry, resetSubscriptionRegistry, createSubscription } from './subscriptions.js';
import { Automaton } from './automaton.js';
import { createEvent, BaseEvent, Subscription, QualityGate, ProcessDefinition, ProcessStep } from './events.js';
import { conditions, qualityGates, retryPolicies } from './subscriptions.js';
import { z } from 'zod';

// ============================================================
// AGENT EVENT HANDLER — агент, подписанный на события
// ============================================================

export interface AgentConfig {
  name: string;
  description: string;
  subscriptions: AgentSubscriptionConfig[];
  onEvent?: (event: any, context: AgentContext) => Promise<void>;
}

export interface AgentSubscriptionConfig {
  eventType: string;
  condition?: (event: any) => boolean | Promise<boolean>;
  handler: (event: any, context: AgentContext) => Promise<AgentAction[]>;
  qualityGates?: any[];
  retryPolicy?: any;
}

export interface AgentContext {
  agent: Agent;
  eventBus: any;
  eventMap: any;
  automaton: any;
  eventStore: any;
  registry: any;
  currentEvent: any;
}

export interface AgentAction {
  type: 'publish_event' | 'run_process' | 'create_subscription' | 'suggest_next' | 'log';
  payload: any;
  metadata?: Record<string, unknown>;
}

export interface AgentState {
  name: string;
  status: 'idle' | 'running' | 'paused' | 'error';
  lastEvent?: string;
  lastAction?: string;
  processedEvents: number;
  errors: string[];
}

/**
 * Agent — автономный обработчик событий
 */
export class Agent {
  public readonly name: string;
  public readonly description: string;
  public state: AgentState;
  private eventBus: any;
  private eventMap: any;
  private automaton: any;
  private eventStore: any;
  private registry: any;
  private subscriptions: Map<string, string | (() => void)> = new Map();
  private handlers: Map<string, (event: any, context: AgentContext) => Promise<any[]>> = new Map();
  private running: boolean = false;

  constructor(config: AgentConfig) {
    this.name = config.name;
    this.description = config.description;
    this.state = {
      name: config.name,
      status: 'idle',
      processedEvents: 0,
      errors: [],
    };

    this.eventBus = getEventBus();
    this.eventMap = getEventMap(this.eventBus);
    this.automaton = new (require('./automaton.js').Automaton)(this.eventBus.getStore());
    this.eventStore = this.eventBus.getStore();
    const { getSubscriptionRegistry } = require('./subscriptions.js');
    this.registry = getSubscriptionRegistry(this.eventBus);
  }

  async subscribe(config: AgentSubscriptionConfig): Promise<string> {
    const subId = await this.registry.createAndRegister(
      `${this.name}-${config.eventType}`,
      config.eventType,
      `agent-${this.name}-response`,
      {
        condition: config.condition || (() => true),
        qualityGates: config.qualityGates || [],
        retryPolicy: config.retryPolicy || { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30000, backoffMultiplier: 2 },
        enabled: true,
      }
    );

    // Subscribe to EventBus
    const unsubscribe = this.eventBus.onEventHandler(config.eventType, (event: any) => {
      this.handleEvent(event).catch(err => {
        this.state.errors.push(`${config.eventType}: ${err instanceof Error ? err.message : String(err)}`);
      });
    });

    this.subscriptions.set(config.eventType, config.eventType);
    this.handlers.set(config.eventType, config.handler);
    this.subscriptions.set(`_unsub_${config.eventType}`, unsubscribe);
    
    return config.eventType;
  }

  async unsubscribe(eventType: string): Promise<void> {
    const unsubscribe = this.subscriptions.get(`_unsub_${eventType}`);
    if (typeof unsubscribe === 'function') {
      unsubscribe();
      this.subscriptions.delete(`_unsub_${eventType}`);
    }
    this.handlers.delete(eventType);
    this.subscriptions.delete(eventType);
  }

  async handleEvent(event: any): Promise<AgentAction[]> {
    this.state.status = 'running';
    this.state.lastEvent = event.type;
    this.state.processedEvents++;

    const handler = this.handlers.get(event.type);
    if (!handler) {
      return [{ type: 'log', payload: `No handler for event type: ${event.type}` }];
    }

    const context: any = {
      agent: this,
      eventBus: this.eventBus,
      eventMap: this.eventMap,
      automaton: this.automaton,
      eventStore: this.eventStore,
      registry: this.registry,
      currentEvent: event,
    };

    try {
      const actions = await handler(event, context);
      this.state.status = 'idle';
      this.state.lastAction = actions.map(a => a.type).join(', ');
      return actions;
    } catch (error) {
      this.state.status = 'error';
      this.state.errors.push(`${event.type}: ${error instanceof Error ? error.message : String(error)}`);
      return [{ type: 'log', payload: `Error handling ${event.type}: ${error}` }];
    }
  }

  async executeAction(action: any): Promise<any> {
    switch (action.type) {
      case 'publish_event':
        const event = action.payload;
        await this.eventBus.publish(event);
        return { success: true, eventId: event.id };

      case 'run_process':
        const { processId, sourceEvent, targetEventType, options } = action.payload;
        const result = await this.automaton.runProcess(processId, sourceEvent, targetEventType, options);
        return { success: result.success, result };

      case 'create_subscription':
        const subConfig = action.payload;
        await this.subscribe(subConfig);
        return { success: true };

      case 'suggest_next':
        const suggestions = this.eventMap.suggestNextEvents(action.payload, {
          maxSuggestions: 5,
          minQualityScore: 0.5,
        });
        return { success: true, suggestions };

      case 'log':
        console.log(`[Agent ${this.name}] ${action.payload}`);
        return { success: true };

      default:
        return { success: false, error: `Unknown action type: ${action.type}` };
    }
  }

  async suggestNextEvents(event: any): Promise<any[]> {
    return this.eventMap.suggestNextEvents(event, {
      maxSuggestions: 5,
      minQualityScore: 0.5,
    });
  }

  async findPathTo(targetEventType: string, fromEventType?: string): Promise<any[]> {
    const from = fromEventType || this.state.lastEvent;
    if (!from) return [];
    return this.eventMap.findPaths(from, targetEventType, { maxPaths: 3, maxDepth: 5 });
  }

  getState(): AgentState {
    return { ...this.state };
  }

  getName(): string {
    return this.name;
  }

  getStatus(): string {
    return this.state.status;
  }

  async shutdown(): Promise<void> {
    this.running = false;
    this.state.status = 'idle';
    for (const eventType of this.subscriptions.keys()) {
      await this.unsubscribe(eventType);
    }
  }
}

// ============================================================
// BUILT-IN AGENT TEMPLATES
// ============================================================

export const agentTemplates = {
  logger: (name: string) => ({
    name,
    description: 'Logs all events',
    subscriptions: [
      {
        eventType: '*',
        handler: async (event: any) => [
          { type: 'log', payload: `Event: ${event.type} - ${JSON.stringify(event.payload)}` },
        ],
      },
    ],
  }),

  mapper: (name: string) => ({
    name,
    description: 'Builds event map and suggests next steps',
    subscriptions: [
      {
        eventType: 'task.created',
        handler: async (event: any, ctx: any) => {
          const suggestions = await ctx.agent.suggestNextEvents(event);
          return [
            { type: 'log', payload: `Next steps for ${event.type}: ${suggestions.map((s: any) => s.eventType).join(', ')}` },
          ];
        },
      },
    ],
  }),

  executor: (name: string) => ({
    name,
    description: 'Executes processes in response to events',
    subscriptions: [
      {
        eventType: 'process.start',
        handler: async (event: any, ctx: any) => {
          const { processId, targetEventType } = event.payload;
          return [
            { type: 'run_process', payload: { processId, sourceEvent: event, targetEventType } },
          ];
        },
      },
    ],
  }),

  router: (name: string, routes: Record<string, string>) => ({
    name,
    description: 'Routes events to target event types',
    subscriptions: Object.entries(routes).map(([source, target]) => ({
      eventType: source,
      handler: async (event: any) => [
        { type: 'publish_event', payload: { type: target, payload: { ...event.payload, sourceEventId: event.id } } },
      ],
    })),
  }),

  validator: (name: string, schema: any, targetEvent: string) => ({
    name,
    description: `Validates events against schema, emits ${targetEvent} on success`,
    subscriptions: [
      {
        eventType: '*',
        condition: (event: any) => event.type !== targetEvent,
        handler: async (event: any) => {
          const result = schema.safeParse(event.payload);
          if (result.success) {
            return [{ type: 'publish_event', payload: { type: targetEvent, payload: { ...event.payload, validated: true } } }];
          } else {
            return [{ type: 'log', payload: `Validation failed for ${event.type}: ${result.error.message}` }];
          }
        },
      },
    ],
  }),
};

// ============================================================
// AGENT REGISTRY
// ============================================================

export class AgentRegistry {
  private agents: Map<string, any> = new Map();

  register(agent: any): void {
    this.agents.set(agent.name, agent);
  }

  unregister(name: string): void {
    const agent = this.agents.get(name);
    if (agent) {
      agent.shutdown();
      this.agents.delete(name);
    }
  }

  get(name: string): any {
    return this.agents.get(name);
  }

  getAll(): any[] {
    return Array.from(this.agents.values());
  }

  async broadcast(event: any): Promise<any[][]> {
    const results = await Promise.all(
      Array.from(this.agents.values()).map(agent => agent.handleEvent(event))
    );
    return results.flat();
  }

  async shutdownAll(): Promise<void> {
    await Promise.all(Array.from(this.agents.values()).map(a => a.shutdown()));
  }
}

let globalAgentRegistry: AgentRegistry | null = null;

export function getAgentRegistry(): AgentRegistry {
  if (!globalAgentRegistry) {
    globalAgentRegistry = new AgentRegistry();
  }
  return globalAgentRegistry;
}

export function createAgent(config: any): any {
  const agent = new Agent(config);
  getAgentRegistry().register(agent);
  return agent;
}

// Types are exported via interface declarations above