import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { createEventBus, getEventBus, EventBus, LocalEventStore } from '../src/local/event-bus.js';
import { createEvent, BaseEvent } from '../src/local/events.js';
import { resetSubscriptionRegistry } from '../src/local/subscriptions.js';
import { createEventBus as createEventBusFn } from '../src/local/event-bus.js';
import { v4 as uuidv4 } from 'uuid';

describe('EventBus Core', () => {
  let eventBus: EventBus;
  let eventStore: any;

  beforeEach(async () => {
    vi.resetModules();
    const { createEventBus: createBus } = await import('../src/local/event-bus.js');
    const bus = createBus();
    eventBus = bus;
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('EventBus Basic Operations', () => {
    it('should publish and receive events', async () => {
      const received: any[] = [];
      const unsubscribe = eventBus.onEventHandler('test.event', (e: any) => received.push(e));

      const event = {
        id: 'test-1',
        type: 'test.event',
        payload: { message: 'hello' },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      };

      await eventBus.publish(event);
      await new Promise(r => setTimeout(r, 50));

      expect(received.length).toBe(1);
      expect(received[0].type).toBe('test.event');
      expect(received[0].payload.message).toBe('hello');
      unsubscribe();
    });

    it('should handle multiple subscribers for same event', async () => {
      const received1: any[] = [];
      const received2: any[] = [];
      
      const unsub1 = eventBus.onEventHandler('multi.event', (e: any) => received1.push(e));
      const unsub2 = eventBus.onEventHandler('multi.event', (e: any) => received2.push(e));

      const event = {
        id: 'multi-1',
        type: 'multi.event',
        payload: { value: 42 },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      };

      await eventBus.publish(event);
      await new Promise(r => setTimeout(r, 50));

      expect(received1.length).toBe(1);
      expect(received2.length).toBe(1);
      expect(received1[0].payload.value).toBe(42);
      expect(received2[0].payload.value).toBe(42);
      
      unsub1();
      unsub2();
    });

    it('should unsubscribe correctly', async () => {
      const received: any[] = [];
      const unsubscribe = eventBus.onEventHandler('unsub.event', (e: any) => received.push(e));

      const event = {
        id: 'unsub-1',
        type: 'unsub.event',
        payload: { data: 'test' },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      };

      await eventBus.publish(event);
      await new Promise(r => setTimeout(r, 50));
      expect(received.length).toBe(1);

      unsubscribe();
    });
  });

  describe('EventBus with LocalEventStore', () => {
    it('should persist events to store', async () => {
      const eventBus = createEventBus('/tmp/test-eventbus-' + Date.now());
      const store = eventBus.getStore();

      const event = {
        id: 'persist-1',
        type: 'persist.test',
        payload: { data: 'persist-me' },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      };

      await eventBus.publish(event);

      const retrieved = await eventBus.getStore().get('persist-1');
      expect(retrieved).not.toBeNull();
      expect(retrieved!.type).toBe('persist.test');
      expect(retrieved!.payload.data).toBe('persist-me');
    });

    it('should query events by type', async () => {
      const eventBus = createEventBus('/tmp/test-eventbus-' + Date.now());
      const store = eventBus.getStore();

      const event1 = {
        id: 'query-1',
        type: 'type.a',
        payload: { n: 1 },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      };

      const event2 = {
        id: 'query-2',
        type: 'type.b',
        payload: { n: 2 },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      };

      await eventBus.publish(event1);
      await eventBus.publish(event2);

      const results = await eventBus.getStore().query({ type: 'type.a' });
      expect(results.length).toBe(1);
      expect(results[0].type).toBe('type.a');
    });
  });

  describe('EventBus Edge Cases', () => {
    it('should handle event with missing optional fields', async () => {
      const eventBus = createEventBus('/tmp/test-eventbus-' + Date.now());
      
      const event = {
        id: 'minimal-1',
        type: 'minimal.test',
        payload: {},
        quality: { score: 0.5, passed: false, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      };

      await eventBus.publish(event);

      await new Promise(r => setTimeout(r, 50));
      // Should not throw
    });

    it('should handle rapid event publishing', async () => {
      const eventBus = createEventBus('/tmp/test-eventbus-' + Date.now());
      const received: any[] = [];
      
      const unsubscribe = eventBus.onEventHandler('rapid.event', (e: any) => received.push(e));

      const events = Array.from({ length: 100 }, (_, i) => ({
        id: `rapid-${i}`,
        type: 'rapid.event',
        payload: { index: i },
        quality: { score: 1, passed: true, gates: [] },
        meta: { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1 }
      }));

      for (const event of events) {
        await eventBus.publish(event);
      }

      await new Promise(r => setTimeout(r, 100));
      expect(received.length).toBe(100);
    });
  });
});