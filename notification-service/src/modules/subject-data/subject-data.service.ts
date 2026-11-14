import { prisma } from '../../lib/prisma';

/**
 * Notificacoes enviadas a uma pessoa, para a portabilidade e a eliminacao da LGPD (art. 18, V e
 * VI). A tabela nao tem `userId`: a ligacao com a pessoa e o destinatario (e-mail ou telefone),
 * entao o auth-service informa os dois. O conteudo guarda o que foi enviado (ex.: valores de um
 * orcamento estourado), por isso entra na exportacao e sai na eliminacao.
 */
export class SubjectDataService {
  async export(recipients: string[]) {
    const notifications = await prisma.notification.findMany({
      where: { recipient: { in: recipients } },
      orderBy: { createdAt: 'asc' },
      include: { deliveryAttempts: true },
    });

    return { notifications };
  }

  /** Idempotente. As tentativas de entrega saem junto (onDelete: Cascade). */
  async purge(recipients: string[]): Promise<Record<string, number>> {
    const { count } = await prisma.notification.deleteMany({ where: { recipient: { in: recipients } } });

    return { notifications: count };
  }
}

export const subjectDataService = new SubjectDataService();
