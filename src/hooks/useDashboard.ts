import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export function useDashboardData() {
  const { user } = useAuth();
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const startDate = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;
  const endDate = currentMonth === 12 ? `${currentYear + 1}-01-01` : `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`;

  return useQuery({
    queryKey: ["dashboard", user?.id, currentMonth, currentYear],
    queryFn: async () => {
      // Get current month transactions
      const { data: currentTxs, error: txErr } = await supabase
        .from("transactions")
        .select("type, amount")
        .gte("transaction_date", startDate)
        .lt("transaction_date", endDate);
      if (txErr) throw txErr;

      const income = currentTxs.filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const expenses = currentTxs.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      const balance = income - expenses;

      // Get all transactions for cash flow (last 7 months)
      const months: { month: string; income: number; expenses: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(currentYear, currentMonth - 1 - i, 1);
        const mStart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
        const nextM = new Date(d.getFullYear(), d.getMonth() + 1, 1);
        const mEnd = `${nextM.getFullYear()}-${String(nextM.getMonth() + 1).padStart(2, '0')}-01`;
        const label = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');

        const { data: mTxs } = await supabase
          .from("transactions")
          .select("type, amount")
          .gte("transaction_date", mStart)
          .lt("transaction_date", mEnd);

        const mIncome = (mTxs || []).filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
        const mExpenses = (mTxs || []).filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
        months.push({ month: label.charAt(0).toUpperCase() + label.slice(1), income: mIncome, expenses: mExpenses });
      }

      return { income, expenses, balance, cashFlow: months };
    },
    enabled: !!user,
  });
}
