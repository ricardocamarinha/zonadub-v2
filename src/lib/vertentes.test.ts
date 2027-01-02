import { describe, expect, it } from 'vitest';
import { VERTENTES, asVertente } from './vertentes';

describe('vertentes', () => {
  it('tem as vertentes pedidas', () => {
    expect(VERTENTES).toContain('Steppa');
    expect(VERTENTES).toContain('Dancehall');
    expect(VERTENTES).toContain('Reggaeton');
    expect(VERTENTES).toHaveLength(12);
  });
  it('aceita só vertente da lista', () => {
    expect(asVertente('Roots')).toBe('Roots');
    expect(asVertente('Forró')).toBeUndefined();
    expect(asVertente(null)).toBeUndefined();
    expect(asVertente(undefined)).toBeUndefined();
  });
});
