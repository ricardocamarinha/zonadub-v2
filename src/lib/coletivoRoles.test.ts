import { describe, expect, it } from 'vitest';
import type { Coletivo } from '../types';
import {
  canExpelMember,
  canModerateColetivo,
  canSeeColetivoContent,
  coletivoRoleLabel,
} from './coletivoRoles';

const base: Coletivo = {
  id: 'c1',
  name: 'Dub ZL',
  description: '',
  hue: 120,
  ownerUid: 'dono',
  memberUids: ['dono', 'adm', 'adm2', 'membro'],
  adminUids: ['adm', 'adm2'],
  customRoles: { membro: 'Selector', adm: 'Fundador' },
  onlineUids: [],
  joinedByMe: false,
};

describe('coletivoRoles', () => {
  it('dono e admin moderam; membro comum não', () => {
    expect(canModerateColetivo(base, 'dono')).toBe(true);
    expect(canModerateColetivo(base, 'adm')).toBe(true);
    expect(canModerateColetivo(base, 'membro')).toBe(false);
    expect(canModerateColetivo(base, null)).toBe(false);
  });

  it('expulsar: dono qualquer um; admin só membro comum; ninguém expulsa o dono', () => {
    expect(canExpelMember(base, 'dono', 'adm')).toBe(true);
    expect(canExpelMember(base, 'adm', 'membro')).toBe(true);
    expect(canExpelMember(base, 'adm', 'adm2')).toBe(false);
    expect(canExpelMember(base, 'adm', 'dono')).toBe(false);
    expect(canExpelMember(base, 'membro', 'adm')).toBe(false);
    expect(canExpelMember(base, 'dono', 'dono')).toBe(false);
  });

  it('rótulo de cargo', () => {
    expect(coletivoRoleLabel(base, 'dono')).toBe('criador');
    expect(coletivoRoleLabel(base, 'adm')).toBe('administrador • Fundador');
    expect(coletivoRoleLabel(base, 'adm2')).toBe('administrador');
    expect(coletivoRoleLabel(base, 'membro')).toBe('Selector');
    // Membro comum sem cargo personalizado aparece como "membro";
    // quem não é do coletivo não tem função.
    expect(coletivoRoleLabel({ ...base, customRoles: {} }, 'membro')).toBe('membro');
    expect(coletivoRoleLabel(base, 'fora')).toBeNull();
  });

  it('privado esconde conteúdo de não-membro', () => {
    const priv = { ...base, isPrivate: true };
    expect(canSeeColetivoContent(priv, 'membro')).toBe(true);
    expect(canSeeColetivoContent(priv, 'fora')).toBe(false);
    expect(canSeeColetivoContent(base, 'fora')).toBe(true);
  });
});
