import { describe, expect, it } from 'vitest';
import { BOOT_MIN_MS, bootFinished, bootProgress } from './bootGate';

describe('bootProgress', () => {
  it('sem dados prontos segura perto do fim e nunca chega a 100', () => {
    expect(bootProgress(0, null)).toBe(0);
    expect(bootProgress(700, null)).toBeCloseTo(45);
    expect(bootProgress(1400, null)).toBeCloseTo(90);
    expect(bootProgress(30000, null)).toBeLessThan(100);
    expect(bootFinished(30000, null)).toBe(false);
  });

  it('dados rápidos: completa em 100 só no tempo mínimo de leitura', () => {
    expect(bootProgress(200, 200)).toBeLessThan(20);
    expect(bootProgress(BOOT_MIN_MS - 1, 200)).toBeLessThan(100);
    expect(bootProgress(BOOT_MIN_MS, 200)).toBe(100);
    expect(bootFinished(BOOT_MIN_MS, 200)).toBe(true);
  });

  it('dados demorados: segura e completa logo depois de ficar pronto', () => {
    expect(bootProgress(5000, null)).toBeGreaterThan(90);
    expect(bootProgress(5000, null)).toBeLessThan(95);
    expect(bootProgress(5299, 5000)).toBeLessThan(100);
    expect(bootProgress(5300, 5000)).toBe(100);
  });

  it('progresso nunca volta para trás', () => {
    let prev = 0;
    for (let t = 0; t <= 6000; t += 100) {
      const p = bootProgress(t, 2600);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
    expect(prev).toBe(100);
  });
});
