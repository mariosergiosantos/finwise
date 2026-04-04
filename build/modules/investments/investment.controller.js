"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InvestmentController = void 0;
const supabase_1 = require("../../lib/supabase");
class InvestmentController {
    static async list(request, reply) {
        const { page = '1', limit = '10', type, status } = request.query;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const from = (Number(page) - 1) * Number(limit);
        const to = from + Number(limit) - 1;
        let query = client
            .from('investments')
            .select('*', { count: 'exact' })
            .eq('user_id', userId)
            .order('start_date', { ascending: false })
            .range(from, to);
        if (type)
            query = query.eq('type', type);
        if (status)
            query = query.eq('status', status);
        const { data, count, error } = await query;
        if (error)
            throw error;
        return reply.send({ data, meta: { page: Number(page), limit: Number(limit), total: count } });
    }
    static async getById(request, reply) {
        const { id } = request.params;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const { data, error } = await client
            .from('investments')
            .select('*')
            .eq('id', id)
            .eq('user_id', userId)
            .single();
        if (error)
            throw error;
        return reply.send(data);
    }
    static async create(request, reply) {
        const body = request.body;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const investment = {
            user_id: userId,
            name: body.name,
            type: body.type || 'fixed_income',
            institution: body.institution,
            amount: body.amount,
            current_value: body.current_value || body.amount,
            start_date: body.start_date || new Date().toISOString().split('T')[0],
            end_date: body.end_date,
            rate: body.rate,
            rate_type: body.rate_type,
            status: body.status || 'active',
            description: body.description,
        };
        const { data, error } = await client
            .from('investments')
            .insert(investment)
            .select()
            .single();
        if (error)
            throw error;
        return reply.status(201).send(data);
    }
    static async update(request, reply) {
        const { id } = request.params;
        const body = request.body;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const { data, error } = await client
            .from('investments')
            .update(body)
            .eq('id', id)
            .eq('user_id', userId)
            .select()
            .single();
        if (error)
            throw error;
        return reply.send(data);
    }
    static async delete(request, reply) {
        const { id } = request.params;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const { error } = await client
            .from('investments')
            .delete()
            .eq('id', id)
            .eq('user_id', userId);
        if (error)
            throw error;
        return reply.status(204).send();
    }
    static async summary(request, reply) {
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const { data, error } = await client
            .from('investments')
            .select('amount, current_value, type, status')
            .eq('user_id', userId)
            .eq('status', 'active');
        if (error)
            throw error;
        const totalInvested = (data ?? []).reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
        const totalCurrentValue = (data ?? []).reduce((sum, inv) => sum + Number(inv.current_value || inv.amount || 0), 0);
        const totalReturns = totalCurrentValue - totalInvested;
        const returnPercentage = totalInvested > 0 ? (totalReturns / totalInvested) * 100 : 0;
        const byType = (data ?? []).reduce((acc, inv) => {
            if (!acc[inv.type])
                acc[inv.type] = { invested: 0, current: 0 };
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
exports.InvestmentController = InvestmentController;
