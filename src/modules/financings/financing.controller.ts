import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { supabase, getUserSupabase } from '../../lib/supabase';
import { 
  listFinancingsSchema, 
  financingSchema, 
  updateFinancingSchema 
} from './financing.schema';
import { idParamSchema } from '../../lib/schemas';

export class FinancingController {
  static async list(
    request: FastifyRequest<{ Querystring: z.infer<typeof listFinancingsSchema> }>,
    reply: FastifyReply
  ) {
    const { page, limit, type, status } = listFinancingsSchema.parse(request.query);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    let query = client
      .from('financings')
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
      .from('financings')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single();

    if (error) throw error;
    return reply.send(data);
  }

  static async create(
    request: FastifyRequest<{ Body: z.infer<typeof financingSchema> }>,
    reply: FastifyReply
  ) {
    const body = financingSchema.parse(request.body);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const financing = {
      user_id: userId,
      ...body,
      outstanding_amount: body.outstanding_amount ?? body.total_amount,
      start_date: body.start_date ?? new Date().toISOString().split('T')[0],
    };

    const { data, error } = await client
      .from('financings')
      .insert(financing)
      .select()
      .single();

    if (error) throw error;
    return reply.status(201).send(data);
  }

  static async update(
    request: FastifyRequest<{ 
      Params: z.infer<typeof idParamSchema>,
      Body: z.infer<typeof updateFinancingSchema> 
    }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const body = updateFinancingSchema.parse(request.body);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const { data, error } = await client
      .from('financings')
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
      .from('financings')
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
      .from('financings')
      .select('total_amount, outstanding_amount, monthly_payment, type, status, installments_total, installments_paid')
      .eq('user_id', userId)
      .eq('status', 'active');

    if (error) throw error;

    const totalDebt = (data ?? []).reduce((sum: number, fin: any) => sum + Number(fin.outstanding_amount || 0), 0);
    const totalMonthlyPayment = (data ?? []).reduce((sum: number, fin: any) => sum + Number(fin.monthly_payment || 0), 0);
    const totalOriginalAmount = (data ?? []).reduce((sum: number, fin: any) => sum + Number(fin.total_amount || 0), 0);
    const totalPaid = totalOriginalAmount - totalDebt;
    const totalInstallmentsRemaining = (data ?? []).reduce((sum: number, fin: any) => sum + (fin.installments_total - fin.installments_paid), 0);

    const byType = (data ?? []).reduce((acc: Record<string, { total: number; outstanding: number; monthly: number }>, fin: any) => {
      if (!acc[fin.type]) acc[fin.type] = { total: 0, outstanding: 0, monthly: 0 };
      acc[fin.type].total += Number(fin.total_amount || 0);
      acc[fin.type].outstanding += Number(fin.outstanding_amount || 0);
      acc[fin.type].monthly += Number(fin.monthly_payment || 0);
      return acc;
    }, {});

    return reply.send({
      total_debt: Math.round(totalDebt * 100),
      total_monthly_payment: Math.round(totalMonthlyPayment * 100),
      total_original_amount: Math.round(totalOriginalAmount * 100),
      total_paid: Math.round(totalPaid * 100),
      total_installments_remaining: totalInstallmentsRemaining,
      by_type: byType,
      count: data?.length ?? 0,
    });
  }

  static async payInstallment(
    request: FastifyRequest<{ Params: z.infer<typeof idParamSchema> }>,
    reply: FastifyReply
  ) {
    const { id } = idParamSchema.parse(request.params);
    const { sub: userId, token } = request.user as { sub: string, token: string };
    const client = token ? getUserSupabase(token) : supabase;

    const { data: financing, error: fetchError } = await client
      .from('financings')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single();

    if (fetchError) throw fetchError;
    if (!financing) return reply.status(404).send({ message: 'Financing not found' });

    const newInstallmentsPaid = financing.installments_paid + 1;
    const newOutstandingAmount = Math.max(0, financing.outstanding_amount - financing.monthly_payment);
    const newStatus = newInstallmentsPaid >= financing.installments_total ? 'paid_off' : financing.status;

    const { data, error } = await client
      .from('financings')
      .update({
        installments_paid: newInstallmentsPaid,
        outstanding_amount: newOutstandingAmount,
        status: newStatus,
      })
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;
    return reply.send(data);
  }
}
