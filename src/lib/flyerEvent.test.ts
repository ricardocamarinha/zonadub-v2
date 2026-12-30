import { describe, expect, it } from 'vitest';
import type { Flyer } from '../types';
import {
  eventDateLabel,
  eventTimeLabel,
  eventWindow,
  hasTemporaryPin,
  isTemporaryPinActive,
  isTemporaryPinExpired,
} from './flyerEvent';

const tempFlyer: Flyer = {
  id: 'f-temp',
  title: 'Dub na Roosevelt',
  dateLabel: 'Sábado',
  timeLabel: '22h–04h',
  venueName: 'Praça Roosevelt',
  neighborhood: 'Consolação',
  zone: 'Centro',
  address: 'Praça Roosevelt, s/n — Consolação, São Paulo - SP',
  lat: -23.5453,
  lng: -46.6477,
  startsAt: '2027-01-02T22:00:00',
  endsAt: '2027-01-03T04:00:00',
  price: { kind: 'free-all-night' },
  hue: 8,
};

describe('flyerEvent', () => {
  it('horário final menor que o inicial vira madrugada do dia seguinte', () => {
    const window = eventWindow('2027-01-02', '22:00', '04:00');
    expect(window).not.toBeNull();
    expect(window!.startsAt.getDate()).toBe(2);
    expect(window!.endsAt.getDate()).toBe(3);
    expect(window!.endsAt.getHours()).toBe(4);
    expect(eventTimeLabel(window!)).toBe('22h–4h');
  });

  it('horário final no mesmo dia fica no mesmo dia', () => {
    const window = eventWindow('2027-01-02', '15:00', '21:30');
    expect(window!.endsAt.getDate()).toBe(2);
    expect(eventTimeLabel(window!)).toBe('15h–21h30');
    expect(eventDateLabel(window!.startsAt)).toMatch(/• 02\/01$/);
  });

  it('pin temporário fica ativo até o horário final e expira depois', () => {
    expect(hasTemporaryPin(tempFlyer)).toBe(true);
    expect(isTemporaryPinActive(tempFlyer, new Date('2027-01-02T21:00:00'))).toBe(true);
    expect(isTemporaryPinActive(tempFlyer, new Date('2027-01-03T03:59:00'))).toBe(true);
    expect(isTemporaryPinActive(tempFlyer, new Date('2027-01-03T04:00:00'))).toBe(false);
    expect(isTemporaryPinExpired(tempFlyer, new Date('2027-01-03T05:00:00'))).toBe(true);
  });

  it('flyer de local cadastrado não tem pin temporário', () => {
    const fixed: Flyer = { ...tempFlyer, venueId: 'praca-forro' };
    expect(hasTemporaryPin(fixed)).toBe(false);
    expect(isTemporaryPinExpired(fixed, new Date('2027-01-04T00:00:00'))).toBe(false);
  });
});
