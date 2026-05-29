import { FastifyRequest, FastifyReply } from 'fastify';
import { adminUsersService } from './admin-users.service';
import { OverrideSubscriptionInput, ApplyCouponInput, AuditLogQuery } from './admin-users.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

type UserIdParam = { userId: string };

export class AdminUsersController {
  async getUserSubscription(
    request: FastifyRequest<{ Params: UserIdParam }>,
    reply: FastifyReply,
  ): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const subscription = await adminUsersService.getUserSubscription(
      request.params.userId,
      { id: admin.sub, role: admin.role },
    );
    reply.send(subscription);
  }

  async overrideSubscription(
    request: FastifyRequest<{ Params: UserIdParam; Body: OverrideSubscriptionInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const result = await adminUsersService.overrideSubscription(
      request.params.userId,
      request.body,
      { id: admin.sub, role: admin.role },
      request.ip,
    );
    reply.send(result);
  }

  async applyCoupon(
    request: FastifyRequest<{ Params: UserIdParam; Body: ApplyCouponInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const admin = request.user as AdminJwtPayload;
    const result = await adminUsersService.applyCouponToUser(
      request.params.userId,
      request.body,
      { id: admin.sub, role: admin.role },
      request.ip,
    );
    reply.send(result);
  }

  async getAuditLog(
    request: FastifyRequest<{ Querystring: AuditLogQuery }>,
    reply: FastifyReply,
  ): Promise<void> {
    const result = await adminUsersService.getAuditLog(request.query);
    reply.send(result);
  }
}

export const adminUsersController = new AdminUsersController();
