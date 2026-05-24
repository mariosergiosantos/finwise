import { FastifyRequest, FastifyReply } from 'fastify';
import { plansService } from './plans.service';
import {
  CreatePlanInput,
  UpdatePlanInput,
  UpdatePlanStatusInput,
  PlanFeaturesInput,
} from './plans.schema';
import { AdminJwtPayload } from '../../middlewares/verify-admin-jwt';

type PlanIdParam = { id: string };

export class PlansController {
  async list(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const plans = await plansService.listPlans();
    reply.send(plans);
  }

  async get(request: FastifyRequest<{ Params: PlanIdParam }>, reply: FastifyReply): Promise<void> {
    const plan = await plansService.getPlan(request.params.id);
    reply.send(plan);
  }

  async create(request: FastifyRequest<{ Body: CreatePlanInput }>, reply: FastifyReply): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const plan = await plansService.createPlan(request.body, sub, request.ip);
    reply.status(201).send(plan);
  }

  async update(
    request: FastifyRequest<{ Params: PlanIdParam; Body: UpdatePlanInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const plan = await plansService.updatePlan(request.params.id, request.body, sub, request.ip);
    reply.send(plan);
  }

  async updateStatus(
    request: FastifyRequest<{ Params: PlanIdParam; Body: UpdatePlanStatusInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const plan = await plansService.updatePlanStatus(request.params.id, request.body, sub, request.ip);
    reply.send(plan);
  }

  async replaceFeatures(
    request: FastifyRequest<{ Params: PlanIdParam; Body: PlanFeaturesInput }>,
    reply: FastifyReply,
  ): Promise<void> {
    const { sub } = request.user as AdminJwtPayload;
    const plan = await plansService.replacePlanFeatures(request.params.id, request.body, sub, request.ip);
    reply.send(plan);
  }
}

export const plansController = new PlansController();
