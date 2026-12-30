import type { UserProfile } from '../types';

/**
 * Mescla os usuários vindos do Firestore com o perfil local recém-criado.
 *
 * Logo após o registro, outros listeners do backend podem emitir estado
 * antes de o snapshot de `users` incluir o novo perfil; sem esta mescla,
 * esse emit apaga o perfil otimista, `me` volta a null e a tela cai de
 * volta no "Continuar com Google" até atualizar a página. O perfil local
 * só é mantido enquanto o servidor ainda não o conhece — quando o doc
 * chega no snapshot, a versão do servidor vence.
 */
export function mergeBackendUsers(
  backendUsers: Record<string, UserProfile>,
  meUid: string | null,
  localProfile: UserProfile | null,
): Record<string, UserProfile> {
  if (!meUid || !localProfile || localProfile.uid !== meUid) return backendUsers;
  if (backendUsers[meUid]) return backendUsers;
  return { ...backendUsers, [meUid]: localProfile };
}
