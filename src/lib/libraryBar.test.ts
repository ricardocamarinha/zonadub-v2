import { describe, expect, it } from 'vitest';
import { shouldShowLibraryPlayerBar } from './libraryBar';

describe('shouldShowLibraryPlayerBar', () => {
  it('esconde a barrinha em Mixer > Biblioteca', () => {
    expect(
      shouldShowLibraryPlayerBar({
        hasCurrent: true,
        tab: 'mixer',
        mixerPart: 'biblioteca',
        profileUid: null,
      }),
    ).toBe(false);
  });

  it('mostra nas outras abas e nas outras partes do Mixer', () => {
    for (const tab of ['home', 'map', 'coletivos', 'profile']) {
      expect(
        shouldShowLibraryPlayerBar({
          hasCurrent: true,
          tab,
          mixerPart: 'biblioteca',
          profileUid: null,
        }),
      ).toBe(true);
    }
    for (const mixerPart of ['deck', 'sirenes']) {
      expect(
        shouldShowLibraryPlayerBar({
          hasCurrent: true,
          tab: 'mixer',
          mixerPart,
          profileUid: null,
        }),
      ).toBe(true);
    }
  });

  it('mostra quando um perfil está aberto por cima da Biblioteca', () => {
    expect(
      shouldShowLibraryPlayerBar({
        hasCurrent: true,
        tab: 'mixer',
        mixerPart: 'biblioteca',
        profileUid: 'marina',
      }),
    ).toBe(true);
  });

  it('não mostra sem música ativa', () => {
    expect(
      shouldShowLibraryPlayerBar({
        hasCurrent: false,
        tab: 'home',
        mixerPart: 'deck',
        profileUid: null,
      }),
    ).toBe(false);
  });
});
