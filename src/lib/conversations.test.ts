import { describe, expect, it } from 'vitest';
import type { Conversation } from '../types';
import {
  appendMessageToConversation,
  appendMessageToPerson,
  isTypingFresh,
  mergeBackendConversations,
  sortConversationsByLastActivity,
} from './conversations';

const conversations: Conversation[] = [
  {
    id: 'conv-recente',
    otherUid: 'marina',
    unread: 0,
    updatedAt: 300,
    updatedLabel: '16:20',
    messages: [{ id: 'm1', senderUid: 'marina', text: 'Oi', timeLabel: '16:20' }],
  },
  {
    id: 'conv-antiga',
    otherUid: 'bia',
    unread: 1,
    updatedAt: 100,
    updatedLabel: 'ontem',
    messages: [{ id: 'm2', senderUid: 'bia', text: 'Oi', timeLabel: 'ontem' }],
  },
];

describe('ordenação das conversas', () => {
  it('lista pela última atividade, da mais recente para a mais antiga', () => {
    expect(sortConversationsByLastActivity([...conversations].reverse()).map((c) => c.id)).toEqual([
      'conv-recente',
      'conv-antiga',
    ]);
  });

  it('mensagem enviada ou recebida sobe a conversa e atualiza o horário', () => {
    const next = appendMessageToConversation(
      conversations,
      'conv-antiga',
      { id: 'm3', senderUid: 'ricardo', text: 'Chego sábado', timeLabel: 'agora' },
      400,
    );

    expect(next.map((c) => c.id)).toEqual(['conv-antiga', 'conv-recente']);
    expect(next[0].updatedAt).toBe(400);
    expect(next[0].updatedLabel).toBe('agora');
    expect(next[0].messages[next[0].messages.length - 1]?.text).toBe('Chego sábado');
  });

  it('post, flyer ou playlist para pessoa existente também sobe a conversa', () => {
    const next = appendMessageToPerson(
      conversations,
      'bia',
      { id: 'm4', senderUid: 'ricardo', postId: 'post-1', timeLabel: 'agora' },
      () => 'conv-nova',
      500,
    );

    expect(next[0].id).toBe('conv-antiga');
    expect(next[0].messages[next[0].messages.length - 1]?.postId).toBe('post-1');
  });

  it('conversa nova nasce no topo', () => {
    const next = appendMessageToPerson(
      conversations,
      'luh',
      { id: 'm5', senderUid: 'ricardo', text: 'Salve!', timeLabel: 'agora' },
      () => 'conv-luh',
      600,
    );

    expect(next[0].id).toBe('conv-luh');
    expect(next[0].updatedLabel).toBe('agora');
  });
});

describe('merge otimista com snapshot do backend', () => {
  const local: Conversation[] = [
    {
      id: 'c1', otherUid: 'marina', unread: 0, updatedAt: 1000, updatedLabel: 'agora',
      messages: [{ id: 'local-1', senderUid: 'eu', text: 'oi', timeLabel: 'agora', createdMs: 1000 }],
    },
  ];
  it('mensagem otimista não some antes do servidor confirmar', () => {
    const backend: Conversation[] = [
      { id: 'c1', otherUid: 'marina', unread: 0, updatedAt: 900, updatedLabel: '10:00', messages: [] },
    ];
    const merged = mergeBackendConversations(local, backend, 'eu');
    expect(merged[0].messages.map((m) => m.id)).toEqual(['local-1']);
  });
  it('não duplica quando o servidor devolve a mesma mensagem', () => {
    const backend: Conversation[] = [
      {
        id: 'c1', otherUid: 'marina', unread: 0, updatedAt: 1100, updatedLabel: 'agora',
        messages: [{ id: 'srv-1', senderUid: 'eu', text: 'oi', timeLabel: 'agora', createdMs: 1050 }],
      },
    ];
    const merged = mergeBackendConversations(local, backend, 'eu');
    expect(merged[0].messages.map((m) => m.id)).toEqual(['srv-1']);
  });
});

describe('fixadas e digitando', () => {
  it('conversa fixada fica no topo mesmo com atividade mais antiga', () => {
    const pinned = conversations.map((c) =>
      c.id === 'conv-antiga' ? { ...c, pinned: true } : c,
    );
    expect(sortConversationsByLastActivity(pinned).map((c) => c.id)).toEqual([
      'conv-antiga',
      'conv-recente',
    ]);
  });

  it('sinal de digitando envelhece em poucos segundos', () => {
    expect(isTypingFresh(10_000, 12_000)).toBe(true);
    expect(isTypingFresh(10_000, 20_000)).toBe(false);
    expect(isTypingFresh(undefined, 20_000)).toBe(false);
  });
});
