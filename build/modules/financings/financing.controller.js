"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FinancingController = void 0;
const supabase_1 = require("../../lib/supabase");
class FinancingController {
    static async list(request, reply) {
        const { page = '1', limit = '10', type, status } = request.query;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const from = (Number(page) - 1) * Number(limit);
        const to = from + Number(limit) - 1;
        let query = client
            .from('financings')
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
            .from('financings')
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
        const financing = {
            user_id: userId,
            name: body.name,
            type: body.type || 'personal',
            institution: body.institution,
            total_amount: body.total_amount,
            outstanding_amount: body.outstanding_amount || body.total_amount,
            monthly_payment: body.monthly_payment,
            interest_rate: body.interest_rate,
            installments_total: body.installments_total,
            installments_paid: body.installments_paid || 0,
            start_date: body.start_date || new Date().toISOString().split('T')[0],
            end_date: body.end_date,
            status: body.status || 'active',
            description: body.description,
        };
        const { data, error } = await client
            .from('financings')
            .insert(financing)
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
            .from('financings')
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
            .from('financings')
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
            .from('financings')
            .select('total_amount, outstanding_amount, monthly_payment, type, status, installments_total, installments_paid')
            .eq('user_id', userId)
            .eq('status', 'active');
        if (error)
            throw error;
        const totalDebt = (data ?? []).reduce((sum, fin) => sum + Number(fin.outstanding_amount || 0), 0);
        const totalMonthlyPayment = (data ?? []).reduce((sum, fin) => sum + Number(fin.monthly_payment || 0), 0);
        const totalOriginalAmount = (data ?? []).reduce((sum, fin) => sum + Number(fin.total_amount || 0), 0);
        const totalPaid = totalOriginalAmount - totalDebt;
        const totalInstallmentsRemaining = (data ?? []).reduce((sum, fin) => sum + (fin.installments_total - fin.installments_paid), 0);
        const byType = (data ?? []).reduce((acc, fin) => {
            if (!acc[fin.type])
                acc[fin.type] = { total: 0, outstanding: 0, monthly: 0 };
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
    static async payInstallment(request, reply) {
        const { id } = request.params;
        const { sub: userId, token } = request.user;
        const client = token ? (0, supabase_1.getUserSupabase)(token) : supabase_1.supabase;
        const { data: financing, error: fetchError } = await client
            .from('financings')
            .select('*')
            .eq('id', id)
            .eq('user_id', userId)
            .single();
        if (fetchError)
            throw fetchError;
        if (!financing)
            return reply.status(404).send({ message: 'Financing not found' });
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
        if (error)
            throw error;
        return reply.send(data);
    }
}
exports.FinancingController = FinancingController;
