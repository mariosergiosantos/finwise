import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { supabase, getUserSupabase } from '../../lib/supabase';
import { 
  listInvestmentsSchema, 
  investmentSchema, 
  updateInvestmentSchema 
} from './investment.schema';
import { idParamSchema } from '../../lib/schemas';

export class InvestmentController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listInvestmentsSchema> }>,
    reply: FastifyReply
  ) {
    const { page, limit, type, status } = listInvestmentsSchema.parse(request.query);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('investments')
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .order('start_date', { ascending: false })
      .range(from, to);

    if (type) query = query.eq('type', type);
    if (status) query = query.eq('status', status);

    const { data, count, error } = await query;
    if (error) throw error;

    return reply.send({ data, meta: { page, limit, total: count } });
  }

  static async getById(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const { data, error } = await client
      .from('investments')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single();

    if (error) throw error;
    return reply.send(data);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof investmentSchema> }>,
    reply: FastifyReply
  ) {
    const body = investmentSchema.parse(request.body);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const investment = {
      user_id: userId,
      ...body,
      current_value: body.current_value ?? body.amount,
      start_date: body.start_date ?? new Date().toISOString().split('T')[0],
    };

    const { data, error } = await client
      .from('investments')
      .insert(investment)
      .select()
      .single();

    if (error) throw error;
    return reply.status(201).send(data);
  }

  static async update(
    request: FastifyRequest<{ 
      Params: z.infer<typeof idParamSchema>,
      Body: z.infer<typeof updateInvestmentSchema> 
    }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = updateInvestmentSchema.parse(request.body);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const { data, error } = await client
      .from('investments')
      .update(body)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;
    return reply.send(data);
  }

  static async delete(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const { error } = await client
      .from('investments')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
    return reply.status(204).send();
  }

  static async summary(request: FastifyRequest, reply: FastifyReply) {
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const { data, error } = await client
      .from('investments')
      .select('amount, current_value, type, status')
      .eq('user_id', userId)
      .eq('status', 'active');

    if (error) throw error;

    const totalInvested = (data ?? []).reduce((sum: number, inv: any) => sum + Number(inv.amount || 0), 0);
    const totalCurrentValue = (data ?? []).reduce((sum: number, inv: any) => sum + Number(inv.current_value || inv.amount || 0), 0);
    const totalReturns = totalCurrentValue - totalInvested;
    const returnPercentage = totalInvested > 0 ? (totalReturns / totalInvested) * 100 : 0;

    const byType = (data ?? []).reduce((acc: Record<string, { invested: number; current: number }>, inv: any) => {
      if (!acc[inv.type]) acc[inv.type] = { invested: 0, current: 0 };
      acc[inv.type].invested += Number(inv.amount || 0);
      acc[inv.type].current += Number(inv.current_value || inv.amount || 0);
      return acc;
    }, {});

    return reply.send({
      total_invested: Math.round(totalInvested * 100),
      total_current_value: Math.round(totalCurrentValue * 100),
      total_returns: Math.round(totalReturns * 100),
      return_percentage: Math.round(returnPercentage * 100) / 100,
      by_type: byType,
      count: data?.length ?? 0,
    });
  }
}
