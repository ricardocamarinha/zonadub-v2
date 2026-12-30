import type { MixerPart, Tab } from '../types';

export const LAST_TAB_KEY = 'zonadub:last-tab';
export const LAST_MIXER_PART_KEY = 'zonadub:last-mixer-part';

const TABS: readonly Tab[] = ['home', 'map', 'coletivos', 'mixer', 'profile'];
const MIXER_PARTS: readonly MixerPart[] = ['deck', 'sirenes', 'biblioteca'];

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function parseStoredTab(value: string | null | undefined): Tab {
  return TABS.includes(value as Tab) ? (value as Tab) : 'home';
}

export function parseStoredMixerPart(value: string | null | undefined): MixerPart {
  return MIXER_PARTS.includes(value as MixerPart) ? (value as MixerPart) : 'deck';
}

/**
 * Restaura só a aba principal e a parte do Mixer. Telas internas
 * (chat, coletivo aberto, folhas) sempre começam fechadas.
 */
export function loadLastNavigation(storage: StorageReader | null = defaultStorage()): {
  tab: Tab;
  mixerPart: MixerPart;
} {
  try {
    return {
      tab: parseStoredTab(storage?.getItem(LAST_TAB_KEY)),
      mixerPart: parseStoredMixerPart(storage?.getItem(LAST_MIXER_PART_KEY)),
    };
  } catch {
    return { tab: 'home', mixerPart: 'deck' };
  }
}

export function saveLastTab(tab: Tab, storage: StorageWriter | null = defaultStorage()): void {
  try {
    storage?.setItem(LAST_TAB_KEY, tab);
  } catch {
    // Sem localStorage, a navegação continua valendo só na sessão.
  }
}

export function saveLastMixerPart(
  part: MixerPart,
  storage: StorageWriter | null = defaultStorage(),
): void {
  try {
    storage?.setItem(LAST_MIXER_PART_KEY, part);
  } catch {
    // Sem localStorage, a navegação continua valendo só na sessão.
  }
}
