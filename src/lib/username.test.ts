import { describe, expect, it } from 'vitest';
import {
  UsernameTakenError,
  buildProfileDoc,
  normalizeUsername,
  registerErrorMessage,
} from './username';
import type { UserProfile } from '../types';

const base: UserProfile = {
  uid: 'uid-ricardo',
  name: 'Ricardo Camarinha',
  username: 'Kadu',
  email: 'ricardo@example.com',
  photoUrl: undefined,
  bio: '',
  bannerHue: 140,
  accountType: 'normal',
  isPrivate: false,
  followers: 0,
  following: 0,
  postsCount: 0,
  credits: 0,
};

describe('normalizeUsername', () => {
  it('tira @, espaços e baixa a caixa', () => {
    expect(normalizeUsername('Kadu')).toBe('kadu');
    expect(normalizeUsername(' @Kadu ')).toBe('kadu');
    expect(normalizeUsername('@@Zona.Dub')).toBe('zona.dub');
  });
});

describe('buildProfileDoc', () => {
  it('monta o doc do primeiro usuário dentro das regras de create', () => {
    const doc = buildProfileDoc(base);
    expect(doc.username).toBe('kadu');
    expect(doc.uid).toBe('uid-ricardo');
    expect(doc.credits).toBe(0);
    expect(doc.followers).toBe(0);
    expect(doc.following).toBe(0);
    expect(doc.postsCount).toBe(0);
    expect(doc.accountType).toBe('normal');
    expect('photoUrl' in doc).toBe(false);
  });

  it('zera contadores/créditos mesmo se vierem preenchidos', () => {
    const doc = buildProfileDoc({ ...base, credits: 50, followers: 9 });
    expect(doc.credits).toBe(0);
    expect(doc.followers).toBe(0);
  });
});

describe('registerErrorMessage', () => {
  it('distingue @ em uso de permissão e de conexão', () => {
    expect(registerErrorMessage(new UsernameTakenError())).toContain('já está em uso');
    expect(registerErrorMessage({ code: 'permission-denied' })).toContain('permissão');
    expect(registerErrorMessage({ code: 'unavailable' })).toContain('Sem conexão');
    expect(registerErrorMessage(new Error('x'))).toContain('Não deu para criar a conta');
  });
});
