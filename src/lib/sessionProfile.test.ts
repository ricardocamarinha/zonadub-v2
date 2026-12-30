import { describe, expect, it } from 'vitest';
import { mergeBackendUsers } from './sessionProfile';
import type { UserProfile } from '../types';

const kadu = { uid: 'uid-kadu', name: 'Kadu', username: 'kadu' } as UserProfile;

describe('mergeBackendUsers', () => {
  it('mantém o perfil recém-criado se o snapshot ainda não o trouxe', () => {
    const merged = mergeBackendUsers({}, 'uid-kadu', kadu);
    expect(merged['uid-kadu']).toBe(kadu);
  });

  it('versão do servidor vence quando o doc já chegou', () => {
    const fromServer = { ...kadu, name: 'Kadu do servidor' };
    const merged = mergeBackendUsers({ 'uid-kadu': fromServer }, 'uid-kadu', kadu);
    expect(merged['uid-kadu']).toBe(fromServer);
  });

  it('sem login ou perfil de outro uid, não mexe nos usuários', () => {
    expect(mergeBackendUsers({}, null, kadu)).toEqual({});
    expect(mergeBackendUsers({}, 'outro-uid', kadu)).toEqual({});
    expect(mergeBackendUsers({}, 'uid-kadu', null)).toEqual({});
  });
});
