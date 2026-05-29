import { FastifyRequest, FastifyReply } from 'fastify';
import { adminsService } from './admins.service';
import { AdminIdParam, CreateAdminInput, UpdateAdminInput, ResetPasswordInput } from './admins.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

export class AdminsController {
  async list(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const admins = await adminsService.listAdmins();
    reply.send(admins);
  }

  async getById(request: FastifyRequest<{ Params: AdminIdParam }>, reply: FastifyReply): Promise<void> {
    const admin = await adminsService.getAdmin(request.params.id);
    reply.send(admin);
  }

  async create(request: FastifyRequest<{ Body: CreateAdminInput }>, reply: FastifyReply): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const admin = await adminsService.createAdmin(request.body, sub, request.ip);
    reply.status(201).send(admin);
  }

  async update(
    request: FastifyRequest<{ Params: AdminIdParam; Body: UpdateAdminInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const admin = await adminsService.updateAdmin(request.params.id, request.body, sub, request.ip);
    reply.send(admin);
  }

  async resetPassword(
    request: FastifyRequest<{ Params: AdminIdParam; Body: ResetPasswordInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    await adminsService.resetPassword(request.params.id, request.body, sub, request.ip);
    reply.send({ message: 'Senha redefinida com sucesso' });
  }
}

export const adminsController = new AdminsController();
