export interface Transaction {
  id: string;
  date: string;
  description: string;
  category: string;
  subCategory: string | null;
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
  { id: '1', date: '2026-04-01', description: 'Salário Mensal', category: 'Receitas', subCategory: 'Salário/Pró-labore', type: 'income', amount: 12500, account: 'Nubank', status: 'confirmed' },
  { id: '2', date: '2026-04-01', description: 'Aluguel Apartamento', category: 'Moradia', subCategory: 'Aluguel/Financiamento', type: 'expense', amount: 3200, account: 'Itaú', status: 'confirmed' },
  { id: '3', date: '2026-04-02', description: 'Supermercado Pão de Açúcar', category: 'Alimentação', subCategory: 'Supermercado', type: 'expense', amount: 487.32, account: 'Nubank', status: 'confirmed' },
  { id: '4', date: '2026-04-02', description: 'Uber - Casa/Escritório', category: 'Transporte', subCategory: 'Uber/99', type: 'expense', amount: 34.50, account: 'Nubank', status: 'confirmed' },
  { id: '5', date: '2026-04-03', description: 'Netflix Mensal', category: 'Lazer/Entretenimento', subCategory: 'Streaming (Netflix/Spotify)', type: 'expense', amount: 55.90, account: 'Nubank', status: 'confirmed' },
  { id: '6', date: '2026-04-03', description: 'Freelance Design', category: 'Receitas', subCategory: 'Freelance/Serviços', type: 'income', amount: 3500, account: 'Inter', status: 'pending' },
  { id: '7', date: '2026-03-28', description: 'Conta de Luz', category: 'Moradia', subCategory: 'Luz', type: 'expense', amount: 245.67, account: 'Itaú', status: 'confirmed' },
  { id: '8', date: '2026-03-27', description: 'Farmácia Drogasil', category: 'Saúde', subCategory: 'Farmácia', type: 'expense', amount: 128.90, account: 'Nubank', status: 'confirmed' },
  { id: '9', date: '2026-03-25', description: 'Restaurante Outback', category: 'Alimentação', subCategory: 'Restaurante', type: 'expense', amount: 198.00, account: 'Nubank', status: 'confirmed' },
  { id: '10', date: '2026-03-24', description: 'Rendimento Investimentos', category: 'Financeiro', subCategory: 'Investimentos', type: 'income', amount: 890.45, account: 'XP', status: 'confirmed' },
  { id: '11', date: '2026-03-22', description: 'Spotify Premium', category: 'Lazer/Entretenimento', subCategory: 'Streaming (Netflix/Spotify)', type: 'expense', amount: 21.90, account: 'Nubank', status: 'confirmed' },
  { id: '12', date: '2026-03-20', description: 'Gasolina Shell', category: 'Transporte', subCategory: 'Combustível', type: 'expense', amount: 280.00, account: 'Itaú', status: 'confirmed' },
  { id: '13', date: '2026-03-18', description: 'Curso Udemy', category: 'Educação', subCategory: 'Cursos/Workshop', type: 'expense', amount: 49.90, account: 'Nubank', status: 'confirmed' },
  { id: '14', date: '2026-03-15', description: 'Salário Mensal', category: 'Receitas', subCategory: 'Salário/Pró-labore', type: 'income', amount: 12500, account: 'Nubank', status: 'confirmed' },
  { id: '15', date: '2026-03-10', description: 'Plano de Saúde', category: 'Saúde', subCategory: 'Plano de Saúde', type: 'expense', amount: 780.00, account: 'Itaú', status: 'confirmed' },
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

export interface Category {
  id: string;
  name: string;
  parentId?: string | null;
}

export const categories: Category[] = [
  { id: '1', name: 'Alimentação', parentId: null },
  { id: '1.1', name: 'Restaurante', parentId: '1' },
  { id: '1.2', name: 'Supermercado', parentId: '1' },
  { id: '1.3', name: 'Delivery/Lanches', parentId: '1' },
  { id: '1.4', name: 'Café/Padaria', parentId: '1' },
  
  { id: '2', name: 'Transporte', parentId: null },
  { id: '2.1', name: 'Uber/99', parentId: '2' },
  { id: '2.2', name: 'Combustível', parentId: '2' },
  { id: '2.3', name: 'Pedágio/Estacionamento', parentId: '2' },
  { id: '2.4', name: 'Manutenção Veículo', parentId: '2' },
  { id: '2.5', name: 'Transporte Público', parentId: '2' },
  
  { id: '3', name: 'Moradia', parentId: null },
  { id: '3.1', name: 'Aluguel/Financiamento', parentId: '3' },
  { id: '3.2', name: 'Condomínio', parentId: '3' },
  { id: '3.3', name: 'Luz', parentId: '3' },
  { id: '3.4', name: 'Água/Gás', parentId: '3' },
  { id: '3.5', name: 'Internet/TV/Telefone', parentId: '3' },
  { id: '3.6', name: 'Reparos/Decoração', parentId: '3' },
  { id: '3.7', name: 'Faxina/Manutenção', parentId: '3' },
  
  { id: '4', name: 'Saúde', parentId: null },
  { id: '4.1', name: 'Farmácia', parentId: '4' },
  { id: '4.2', name: 'Consulta/Exames', parentId: '4' },
  { id: '4.3', name: 'Plano de Saúde', parentId: '4' },
  { id: '4.4', name: 'Academia/Esportes', parentId: '4' },
  { id: '4.5', name: 'Dentista/Oftalmo', parentId: '4' },
  
  { id: '5', name: 'Lazer/Entretenimento', parentId: null },
  { id: '5.1', name: 'Viagens/Hospedagem', parentId: '5' },
  { id: '5.2', name: 'Streaming (Netflix/Spotify)', parentId: '5' },
  { id: '5.3', name: 'Bares/Eventos', parentId: '5' },
  { id: '5.4', name: 'Cinema/Teatro/Cultura', parentId: '5' },
  { id: '5.5', name: 'Jogos/Hobbies', parentId: '5' },
  
  { id: '6', name: 'Educação', parentId: null },
  { id: '6.1', name: 'Faculdade/Escola', parentId: '6' },
  { id: '6.2', name: 'Cursos/Workshop', parentId: '6' },
  { id: '6.3', name: 'Livros/Papelaria', parentId: '6' },
  { id: '6.4', name: 'Idiomas', parentId: '6' },
  
  { id: '7', name: 'Compras', parentId: null },
  { id: '7.1', name: 'Roupas/Acessórios', parentId: '7' },
  { id: '7.2', name: 'Eletrônicos/Hardware', parentId: '7' },
  { id: '7.3', name: 'Cosméticos/Higiene', parentId: '7' },
  { id: '7.4', name: 'Presentes', parentId: '7' },
  { id: '7.5', name: 'Pets (Ração/Vet)', parentId: '7' },
  
  { id: '8', name: 'Financeiro', parentId: null },
  { id: '8.1', name: 'Investimentos', parentId: '8' },
  { id: '8.2', name: 'Taxas/Juros', parentId: '8' },
  { id: '8.3', name: 'Empréstimos/Parcelas', parentId: '8' },
  { id: '8.4', name: 'Seguros', parentId: '8' },

  { id: '9', name: 'Receitas', parentId: null },
  { id: '9.1', name: 'Salário/Pró-labore', parentId: '9' },
  { id: '9.2', name: 'Freelance/Serviços', parentId: '9' },
  { id: '9.3', name: 'Dividendos/Rendimentos', parentId: '9' },
  { id: '9.4', name: 'Vendas/Reembolso', parentId: '9' },

  { id: '10', name: 'Outros', parentId: null },
  { id: '10.1', name: 'Doações/Caridade', parentId: '10' },
  { id: '10.2', name: 'Encargos/Impostos', parentId: '10' },
  { id: '10.3', name: 'Geral', parentId: '10' },
];

export const importedTransactions: Transaction[] = [
  { id: 'imp1', date: '2026-04-01', description: 'PIX RECEBIDO - EMPRESA XYZ', category: 'Receitas', subCategory: 'Salário/Pró-labore', type: 'income', amount: 12500, account: 'Importado', status: 'review' },
  { id: 'imp2', date: '2026-04-01', description: 'DEB AUTOMATICO - ALUGUEL', category: 'Moradia', subCategory: 'Aluguel/Financiamento', type: 'expense', amount: 3200, account: 'Importado', status: 'review' },
  { id: 'imp3', date: '2026-04-02', description: 'COMPRA CARTAO - PAO DE ACUCAR', category: 'Alimentação', subCategory: 'Supermercado', type: 'expense', amount: 487.32, account: 'Importado', status: 'review' },
  { id: 'imp4', date: '2026-04-02', description: 'PAGAMENTO - 99 TECNOLOGIA', category: 'Transporte', subCategory: 'Uber/99', type: 'expense', amount: 34.50, account: 'Importado', status: 'review' },
  { id: 'imp5', date: '2026-04-03', description: 'DEB AUTOMATICO - NETFLIX', category: 'Lazer/Entretenimento', subCategory: 'Streaming (Netflix/Spotify)', type: 'expense', amount: 55.90, account: 'Importado', status: 'review' },
];

export const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
};

export const formatDate = (dateStr: string) => {
  if (!dateStr) return '-';
  // Se a data já for um ISO completo ou tiver o formato correto, tenta criar o objeto Date
  const date = dateStr.includes('T') ? new Date(dateStr) : new Date(dateStr + 'T12:00:00');
  
  if (isNaN(date.getTime())) return 'Data Inválida';
  
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
