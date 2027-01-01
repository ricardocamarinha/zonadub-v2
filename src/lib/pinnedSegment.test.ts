import { describe, expect, it } from 'vitest';
import { clampSegmentStart, inSegment, segmentEnd } from './pinnedSegment';

describe('trecho da música fixada (30s)', () => {
  it('limita o início para a janela caber na música', () => {
    expect(clampSegmentStart(0, 200)).toBe(0);
    expect(clampSegmentStart(100, 200)).toBe(100);
    expect(clampSegmentStart(190, 200)).toBe(170);
    expect(clampSegmentStart(-5, 200)).toBe(0);
    expect(clampSegmentStart(50, 20)).toBe(0); // música menor que a janela
  });

  it('fim do trecho é início + 30s ou o fim da música', () => {
    expect(segmentEnd(40, 200)).toBe(70);
    expect(segmentEnd(0, 20)).toBe(20);
  });

  it('posição dentro/fora do trecho', () => {
    expect(inSegment(45, 40, 200)).toBe(true);
    expect(inSegment(70, 40, 200)).toBe(false);
    expect(inSegment(10, 40, 200)).toBe(false);
  });
});
