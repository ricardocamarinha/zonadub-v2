/** Trecho da música fixada no perfil: janela de até 30s estilo Instagram. */
export const PINNED_SEGMENT_SEC = 30;

/** Início válido do trecho: nunca negativo nem além do fim menos a janela. */
export function clampSegmentStart(startSec: number, durationSec: number): number {
  const maxStart = Math.max(0, durationSec - PINNED_SEGMENT_SEC);
  if (!Number.isFinite(startSec)) return 0;
  return Math.min(Math.max(0, startSec), maxStart);
}

/** Fim do trecho (música curta toca inteira). */
export function segmentEnd(startSec: number, durationSec: number): number {
  return Math.min(durationSec, startSec + PINNED_SEGMENT_SEC);
}

/** Posição está dentro do trecho escolhido (com folga de fim). */
export function inSegment(positionSec: number, startSec: number, durationSec: number): boolean {
  return positionSec >= startSec - 0.25 && positionSec < segmentEnd(startSec, durationSec);
}
