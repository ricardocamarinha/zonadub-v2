interface LibraryPlayerBarVisibility {
  hasCurrent: boolean;
  tab: string;
  mixerPart: string;
  profileUid: string | null;
}

/**
 * A barrinha só acompanha a música fora da Biblioteca: dentro de
 * Mixer > Biblioteca o player completo já está na tela. Se um perfil
 * estiver aberto por cima do Mixer, ela volta a aparecer.
 */
export function shouldShowLibraryPlayerBar({
  hasCurrent,
  tab,
  mixerPart,
  profileUid,
}: LibraryPlayerBarVisibility): boolean {
  if (!hasCurrent) return false;
  return !(tab === 'mixer' && mixerPart === 'biblioteca' && !profileUid);
}
