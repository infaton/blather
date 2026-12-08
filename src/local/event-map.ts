import { EventBus, getEventBus } from './event-bus.js';
import { SubscriptionRegistry, getSubscriptionRegistry, resetSubscriptionRegistry } from './subscriptions.js';
import { BaseEvent, Subscription, EventNode, EventEdge, EventPath } from './events.js';
import { createEventBus } from './event-bus.js';
import { createSubscriptionRegistry } from './subscriptions.js';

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
// EVENT MAP / GRAPH — карта событий и поиск путей
// ============================================================

/**
 * EventMap — строит граф событий из подписок и ищет пути к целевым событиям
 */
export class EventMap {
  private eventBus: any;
  private registry: any;
  private graphCache: { nodes: Map<string, EventNode>; edges: EventEdge[] } | null = null;
  private cacheTimestamp: number = 0;
  private readonly CACHE_TTL = 5000; // 5 seconds

  constructor(eventBus?: any, registry?: any) {
    this.eventBus = eventBus || getEventBus();
    this.registry = registry || (() => {
      const { getSubscriptionRegistry } = require('./subscriptions.js');
      return getSubscriptionRegistry();
    })();
  }

  // ============================================================
  // GRAPH BUILDING
  // ============================================================

  private rebuildGraph(): void {
    const graph = this.registry.buildGraph();
    const nodes = new Map<string, EventNode>();
    const edges: EventEdge[] = [];

    // Create nodes
    for (const nodeType of graph.nodes) {
      nodes.set(nodeType, {
        eventType: nodeType,
        eventId: '',
        qualityScore: 1,
        timestamp: new Date().toISOString(),
        subscriptions: this.registry.getBySource(nodeType),
      });
    }

    // Create edges from subscriptions
    for (const sub of this.registry.getAll()) {
      if (!sub.enabled) continue;
      
      const fromNode = nodes.get(sub.sourceEventType);
      const toNode = nodes.get(sub.targetEventType);
      
      if (fromNode && toNode) {
        edges.push({
          from: fromNode,
          to: toNode,
          subscription: sub,
        });
      }
    }

    this.graphCache = { nodes, edges };
    this.cacheTimestamp = Date.now();
  }

  private ensureGraph(): void {
    if (!this.graphCache || Date.now() - this.cacheTimestamp > this.CACHE_TTL) {
      this.rebuildGraph();
    }
  }

  // ============================================================
  // PATH FINDING
  // ============================================================

  /**
   * Находит все пути от исходного события к целевому
   */
  findPaths(
    fromEventType: string,
    toEventType: string,
    options: PathFindOptions = {}
  ): PathResult[] {
    this.ensureGraph();
    
    if (!this.graphCache) return [];
    
    const { nodes, edges } = this.graphCache;
    const startNode = this.graphCache.nodes.get(fromEventType);
    const targetNode = this.graphCache.nodes.get(toEventType);
    
    if (!startNode || !targetNode) {
      return [];
    }

    const maxDepth = options.maxDepth ?? 10;
    const maxPaths = options.maxPaths ?? 10;
    const minQualityScore = options.minQualityScore ?? 0;

    const paths: EventPath[] = [];
    const visited = new Set<string>();

    const dfs = (currentNode: EventNode, currentPath: EventPath, depth: number): void => {
      if (depth > maxDepth) return;
      if (paths.length >= maxPaths) return;
      
      const currentType = currentNode.eventType;
      if (visited.has(currentType)) return;
      
      visited.add(currentType);
      currentPath.nodes.push(currentNode);

      if (currentType === toEventType) {
        // Found target
        const path = { ...currentPath };
        paths.push(path);
        visited.delete(currentType);
        currentPath.nodes.pop();
        return;
      }

      // Find outgoing edges
      const outgoingEdges = this.graphCache!.edges.filter(e => e.from.eventType === currentType);
      
      for (const edge of outgoingEdges) {
        const nextNode = this.graphCache!.nodes.get(edge.to.eventType);
        if (!nextNode) continue;
        
        currentPath.edges.push(edge);
        dfs(nextNode, currentPath, depth + 1);
        currentPath.edges.pop();
      }

      visited.delete(currentType);
      currentPath.nodes.pop();
    }

    const initialPath: EventPath = { nodes: [], edges: [], totalQualityScore: 0, estimatedDurationMs: 0 };
    dfs(this.graphCache.nodes.get(fromEventType)!, initialPath, 0);

    // Convert to PathResult with scores
    return paths
      .map(path => this.calculatePathResult(path))
      .filter(r => r.totalQualityScore >= (this.graphCache!.nodes.get(toEventType)?.qualityScore ?? 0) * (minQualityScore))
      .sort((a, b) => b.totalQualityScore - a.totalQualityScore)
      .slice(0, maxPaths);
  }

  private calculatePathResult(path: EventPath): PathResult {
    const qualityScores = path.nodes.map(n => n.qualityScore).filter(s => s > 0);
    const totalQualityScore = qualityScores.length > 0 
      ? qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length 
      : 0;

    // Find bottlenecks (nodes with low quality score)
    const bottlenecks = path.nodes.filter(n => n.qualityScore < 0.7);

    return {
      path,
      totalQualityScore,
      estimatedSteps: path.edges.length,
      bottlenecks,
    };
  }

  // ============================================================
  // NEXT EVENT SUGGESTIONS
  // ============================================================

  /**
   * Предлагает следующие события от текущего
   */
  suggestNextEvents(
    currentEvent: { type: string; quality?: { score: number; passed: boolean } },
    options: { maxSuggestions?: number; minQualityScore?: number } = {}
  ): NextEventSuggestion[] {
    this.ensureGraph();
    
    const currentNode = this.graphCache?.nodes.get(currentEvent.type);
    if (!currentNode || !this.graphCache) return [];

    const suggestions: NextEventSuggestion[] = [];
    const maxSuggestions = options.maxSuggestions ?? 5;
    const minQuality = options.minQualityScore ?? 0.5;

    // Get outgoing edges from current event type
    const outgoingEdges = this.graphCache.edges.filter(e => e.from.eventType === currentEvent.type);
    
    for (const edge of outgoingEdges) {
      if (!edge.subscription.enabled) continue;
      
      const targetNode = this.graphCache?.nodes.get(edge.to.eventType);
      if (!targetNode) continue;

      // Calculate quality score for this transition
      const gatePassed = edge.subscription.qualityGates.filter(g => g.required).every(g => true); // simplified
      const qualityScore = edge.subscription.qualityGates.length > 0 
        ? edge.subscription.qualityGates.filter(g => g.required).length / edge.subscription.qualityGates.length 
        : 1;

      if (qualityScore < (options.minQualityScore ?? 0)) continue;

      suggestions.push({
        eventType: edge.to.eventType,
        subscription: edge.subscription,
        qualityScore,
        reason: `Transition via ${edge.subscription.name} (${edge.subscription.qualityGates.length} quality gates)`,
      });
    }

    return suggestions
      .sort((a, b) => b.qualityScore - a.qualityScore)
      .slice(0, options.maxSuggestions ?? 5);
  }

  // ============================================================
  // GRAPH ANALYSIS
  // ============================================================

  getGraph(): { nodes: string[]; edges: { from: string; to: string; subscription: string }[] } {
    this.ensureGraph();
    return this.registry.buildGraph();
  }

  getNodeInfo(eventType: string): EventNode | undefined {
    this.ensureGraph();
    return this.graphCache?.nodes.get(eventType);
  }

  getDownstream(eventType: string): string[] {
    this.ensureGraph();
    if (!this.graphCache) return [];
    
    const visited = new Set<string>();
    const result: string[] = [];
    
    const dfs = (nodeType: string) => {
      if (visited.has(nodeType)) return;
      visited.add(nodeType);
      
      const edges = this.graphCache!.edges.filter(e => e.from.eventType === nodeType);
      for (const edge of edges) {
        if (!visited.has(edge.to.eventType)) {
          result.push(edge.to.eventType);
          dfs(edge.to.eventType);
        }
      }
    };
    
    dfs(eventType);
    return result;
  }

  getUpstream(eventType: string): string[] {
    this.ensureGraph();
    if (!this.graphCache) return [];
    
    const visited = new Set<string>();
    const result: string[] = [];
    
    const dfs = (nodeType: string) => {
      if (visited.has(nodeType)) return;
      visited.add(nodeType);
      
      const edges = this.graphCache!.edges.filter(e => e.to.eventType === nodeType);
      for (const edge of edges) {
        if (!visited.has(edge.from.eventType)) {
          result.push(edge.from.eventType);
          dfs(edge.from.eventType);
        }
      }
    };
    
    dfs(eventType);
    return result;
  }

  findCycles(): string[][] {
    this.ensureGraph();
    if (!this.graphCache) return [];
    
    const cycles: string[][] = [];
    const visited = new Set<string>();
    const recStack = new Set<string>();
    const path: string[] = [];
    
    const dfs = (nodeType: string) => {
      visited.add(nodeType);
      recStack.add(nodeType);
      path.push(nodeType);
      
      const edges = this.graphCache!.edges.filter(e => e.from.eventType === nodeType);
      for (const edge of edges) {
        const next = edge.to.eventType;
        if (!visited.has(next)) {
          dfs(next);
        } else if (recStack.has(next)) {
          // Found cycle
          const cycleStart = path.indexOf(next);
          cycles.push(path.slice(cycleStart).concat(next));
        }
      }
      
      recStack.delete(nodeType);
      path.pop();
    };
    
    for (const nodeType of this.graphCache.nodes.keys()) {
      if (!visited.has(nodeType)) {
        dfs(nodeType);
      }
    }
    
    return cycles;
  }

  clearCache(): void {
    this.graphCache = null;
    this.cacheTimestamp = 0;
  }
}

// ============================================================
// FACTORY
// ============================================================

let globalEventMap: EventMap | null = null;

export function createEventMap(eventBus?: any, registry?: any): EventMap {
  return new EventMap(eventBus, registry);
}

export function getEventMap(eventBus?: any, registry?: any): EventMap {
  if (!globalEventMap) {
    globalEventMap = new EventMap(eventBus, registry);
  }
  return globalEventMap;
}

export function resetEventMap(): void {
  globalEventMap = null;
}

// Types are exported via their interface declarations above