import { describe, expect, it } from 'vitest';
import { conversationIdFor, sanitize, timeLabelFromMillis } from './backend';

describe('sanitize', () => {
  it('remove undefined recursivamente (Firestore rejeita undefined)', () => {
    expect(
      sanitize({ a: 1, b: undefined, c: { d: undefined, e: 'x' }, f: [{ g: undefined, h: 2 }] }),
    ).toEqual({ a: 1, c: { e: 'x' }, f: [{ h: 2 }] });
  });
});

describe('sanitize sentinelas', () => {
  it('preserva objetos não-planos (serverTimestamp/increment) e Date', () => {
    class Sentinel { _methodName = 'serverTimestamp'; }
    const sentinel = new Sentinel();
    const date = new Date(0);
    const out = sanitize({ createdAt: sentinel, when: date, list: [sentinel] });
    expect(out.createdAt).toBe(sentinel);
    expect(out.when).toBe(date);
    expect(out.list[0]).toBe(sentinel);
  });
});

describe('conversationIdFor', () => {
  it('é determinístico independente da ordem', () => {
    expect(conversationIdFor('b', 'a')).toBe(conversationIdFor('a', 'b'));
  });
});

describe('timeLabelFromMillis', () => {
  it('rotula tempos relativos', () => {
    const now = Date.now();
    expect(timeLabelFromMillis(now)).toBe('agora');
    expect(timeLabelFromMillis(now - 5 * 60000)).toBe('há 5 min');
    expect(timeLabelFromMillis(now - 3 * 3600000)).toBe('há 3h');
    expect(timeLabelFromMillis(undefined)).toBe('agora');
  });
});
