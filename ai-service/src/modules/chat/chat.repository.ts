import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';

export interface NewChatMessage {
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  scope?: string;
  status?: 'ok' | 'partial';
  provider?: string;
  steps?: number;
  promptTokens?: number;
  completionTokens?: number;
  toolTrace?: Prisma.InputJsonValue;
  /** Permite ordenar a pergunta antes da resposta mesmo gravadas em sequencia. */
  createdAt?: Date;
}

const MAX_LISTED_MESSAGES = 200;
const MAX_LISTED_CONVERSATIONS = 50;

/** Persistencia das conversas. Toda leitura e escrita e escopada pelo `userId` do JWT. */
export class ChatRepository {
  createConversation(userId: string, title: string | null) {
    return prisma.chatConversation.create({ data: { userId, title }, select: { id: true } });
  }

  findConversation(userId: string, id: string) {
    return prisma.chatConversation.findFirst({ where: { id, userId }, select: { id: true } });
  }

  listConversations(userId: string) {
    return prisma.chatConversation.findMany({
      where: { userId },
      orderBy: { lastMessageAt: 'desc' },
      take: MAX_LISTED_CONVERSATIONS,
      select: { id: true, title: true, createdAt: true, lastMessageAt: true },
    });
  }

  /** As `MAX_LISTED_MESSAGES` mais recentes da conversa, em ordem cronologica (a resposta nova nunca fica de fora). */
  async listMessages(userId: string, conversationId: string) {
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId, userId },
      orderBy: { createdAt: 'desc' },
      take: MAX_LISTED_MESSAGES,
      select: { id: true, role: true, content: true, scope: true, status: true, createdAt: true },
    });

    return rows.reverse();
  }

  /** As ultimas `take` mensagens validas da conversa, em ordem cronologica. */
  async recentMessages(userId: string, conversationId: string, take: number) {
    if (take <= 0) return [];

    const rows = await prisma.chatMessage.findMany({
      where: { conversationId, userId, status: 'ok' },
      orderBy: { createdAt: 'desc' },
      take,
      select: { role: true, content: true },
    });

    return rows.reverse();
  }

  addMessage(message: NewChatMessage) {
    return prisma.chatMessage.create({
      data: message,
      select: { id: true, content: true, createdAt: true },
    });
  }

  touchConversation(conversationId: string) {
    return prisma.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
  }

  async deleteConversation(userId: string, id: string): Promise<number> {
    const { count } = await prisma.chatConversation.deleteMany({ where: { id, userId } });
    return count;
  }

  async deleteAll(userId: string): Promise<number> {
    const { count } = await prisma.chatConversation.deleteMany({ where: { userId } });
    return count;
  }

  /** Retencao: apaga as conversas sem mensagem nova desde `cutoff` (as mensagens vao em cascata). */
  async deleteInactiveSince(cutoff: Date): Promise<number> {
    const { count } = await prisma.chatConversation.deleteMany({ where: { lastMessageAt: { lt: cutoff } } });
    return count;
  }
}

export const chatRepository = new ChatRepository();
