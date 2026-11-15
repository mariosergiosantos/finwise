import fs from 'fs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { getLogger } from '../../lib/logger-instance';
import { privacyService } from './privacy.service';
import { downloadParamsSchema, updateConsentsSchema } from './privacy.schema';

export class PrivacyController {
  static async getConsents(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    return reply.send(await privacyService.getConsents(userId));
  }

  static async updateConsents(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    const updates = updateConsentsSchema.parse(request.body);
    const ipAddress = request.ip ?? null;
    const userAgent = (request.headers['user-agent'] as string | undefined) ?? null;
    return reply.send(await privacyService.updateConsents(userId, updates, ipAddress, userAgent));
  }

  static async requestExport(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };

    const isRateLimited = await privacyService.checkExportRateLimit(userId);

    if (isRateLimited) {
      return reply.status(429).send({
        message: 'Você já solicitou uma exportação nas últimas 24 horas. Tente novamente mais tarde.',
      });
    }

    const exportRequest = await privacyService.createExportRequest(userId);
    request.log.info({ userId, exportId: exportRequest.id }, 'Export request created');

    setImmediate(() => {
      privacyService.runExportJob(exportRequest.id, userId).catch((error) => {
        try {
          getLogger().error({ error, exportId: exportRequest.id }, 'Export job failed');
        } catch {
          // logger not available outside request lifecycle
        }
      });
    });

    return reply.status(201).send(exportRequest);
  }

  static async listExportRequests(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    return reply.send(await privacyService.listExportRequests(userId));
  }

  static async downloadExport(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) {
    const { sub: userId } = request.user as { sub: string };
    const { id } = downloadParamsSchema.parse(request.params);
    const result = await privacyService.getExportForDownload(id, userId);

    if ('notFound' in result) {
      return reply.status(404).send({ message: 'Exportação não encontrada.' });
    }

    if ('notReady' in result) {
      return reply.status(409).send({ message: 'A exportação ainda não está pronta.' });
    }

    if ('expired' in result) {
      return reply.status(410).send({ message: 'O link de download expirou.' });
    }

    if ('fileNotFound' in result) {
      return reply.status(404).send({ message: 'Arquivo de exportação não encontrado.' });
    }

    reply.header('Content-Disposition', `attachment; filename="${result.fileName}"`);
    reply.header('Content-Type', 'application/gzip');
    return reply.send(fs.createReadStream(result.filePath));
  }

  static async deleteMe(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId } = request.user as { sub: string };
    await privacyService.deleteMe(userId);
    request.log.info({ userId }, 'User account soft-deleted');
    return reply.status(204).send();
  }
}
