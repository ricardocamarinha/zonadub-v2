import type { Coletivo } from '../types';

/** Papéis dentro de um coletivo: dono > administrador > membro (cargo livre é só nome). */
export function isColetivoOwner(c: Coletivo, uid?: string | null): boolean {
  return Boolean(uid && c.ownerUid === uid);
}

export function isColetivoAdmin(c: Coletivo, uid?: string | null): boolean {
  return Boolean(uid && (c.adminUids ?? []).includes(uid));
}

export function isColetivoMember(c: Coletivo, uid?: string | null): boolean {
  return Boolean(uid && c.memberUids.includes(uid));
}

/** Dono e administradores aprovam solicitações e podem expulsar membros. */
export function canModerateColetivo(c: Coletivo, uid?: string | null): boolean {
  return isColetivoOwner(c, uid) || isColetivoAdmin(c, uid);
}

/**
 * Quem pode expulsar `targetUid`: dono expulsa qualquer membro (menos a si);
 * administrador expulsa membro comum (não o dono nem outro administrador).
 */
export function canExpelMember(c: Coletivo, actorUid: string | null, targetUid: string): boolean {
  if (!actorUid || actorUid === targetUid || targetUid === c.ownerUid) return false;
  if (!c.memberUids.includes(targetUid)) return false;
  if (isColetivoOwner(c, actorUid)) return true;
  return isColetivoAdmin(c, actorUid) && !isColetivoAdmin(c, targetUid);
}

/**
 * Função da pessoa no coletivo, mostrada abaixo do nome:
 * criador / administrador / cargo personalizado / membro.
 * Quem não é do coletivo não tem função (null).
 */
export function coletivoRoleLabel(c: Coletivo, uid: string): string | null {
  if (c.ownerUid === uid) return 'criador';
  if (!c.memberUids.includes(uid)) return null;
  const custom = c.customRoles?.[uid]?.trim();
  if (isColetivoAdmin(c, uid)) return custom ? `administrador • ${custom}` : 'administrador';
  return custom || 'membro';
}

/** Grupo privado: não-membro não vê posts/online/compositor. */
export function canSeeColetivoContent(c: Coletivo, uid?: string | null): boolean {
  return !c.isPrivate || isColetivoMember(c, uid);
}
