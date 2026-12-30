import { describe, expect, it } from 'vitest';
import { flyerPriceLabel, formatCount, formatTime, normalizeSearch } from './format';
import type { Flyer } from '../types';

const base: Flyer = {
  id: 'f1',
  title: 'Baile',
  dateLabel: 'Sáb',
  timeLabel: '22h',
  venueId: 'v1',
  venueName: 'Point',
  neighborhood: 'Centro',
  zone: 'Centro',
  price: { kind: 'free-until', until: '00h', afterPrice: 5 },
  hue: 120,
};

describe('format', () => {
  it('formata contadores e tempo', () => {
    expect(formatCount(950)).toBe('950');
    expect(formatCount(1500)).toBe('1,5 mil');
    expect(formatTime(65)).toBe('1:05');
  });

  it('descreve o 0800 até horário com preço depois', () => {
    expect(flyerPriceLabel(base)).toBe('0800 até 00h • depois R$ 5');
  });

  it('busca ignora acento e caixa', () => {
    expect(normalizeSearch('  Praça do Forró ')).toBe('praca do forro');
  });
});
