import type { ChatMessage, Conversation } from '../types';

/**
 * Conversas sempre da atividade mais recente para a mais antiga.
 * A cópia evita alterar a ordem do estado ao renderizar as listas.
 */
export function sortConversationsByLastActivity(conversations: Conversation[]): Conversation[] {
  // Fixadas primeiro; dentro de cada grupo, última atividade manda.
  return [...conversations].sort(
    (a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.updatedAt - a.updatedAt,
  );
}

/** "Digitando" vale por poucos segundos depois do último sinal. */
export const TYPING_FRESH_MS = 6000;
export function isTypingFresh(typingAtMs: number | undefined, now = Date.now()): boolean {
  return typingAtMs !== undefined && now - typingAtMs < TYPING_FRESH_MS;
}

/**
 * Acrescenta uma mensagem enviada ou recebida e sobe a conversa para o topo,
 * atualizando prévia/horário pela última mensagem.
 */
export function appendMessageToConversation(
  conversations: Conversation[],
  conversationId: string,
  message: ChatMessage,
  activityAt = Date.now(),
  unreadDelta = 0,
): Conversation[] {
  const target = conversations.find((conversation) => conversation.id === conversationId);
  if (!target) return conversations;

  const updated: Conversation = {
    ...target,
    unread: Math.max(0, target.unread + unreadDelta),
    updatedAt: activityAt,
    updatedLabel: 'agora',
    messages: [...target.messages, message],
  };

  return [updated, ...conversations.filter((conversation) => conversation.id !== conversationId)];
}

/** Envia para uma pessoa, criando a conversa no topo se ela ainda não existir. */
export function appendMessageToPerson(
  conversations: Conversation[],
  otherUid: string,
  message: ChatMessage,
  createConversationId: () => string,
  activityAt = Date.now(),
): Conversation[] {
  const existing = conversations.find((conversation) => conversation.otherUid === otherUid);
  if (existing) {
    return appendMessageToConversation(conversations, existing.id, message, activityAt);
  }

  return [
    {
      id: createConversationId(),
      otherUid,
      unread: 0,
      updatedAt: activityAt,
      updatedLabel: 'agora',
      messages: [message],
    },
    ...sortConversationsByLastActivity(conversations),
  ];
}

/**
 * Snapshot do backend não apaga mensagem otimista ainda não confirmada:
 * mensagem local minha que o servidor ainda não devolveu continua na tela
 * (entrega percebida imediata) e some da lista local quando o snapshot
 * traz a cópia do servidor com o mesmo conteúdo recente.
 */
export function mergeBackendConversations(
  local: Conversation[],
  backend: Conversation[],
  meUid: string | null,
): Conversation[] {
  if (!meUid || local.length === 0) return backend;
  return backend.map((conv) => {
    const localConv = local.find((c) => c.id === conv.id);
    if (!localConv) return conv;
    const backendIds = new Set(conv.messages.map((m) => m.id));
    const pending = localConv.messages.filter((m) => {
      if (m.senderUid !== meUid || backendIds.has(m.id)) return false;
      // Servidor já devolveu a mesma mensagem (id próprio dele): não duplica.
      const confirmed = conv.messages.some(
        (b) =>
          b.senderUid === meUid &&
          b.text === m.text &&
          b.postId === m.postId &&
          Math.abs((b.createdMs ?? 0) - (m.createdMs ?? 0)) < 120_000,
      );
      return !confirmed;
    });
    if (pending.length === 0) return conv;
    return {
      ...conv,
      messages: [...conv.messages, ...pending],
      updatedAt: Math.max(conv.updatedAt, localConv.updatedAt),
    };
  });
}
