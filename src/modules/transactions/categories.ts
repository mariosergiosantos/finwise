export interface Category {
  id: string;
  name: string;
  parent_id: string | null;
}

export const DEFAULT_CATEGORIES: Category[] = [
  { id: '1', name: 'Alimentação', parent_id: null },
  { id: '1.1', name: 'Restaurante', parent_id: '1' },
  { id: '1.2', name: 'Supermercado', parent_id: '1' },
  { id: '1.3', name: 'Delivery/Lanches', parent_id: '1' },
  { id: '1.4', name: 'Café/Padaria', parent_id: '1' },

  { id: '2', name: 'Transporte', parent_id: null },
  { id: '2.1', name: 'Uber/99', parent_id: '2' },
  { id: '2.2', name: 'Combustível', parent_id: '2' },
  { id: '2.3', name: 'Pedágio/Estacionamento', parent_id: '2' },
  { id: '2.4', name: 'Manutenção Veículo', parent_id: '2' },
  { id: '2.5', name: 'Transporte Público', parent_id: '2' },

  { id: '3', name: 'Moradia', parent_id: null },
  { id: '3.1', name: 'Aluguel/Financiamento', parent_id: '3' },
  { id: '3.2', name: 'Condomínio', parent_id: '3' },
  { id: '3.3', name: 'Luz', parent_id: '3' },
  { id: '3.4', name: 'Água/Gás', parent_id: '3' },
  { id: '3.5', name: 'Internet/TV/Telefone', parent_id: '3' },
  { id: '3.6', name: 'Reparos/Decoração', parent_id: '3' },
  { id: '3.7', name: 'Faxina/Manutenção', parent_id: '3' },

  { id: '4', name: 'Saúde', parent_id: null },
  { id: '4.1', name: 'Farmácia', parent_id: '4' },
  { id: '4.2', name: 'Consulta/Exames', parent_id: '4' },
  { id: '4.3', name: 'Plano de Saúde', parent_id: '4' },
  { id: '4.4', name: 'Academia/Esportes', parent_id: '4' },
  { id: '4.5', name: 'Dentista/Oftalmo', parent_id: '4' },

  { id: '5', name: 'Lazer/Entretenimento', parent_id: null },
  { id: '5.1', name: 'Viagens/Hospedagem', parent_id: '5' },
  { id: '5.2', name: 'Streaming (Netflix/Spotify)', parent_id: '5' },
  { id: '5.3', name: 'Bares/Eventos', parent_id: '5' },
  { id: '5.4', name: 'Cinema/Teatro/Cultura', parent_id: '5' },
  { id: '5.5', name: 'Jogos/Hobbies', parent_id: '5' },

  { id: '6', name: 'Educação', parent_id: null },
  { id: '6.1', name: 'Faculdade/Escola', parent_id: '6' },
  { id: '6.2', name: 'Cursos/Workshop', parent_id: '6' },
  { id: '6.3', name: 'Livros/Papelaria', parent_id: '6' },
  { id: '6.4', name: 'Idiomas', parent_id: '6' },

  { id: '7', name: 'Compras', parent_id: null },
  { id: '7.1', name: 'Roupas/Acessórios', parent_id: '7' },
  { id: '7.2', name: 'Eletrônicos/Hardware', parent_id: '7' },
  { id: '7.3', name: 'Cosméticos/Higiene', parent_id: '7' },
  { id: '7.4', name: 'Presentes', parent_id: '7' },
  { id: '7.5', name: 'Pets (Ração/Vet)', parent_id: '7' },

  { id: '8', name: 'Financeiro', parent_id: null },
  { id: '8.1', name: 'Investimentos', parent_id: '8' },
  { id: '8.2', name: 'Taxas/Juros', parent_id: '8' },
  { id: '8.3', name: 'Empréstimos/Parcelas', parent_id: '8' },
  { id: '8.4', name: 'Seguros', parent_id: '8' },

  { id: '9', name: 'Receitas', parent_id: null },
  { id: '9.1', name: 'Salário/Pró-labore', parent_id: '9' },
  { id: '9.2', name: 'Freelance/Serviços', parent_id: '9' },
  { id: '9.3', name: 'Dividendos/Rendimentos', parent_id: '9' },
  { id: '9.4', name: 'Vendas/Reembolso', parent_id: '9' },

  { id: '10', name: 'Outros', parent_id: null },
  { id: '10.1', name: 'Doações/Caridade', parent_id: '10' },
  { id: '10.2', name: 'Encargos/Impostos', parent_id: '10' },
  { id: '10.3', name: 'Não Classificado', parent_id: '10' },
  { id: '10.4', name: 'Outros/Não Classificado', parent_id: '10' },
];
