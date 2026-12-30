import { describe, expect, it } from 'vitest';
import {
  LAST_MIXER_PART_KEY,
  LAST_TAB_KEY,
  loadLastNavigation,
  parseStoredMixerPart,
  parseStoredTab,
  saveLastMixerPart,
  saveLastTab,
} from './navigationState';

describe('última aba e parte do Mixer', () => {
  it('primeira visita cai na Home e no Deck', () => {
    expect(loadLastNavigation(null)).toEqual({ tab: 'home', mixerPart: 'deck' });
    expect(loadLastNavigation({ getItem: () => null })).toEqual({
      tab: 'home',
      mixerPart: 'deck',
    });
  });

  it('restaura aba e parte do Mixer salvas', () => {
    const values = new Map([
      [LAST_TAB_KEY, 'mixer'],
      [LAST_MIXER_PART_KEY, 'biblioteca'],
    ]);
    expect(loadLastNavigation({ getItem: (key) => values.get(key) ?? null })).toEqual({
      tab: 'mixer',
      mixerPart: 'biblioteca',
    });
  });

  it('valor inválido cai no padrão', () => {
    expect(parseStoredTab('chat-aberto')).toBe('home');
    expect(parseStoredTab('')).toBe('home');
    expect(parseStoredMixerPart('playlists')).toBe('deck');
    expect(
      loadLastNavigation({
        getItem: (key) => (key === LAST_TAB_KEY ? 'folha' : 'qualquer'),
      }),
    ).toEqual({ tab: 'home', mixerPart: 'deck' });
  });

  it('aceita todas as abas e partes válidas', () => {
    for (const tab of ['home', 'map', 'coletivos', 'mixer', 'profile'] as const) {
      expect(parseStoredTab(tab)).toBe(tab);
    }
    for (const part of ['deck', 'sirenes', 'biblioteca'] as const) {
      expect(parseStoredMixerPart(part)).toBe(part);
    }
  });

  it('salva aba e parte nas chaves certas', () => {
    const values = new Map<string, string>();
    const storage = { setItem: (key: string, value: string) => values.set(key, value) };
    saveLastTab('profile', storage);
    saveLastMixerPart('sirenes', storage);
    expect(values.get(LAST_TAB_KEY)).toBe('profile');
    expect(values.get(LAST_MIXER_PART_KEY)).toBe('sirenes');
  });

  it('localStorage indisponível não quebra a navegação', () => {
    const brokenReader = {
      getItem: () => {
        throw new Error('bloqueado');
      },
    };
    const brokenWriter = {
      setItem: () => {
        throw new Error('bloqueado');
      },
    };
    expect(loadLastNavigation(brokenReader)).toEqual({ tab: 'home', mixerPart: 'deck' });
    expect(() => saveLastTab('map', brokenWriter)).not.toThrow();
    expect(() => saveLastMixerPart('biblioteca', brokenWriter)).not.toThrow();
  });
});
