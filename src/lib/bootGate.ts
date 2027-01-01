/**
 * Progresso da tela de carregamento: a barrinha preenche UMA vez, sem
 * voltar/loop. Enquanto os dados iniciais não estão prontos ela avança
 * até ~90% e segura (creep lento até 94%); quando fica pronto, completa
 * até 100% respeitando o tempo mínimo de leitura da curiosidade.
 */
export const BOOT_MIN_MS = 1000;
export const BOOT_HOLD_PERCENT = 90;
export const BOOT_FINISH_MIN_MS = 180;
/** Segurança: dados nunca prendem a pessoa na tela de carregamento. */
export const BOOT_DATA_TIMEOUT_MS = 8000;

function progressBeforeReady(elapsedMs: number): number {
  const rampMs = BOOT_MIN_MS - 100;
  if (elapsedMs <= rampMs) return Math.max(0, (elapsedMs / rampMs) * BOOT_HOLD_PERCENT);
  // Segura perto do fim, andando bem devagar, sem nunca chegar a 100%.
  return BOOT_HOLD_PERCENT + Math.min(4, ((elapsedMs - rampMs) / 6000) * 4);
}

/**
 * @param elapsedMs tempo desde que a tela de carregamento abriu
 * @param readyAtMs instante (no mesmo relógio) em que auth + dados ficaram
 *   prontos, ou null se ainda não ficaram
 */
export function bootProgress(elapsedMs: number, readyAtMs: number | null): number {
  if (readyAtMs === null || elapsedMs < readyAtMs) return progressBeforeReady(elapsedMs);
  const startPercent = progressBeforeReady(readyAtMs);
  const finishAtMs = Math.max(BOOT_MIN_MS, readyAtMs + BOOT_FINISH_MIN_MS);
  if (elapsedMs >= finishAtMs) return 100;
  const ratio = (elapsedMs - readyAtMs) / (finishAtMs - readyAtMs);
  return startPercent + (100 - startPercent) * ratio;
}

export function bootFinished(elapsedMs: number, readyAtMs: number | null): boolean {
  return readyAtMs !== null && bootProgress(elapsedMs, readyAtMs) >= 100;
}
