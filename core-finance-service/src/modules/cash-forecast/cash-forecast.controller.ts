import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolveDataScope } from '../../lib/data-scope';
import { cashForecastQuerySchema, forecastItemKeySchema } from './cash-forecast.schema';
import { cashForecastService } from './cash-forecast.service';

const userIdOf = (request: FastifyRequest) => (request.user as { sub: string }).sub;

export class CashForecastController {
  static async get(request: FastifyRequest, reply: FastifyReply) {
    const { scope, days } = cashForecastQuerySchema.parse(request.query ?? {});
    return reply.send(await cashForecastService.forecast(await resolveDataScope(userIdOf(request), scope), days));
  }

  static async ignore(request: FastifyRequest, reply: FastifyReply) {
    await cashForecastService.ignore(userIdOf(request), forecastItemKeySchema.parse(request.body).itemKey);
    return reply.status(204).send();
  }

  static async restore(request: FastifyRequest, reply: FastifyReply) {
    await cashForecastService.restore(userIdOf(request), forecastItemKeySchema.parse(request.query).itemKey);
    return reply.status(204).send();
  }
}
