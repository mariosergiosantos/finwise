import fs from 'fs';
import { createServiceLogger } from '../../lib/logger-instance';
import { prisma } from '../../lib/prisma';
import { defaultUserDataDomains, purgeDomain, type UserDataDomain } from '../../lib/user-data-domains';

const logger = createServiceLogger('PurgeService');

/** Quantas contas por rodada: o job roda de hora em hora, entao o resto fica para a proxima. */
const BATCH_SIZE = 50;

export type PurgeRunResult = { due: number; purged: number; failed: number };

/**
 * Apagamento definitivo das contas excluidas, 30 dias depois do pedido (LGPD, art. 18, VI). Ate
 * hoje a exclusao so marcava `deletedAt` e agendava `purgeScheduledAt`: nenhum job apagava nada.
 *
 * Ordem: primeiro todos os servicos apagam o que tem da pessoa; so quando TODOS confirmam o
 * auth-service apaga o usuario (e, em cascata, perfil, tokens, consentimentos e pedidos de
 * exportacao). Qualquer falha deixa o usuario como esta e a rodada seguinte tenta de novo: como
 * a eliminacao de cada servico e idempotente, repetir e seguro. O contrario (apagar o usuario
 * primeiro) deixaria dado pessoal orfao, sem como saber de quem e.
 */
export class PurgeService {
  constructor(private readonly domains: UserDataDomain[] = defaultUserDataDomains()) {}

  async runDue(now: Date = new Date()): Promise<PurgeRunResult> {
    const due = await prisma.user.findMany({
      where: { deletedAt: { not: null }, purgeScheduledAt: { lte: now } },
      orderBy: { purgeScheduledAt: 'asc' },
      take: BATCH_SIZE,
      select: {
        id: true,
        email: true,
        notificationPreference: { select: { phoneNumber: true } },
        exportRequests: { select: { filePath: true } },
      },
    });

    let purged = 0;
    for (const user of due) {
      if (await this.purgeUser(user)) purged += 1;
    }

    return { due: due.length, purged, failed: due.length - purged };
  }

  private async purgeUser(user: {
    id: string;
    email: string;
    notificationPreference: { phoneNumber: string | null } | null;
    exportRequests: Array<{ filePath: string | null }>;
  }): Promise<boolean> {
    const recipients = [user.email, user.notificationPreference?.phoneNumber].filter((value): value is string => Boolean(value));

    const results = await Promise.allSettled(this.domains.map((domain) => purgeDomain(domain, user.id, recipients)));
    const failed = this.domains.filter((_, index) => results[index].status === 'rejected').map((domain) => domain.name);

    if (failed.length > 0) {
      // O id do usuario nao e dado pessoal por si so; e-mail e telefone nunca vao para o log.
      logger.error({ userId: user.id, failedServices: failed }, 'Apagamento definitivo incompleto; tentara de novo na proxima rodada');
      return false;
    }

    // Os arquivos de exportacao (JSON com todos os dados dele) tambem saem.
    for (const request of user.exportRequests) {
      if (request.filePath) fs.rmSync(request.filePath, { force: true });
    }

    await prisma.user.deleteMany({ where: { id: user.id } });
    logger.info({ userId: user.id }, 'Conta apagada definitivamente');
    return true;
  }
}

export const purgeService = new PurgeService();
