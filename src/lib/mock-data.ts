export interface Transaction {
  id: string;
  date: string;
  description: string;
  category: string;
  type: 'income' | 'expense';
  amount: number;
  account: string;
  status: 'confirmed' | 'pending' | 'review';
}

export interface BudgetCategory {
  id: string;
  category: string;
  limit: number;
  spent: number;
  icon: string;
}

export interface CashFlowPoint {
  month: string;
  income: number;
  expenses: number;
}

export interface AIInsight {
  id: string;
  title: string;
  description: string;
  savingsAmount: number;
  type: 'saving' | 'alert' | 'tip';
}

export const transactions: Transaction[] = [
  { id: '1', date: '2026-04-01', description: 'Salário Mensal', category: 'Salário', type: 'income', amount: 12500, account: 'Nubank', status: 'confirmed' },
  { id: '2', date: '2026-04-01', description: 'Aluguel Apartamento', category: 'Moradia', type: 'expense', amount: 3200, account: 'Itaú', status: 'confirmed' },
  { id: '3', date: '2026-04-02', description: 'Supermercado Pão de Açúcar', category: 'Alimentação', type: 'expense', amount: 487.32, account: 'Nubank', status: 'confirmed' },
  { id: '4', date: '2026-04-02', description: 'Uber - Casa/Escritório', category: 'Transporte', type: 'expense', amount: 34.50, account: 'Nubank', status: 'confirmed' },
  { id: '5', date: '2026-04-03', description: 'Netflix Mensal', category: 'Entretenimento', type: 'expense', amount: 55.90, account: 'Nubank', status: 'confirmed' },
  { id: '6', date: '2026-04-03', description: 'Freelance Design', category: 'Freelance', type: 'income', amount: 3500, account: 'Inter', status: 'pending' },
  { id: '7', date: '2026-03-28', description: 'Conta de Luz', category: 'Utilidades', type: 'expense', amount: 245.67, account: 'Itaú', status: 'confirmed' },
  { id: '8', date: '2026-03-27', description: 'Farmácia Drogasil', category: 'Saúde', type: 'expense', amount: 128.90, account: 'Nubank', status: 'confirmed' },
  { id: '9', date: '2026-03-25', description: 'Restaurante Outback', category: 'Alimentação', type: 'expense', amount: 198.00, account: 'Nubank', status: 'confirmed' },
  { id: '10', date: '2026-03-24', description: 'Rendimento Investimentos', category: 'Investimentos', type: 'income', amount: 890.45, account: 'XP', status: 'confirmed' },
  { id: '11', date: '2026-03-22', description: 'Spotify Premium', category: 'Entretenimento', type: 'expense', amount: 21.90, account: 'Nubank', status: 'confirmed' },
  { id: '12', date: '2026-03-20', description: 'Gasolina Shell', category: 'Transporte', type: 'expense', amount: 280.00, account: 'Itaú', status: 'confirmed' },
  { id: '13', date: '2026-03-18', description: 'Curso Udemy', category: 'Educação', type: 'expense', amount: 49.90, account: 'Nubank', status: 'confirmed' },
  { id: '14', date: '2026-03-15', description: 'Salário Mensal', category: 'Salário', type: 'income', amount: 12500, account: 'Nubank', status: 'confirmed' },
  { id: '15', date: '2026-03-10', description: 'Plano de Saúde', category: 'Saúde', type: 'expense', amount: 780.00, account: 'Itaú', status: 'confirmed' },
];

export const budgets: BudgetCategory[] = [
  { id: '1', category: 'Alimentação', limit: 1500, spent: 1285.32, icon: 'UtensilsCrossed' },
  { id: '2', category: 'Moradia', limit: 3500, spent: 3200, icon: 'Home' },
  { id: '3', category: 'Transporte', limit: 800, spent: 614.50, icon: 'Car' },
  { id: '4', category: 'Entretenimento', limit: 400, spent: 377.80, icon: 'Gamepad2' },
  { id: '5', category: 'Saúde', limit: 1000, spent: 908.90, icon: 'Heart' },
  { id: '6', category: 'Educação', limit: 300, spent: 49.90, icon: 'GraduationCap' },
  { id: '7', category: 'Utilidades', limit: 500, spent: 445.67, icon: 'Zap' },
];

export const cashFlowData: CashFlowPoint[] = [
  { month: 'Out', income: 13200, expenses: 8900 },
  { month: 'Nov', income: 14100, expenses: 9800 },
  { month: 'Dez', income: 16800, expenses: 12400 },
  { month: 'Jan', income: 13500, expenses: 9200 },
  { month: 'Fev', income: 14200, expenses: 10100 },
  { month: 'Mar', income: 16890, expenses: 9500 },
  { month: 'Abr', income: 16000, expenses: 7200 },
];

export const aiInsights: AIInsight[] = [
  { id: '1', title: 'Assinaturas Duplicadas', description: 'Você tem 2 serviços de streaming de música. Cancele um para economizar R$ 21,90/mês.', savingsAmount: 262.80, type: 'saving' },
  { id: '2', title: 'Gastos com Transporte', description: 'Seus gastos com Uber aumentaram 34% este mês. Considere alternativas.', savingsAmount: 180, type: 'alert' },
  { id: '3', title: 'Meta de Economia', description: 'Você está no caminho certo! Já economizou 18% da sua renda este mês.', savingsAmount: 0, type: 'tip' },
  { id: '4', title: 'Conta de Energia', description: 'Sua conta de luz está 15% acima da média dos últimos 6 meses.', savingsAmount: 45, type: 'alert' },
];

export const categories = [
  'Salário', 'Freelance', 'Investimentos', 'Alimentação', 'Moradia',
  'Transporte', 'Entretenimento', 'Saúde', 'Educação', 'Utilidades', 'Outros'
];

export const importedTransactions: Transaction[] = [
  { id: 'imp1', date: '2026-04-01', description: 'PIX RECEBIDO - EMPRESA XYZ', category: 'Salário', type: 'income', amount: 12500, account: 'Importado', status: 'review' },
  { id: 'imp2', date: '2026-04-01', description: 'DEB AUTOMATICO - ALUGUEL', category: 'Moradia', type: 'expense', amount: 3200, account: 'Importado', status: 'review' },
  { id: 'imp3', date: '2026-04-02', description: 'COMPRA CARTAO - PAO DE ACUCAR', category: 'Alimentação', type: 'expense', amount: 487.32, account: 'Importado', status: 'review' },
  { id: 'imp4', date: '2026-04-02', description: 'PAGAMENTO - 99 TECNOLOGIA', category: 'Transporte', type: 'expense', amount: 34.50, account: 'Importado', status: 'review' },
  { id: 'imp5', date: '2026-04-03', description: 'DEB AUTOMATICO - NETFLIX', category: 'Entretenimento', type: 'expense', amount: 55.90, account: 'Importado', status: 'review' },
];

export const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
};

export const formatDate = (dateStr: string) => {
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
