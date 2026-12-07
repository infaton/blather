import { describe, it, expect } from 'vitest';
import { blatherTools } from '../src/tools/blather-tools';

describe('BLATHER Tools', () => {
  describe('calculateWsjf', () => {
    it('should calculate WSJF correctly', async () => {
      const tool = blatherTools.calculateWsjf;
      const result = await tool.execute({
        userBusinessValue: 8,
        timeCriticality: 7,
        riskReduction: 6,
        jobSize: 3,
      });
      
      expect(result.wsjf).toBe(7);
      expect(result.costOfDelay).toBe(21);
      expect(result.jobSize).toBe(3);
    });

    it('should handle minimum values', async () => {
      const tool = blatherTools.calculateWsjf;
      const result = await tool.execute({
        userBusinessValue: 1,
        timeCriticality: 1,
        riskReduction: 1,
        jobSize: 10,
      });
      
      expect(result.costOfDelay).toBe(3);
      expect(result.wsjf).toBe(0.3);
    });

    it('should handle maximum values', async () => {
      const tool = blatherTools.calculateWsjf;
      const result = await tool.execute({
        userBusinessValue: 10,
        timeCriticality: 10,
        riskReduction: 10,
        jobSize: 1,
      });
      
      expect(result.costOfDelay).toBe(30);
      expect(result.wsjf).toBe(30);
    });
  });

  describe('createSha256', () => {
    it('should create SHA256 hash', async () => {
      const tool = blatherTools.createSha256;
      const result = await tool.execute({ content: 'test content' });
      
      expect(result.sha256).toBeDefined();
      expect(result.sha256.length).toBe(64);
    });

    it('should produce consistent hashes', async () => {
      const tool = blatherTools.createSha256;
      const result1 = await tool.execute({ content: 'same content' });
      const result2 = await tool.execute({ content: 'same content' });
      
      expect(result1.sha256).toBe(result2.sha256);
    });
  });

  describe('validateWorkQueue', () => {
    it('should validate correct queue structure', async () => {
      const tool = blatherTools.validateWorkQueue;
      const queue = {
        project: 'test',
        state: 'active',
        rows: [
          { id: 1, name: 'Task 1', status: 'В плане', wsjf: 10 },
          { id: 2, name: 'Task 2', status: 'Готово', wsjf: 5 },
        ],
      };
      
      const result = await tool.execute({ queue });
      
      expect(result.valid).toBe(true);
      expect(result.missing).toHaveLength(0);
    });

    it('should reject queue missing required fields', async () => {
      const tool = blatherTools.validateWorkQueue;
      const queue = { project: 'test' };
      
      const result = await tool.execute({ queue });
      
      expect(result.valid).toBe(false);
      expect(result.missing.length).toBeGreaterThan(0);
    });
  });
});