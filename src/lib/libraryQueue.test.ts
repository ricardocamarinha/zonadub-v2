import { describe, expect, it } from 'vitest';
import { pickNextIndex } from './libraryQueue';

const base = { length: 4, index: 1, shuffle: false, repeat: 'off' as const, played: new Set([1]) };

describe('pickNextIndex (fila do player da Biblioteca)', () => {
  it('avança em ordem e para no fim sem repetir', () => {
    expect(pickNextIndex({ ...base, manual: false })).toBe(2);
    expect(pickNextIndex({ ...base, index: 3, manual: false })).toBeNull();
  });

  it('repetir fila volta para a primeira ao acabar', () => {
    expect(pickNextIndex({ ...base, index: 3, repeat: 'all', manual: false })).toBe(0);
  });

  it('próxima manual na última volta para a primeira', () => {
    expect(pickNextIndex({ ...base, index: 3, manual: true })).toBe(0);
  });

  it('aleatório não repete tune já tocada até esgotar a fila', () => {
    const played = new Set([0, 1, 3]);
    expect(
      pickNextIndex({ ...base, shuffle: true, manual: false, played, random: () => 0 }),
    ).toBe(2);
    expect(
      pickNextIndex({
        ...base,
        shuffle: true,
        manual: false,
        played: new Set([0, 1, 2, 3]),
        random: () => 0,
      }),
    ).toBeNull();
  });

  it('aleatório com repetir fila continua depois de esgotar', () => {
    const next = pickNextIndex({
      ...base,
      shuffle: true,
      repeat: 'all',
      manual: false,
      played: new Set([0, 1, 2, 3]),
      random: () => 0,
    });
    expect(next).not.toBeNull();
    expect(next).not.toBe(1);
  });

  it('fila vazia ou sem atual não avança', () => {
    expect(pickNextIndex({ ...base, length: 0, manual: true })).toBeNull();
    expect(pickNextIndex({ ...base, index: -1, manual: true })).toBeNull();
  });
});
