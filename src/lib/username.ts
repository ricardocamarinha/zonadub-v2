import type { UserProfile } from '../types';

/** @ sempre gravado/consultado sem "@", sem espaços e em minúsculas. */
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export class UsernameTakenError extends Error {
  constructor() {
    super('Esse @ já está em uso. Escolhe outro.');
    this.name = 'UsernameTakenError';
  }
}

/**
 * Documento de perfil gravado no registro, já dentro do que as
 * firestore.rules aceitam no create: uid próprio, credits/contadores
 * zerados e accountType válido. Campos undefined são removidos
 * (o Firestore rejeita undefined).
 */
export function buildProfileDoc(profile: UserProfile): Record<string, unknown> {
  const doc: Record<string, unknown> = {
    ...profile,
    username: normalizeUsername(profile.username),
    accountType: profile.accountType === 'commercial' ? 'commercial' : 'normal',
    followers: 0,
    following: 0,
    postsCount: 0,
    credits: 0,
  };
  return Object.fromEntries(Object.entries(doc).filter(([, v]) => v !== undefined));
}

/** Mensagem curta distinguindo @ em uso de permissão/conexão. */
export function registerErrorMessage(error: unknown): string {
  if (error instanceof UsernameTakenError) return error.message;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (code.includes('permission-denied')) {
    return 'O servidor recusou o cadastro (permissão). Avisa o ZonaDub.';
  }
  if (code.includes('unavailable') || code.includes('network')) {
    return 'Sem conexão com o servidor. Confira a internet e tenta de novo.';
  }
  if (code.includes('already-exists')) {
    return 'Esse @ já está em uso. Escolhe outro.';
  }
  return `Não deu para criar a conta${code ? ` (${code})` : ''}. Tenta de novo.`;
}
