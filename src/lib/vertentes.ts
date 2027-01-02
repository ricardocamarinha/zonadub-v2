/** Vertentes do reggae que uma tune pode ter (uma por tune, opcional). */
export const VERTENTES = [
  'Roots',
  'Dub',
  'Steppa',
  'Dancehall',
  'Reggaeton',
  'Ragga',
  'Digital',
  'Rub-a-Dub',
  'Rocksteady',
  'Ska',
  'Lovers Rock',
  'UK Dub',
] as const;

export type Vertente = (typeof VERTENTES)[number];

/** Só aceita vertente da lista (dado antigo/externo fora dela vira nada). */
export function asVertente(value: unknown): Vertente | undefined {
  return VERTENTES.includes(value as Vertente) ? (value as Vertente) : undefined;
}
