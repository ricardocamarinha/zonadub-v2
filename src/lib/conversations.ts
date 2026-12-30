import type { ChatMessage, Conversation } from '../types';

/**
 * Conversas sempre da atividade mais recente para a mais antiga.
 * A cópia evita alterar a ordem do estado ao renderizar as listas.
 */
export function sortConversationsByLastActivity(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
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
