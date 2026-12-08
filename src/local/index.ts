// Local modules barrel export

// Events - only types NOT re-exported by subscriptions
export { createEvent, BaseEventSchema, type BaseEvent, QualityGateFn, EventNode, EventEdge, EventPath } from './events.js';
export { builtInQualityGates } from './events.js';

// Event Bus
export { EventBus, LocalEventStore, createEventBus, getEventBus, type EventStore, type EventQuery, type EventHandler } from './event-bus.js';

// Event Map
export { EventMap, createEventMap, getEventMap, resetEventMap, type EventMapConfig, type PathFindOptions, type PathResult, type NextEventSuggestion } from './event-map.js';

// Subscriptions
export { SubscriptionRegistry, getSubscriptionRegistry, resetSubscriptionRegistry, createSubscription, conditions, qualityGates, retryPolicies, type Subscription, type QualityGate, type QualityGateResult, type QualityGateContext, type SubscriptionConditionFn, type ConditionContext, type RetryPolicy } from './subscriptions.js';

// Automaton
export { Automaton, getAutomaton, createAutomaton, createProcess, processTemplates, type ProcessDefinition, type ProcessStep, type ProcessContext, type ProcessResult, type ProcessStepFn } from './automaton.js';

// Agent Handler
export { Agent, AgentRegistry, getAgentRegistry, createAgent, agentTemplates, type AgentConfig, type AgentSubscriptionConfig, type AgentContext, type AgentAction, type AgentState } from './agent-handler.js';

// Process Templates
export { ProcessTemplateRegistry, getTemplateRegistry, TemplateExecutor, getTemplateExecutor, type TemplateContext, type TemplateInput, type TemplateOutput, type ProcessTemplate, type TemplateStep, type TemplateExecutionContext } from './process-templates.js';

// Orchestrator
export { Orchestrator, getOrchestrator, createOrchestrator, getOrchestratorInstance, resetOrchestrator, type OrchestratorConfig, type Task, type AgentStatus, type ProcessStatus, type OrchestratorState } from './orchestrator.js';

// Store
export { loadState, saveState, initProject, createProject, createWorld, setWorldStatus, addNotebookEpisode, stateFile, emptyState, BUILTIN_PLUGINS } from './store.js';

// Config
export { loadConfig, BlatherConfigSchema, type BlatherConfig, developmentDefaults, productionDefaults } from './config.js';