import { describe, it, expect, vi } from 'vitest';
import { createPluginRegistry, loadPlugins, BlatherPlugin } from '../plugins/index';
import { Mastra } from '@mastra/core';

describe('Plugin System', () => {
  it('should create plugin registry', () => {
    const registry = createPluginRegistry();
    
    expect(registry.plugins).toBeInstanceOf(Map);
    expect(registry.getAll()).toHaveLength(0);
  });

  it('should register and retrieve plugins', () => {
    const registry = createPluginRegistry();
    
    const plugin: BlatherPlugin = {
      name: 'test-plugin',
      version: '1.0.0',
      setup: vi.fn(),
    };
    
    registry.register(plugin);
    
    expect(registry.get('test-plugin')).toBe(plugin);
    expect(registry.getAll()).toHaveLength(1);
  });

  it('should throw on duplicate registration', () => {
    const registry = createPluginRegistry();
    
    const plugin: BlatherPlugin = {
      name: 'test-plugin',
      version: '1.0.0',
      setup: vi.fn(),
    };
    
    registry.register(plugin);
    
    expect(() => registry.register(plugin)).toThrow('already registered');
  });

  it('should resolve dependencies', () => {
    const registry = createPluginRegistry();
    
    const pluginA: BlatherPlugin = { name: 'a', version: '1.0.0', setup: vi.fn(), dependencies: [] };
    const pluginB: BlatherPlugin = { name: 'b', version: '1.0.0', setup: vi.fn(), dependencies: ['a'] };
    const pluginC: BlatherPlugin = { name: 'c', version: '1.0.0', setup: vi.fn(), dependencies: ['a', 'b'] };
    
    registry.register(pluginA);
    registry.register(pluginB);
    registry.register(pluginC);
    
    expect(registry.resolveDependencies('a')).toEqual([]);
    expect(registry.resolveDependencies('b')).toEqual(['a']);
    expect(registry.resolveDependencies('c')).toEqual(['a', 'b']);
  });

  it('should unregister plugins', () => {
    const registry = createPluginRegistry();
    
    const plugin: BlatherPlugin = { name: 'test', version: '1.0.0', setup: vi.fn() };
    registry.register(plugin);
    expect(registry.get('test')).toBeDefined();
    
    registry.unregister('test');
    expect(registry.get('test')).toBeUndefined();
  });
});

describe('Plugin Loading', () => {
  it.skip('should load plugins in dependency order', async () => {
    const mastra = new Mastra({ tools: {}, storage: {} as any });
    const registry = createPluginRegistry();
    
    const loadOrder: string[] = [];
    
    const pluginA: BlatherPlugin = {
      name: 'a', version: '1.0.0', setup: async () => { loadOrder.push('a'); },
      dependencies: [],
    };
    const pluginB: BlatherPlugin = {
      name: 'b', version: '1.0.0', setup: async () => { loadOrder.push('b'); },
      dependencies: ['a'],
    };
    const pluginC: BlatherPlugin = {
      name: 'c', version: '1.0.0', setup: async () => { loadOrder.push('c'); },
      dependencies: ['b'],
    };
    
    registry.register(pluginA);
    registry.register(pluginB);
    registry.register(pluginC);
    
    await loadPlugins(mastra, registry, {
      a: { enabled: true },
      b: { enabled: true },
      c: { enabled: true },
    });
    
    expect(loadOrder).toEqual(['a', 'b', 'c']);
  });

  it.skip('should skip disabled plugins', async () => {
    const mastra = new Mastra({ tools: {}, storage: {} as any });
    const registry = createPluginRegistry();
    
    const loadOrder: string[] = [];
    
    const pluginA: BlatherPlugin = { name: 'a', version: '1.0.0', setup: async () => { loadOrder.push('a'); }, dependencies: [] };
    const pluginB: BlatherPlugin = { name: 'b', version: '1.0.0', setup: async () => { loadOrder.push('b'); }, dependencies: ['a'] };
    
    registry.register(pluginA);
    registry.register(pluginB);
    
    await loadPlugins(mastra, registry, {
      a: { enabled: true },
      b: { enabled: false },
    });
    
    expect(loadOrder).toEqual(['a']);
  });

  it.skip('should throw when dependency is disabled', async () => {
    const mastra = new Mastra({ tools: {}, storage: {} as any });
    const registry = createPluginRegistry();
    
    const pluginA: BlatherPlugin = { name: 'a', version: '1.0.0', setup: vi.fn(), dependencies: [] };
    const pluginB: BlatherPlugin = { name: 'b', version: '1.0.0', setup: vi.fn(), dependencies: ['a'] };
    
    registry.register(pluginA);
    registry.register(pluginB);
    
    await expect(
      loadPlugins(mastra, registry, {
        a: { enabled: false },
        b: { enabled: true },
      })
    ).rejects.toThrow('requires a but it\'s disabled');
  });
});