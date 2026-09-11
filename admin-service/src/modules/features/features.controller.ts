import { FastifyRequest, FastifyReply } from 'fastify';
import { featuresService } from './features.service';
import { CreateFeatureInput, UpdateFeatureInput } from './features.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

type IdParam = { id: string };

export class FeaturesController {
  async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const features = await featuresService.list({ id: admin.sub, role: admin.role });
    reply.send(features);
  }

  async create(request: FastifyRequest<{ Body: CreateFeatureInput }>, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const feature = await featuresService.create(request.body, { id: admin.sub, role: admin.role }, request.ip);
    reply.status(201).send(feature);
  }

  async update(request: FastifyRequest<{ Params: IdParam; Body: UpdateFeatureInput }>, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const feature = await featuresService.update(request.params.id, request.body, { id: admin.sub, role: admin.role }, request.ip);
    reply.send(feature);
  }

  async remove(request: FastifyRequest<{ Params: IdParam }>, reply: FastifyReply): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    await featuresService.remove(request.params.id, { id: admin.sub, role: admin.role }, request.ip);
    reply.status(204).send(null);
  }
}

export const featuresController = new FeaturesController();
