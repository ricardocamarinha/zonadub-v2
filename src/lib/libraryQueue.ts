export type RepeatMode = 'off' | 'all' | 'one';

interface PickNextArgs {
  length: number;
  index: number;
  shuffle: boolean;
  repeat: RepeatMode;
  /** true quando a pessoa apertou "próxima"; false quando a música acabou. */
  manual: boolean;
  /** Índices já tocados nesta fila (aleatório não repete até esgotar). */
  played: ReadonlySet<number>;
  random?: () => number;
}

/**
 * Qual é a próxima tune da fila do player da Biblioteca.
 * Retorna null quando a fila acabou sem repetir (player para na última).
 */
export function pickNextIndex({
  length,
  index,
  shuffle,
  repeat,
  manual,
  played,
  random = Math.random,
}: PickNextArgs): number | null {
  if (length === 0 || index < 0) return null;
  if (shuffle && length > 1) {
    const candidates = Array.from({ length }, (_, i) => i).filter(
      (i) => i !== index && (manual || !played.has(i)),
    );
    if (candidates.length) {
      return candidates[Math.floor(random() * candidates.length)];
    }
    if (repeat === 'all') {
      const rest = Array.from({ length }, (_, i) => i).filter((i) => i !== index);
      return rest[Math.floor(random() * rest.length)];
    }
    return null;
  }
  if (index + 1 < length) return index + 1;
  if (repeat === 'all' || manual) return 0;
  return null;
}
