export interface HelpTopic {
  id: string;
  question: string;
  /** Parágrafos; texto simples, sem HTML. */
  answer: string[];
}

export interface HelpSection {
  title: string;
  topics: HelpTopic[];
}

/**
 * Central de ajuda dentro do app. Só descreve o que existe hoje: se uma tela mudar de nome ou
 * de lugar, ajuste o texto aqui (há um teste que trava os nomes das telas citadas).
 */
export const HELP_SECTIONS: HelpSection[] = [
  {
    title: "Primeiros passos",
    topics: [
      {
        id: "comecar",
        question: "Por onde começo?",
        answer: [
          "Na Visão geral, o checklist “Primeiros passos” leva você por quatro etapas: criar uma conta, conferir as categorias, lançar a primeira transação e definir um orçamento. Depois disso o painel já mostra receitas, despesas e saldo do mês.",
        ],
      },
      {
        id: "confirmar-email",
        question: "Preciso confirmar meu e-mail?",
        answer: [
          "Sim, é rápido. Enquanto o e-mail não é confirmado, aparece uma faixa no topo do app. Clique em “Confirmar e-mail”, digite o código de 6 dígitos que enviamos para você e pronto. O código vale por 30 minutos.",
          "Não chegou? Veja a caixa de spam e use “Enviar novo código” (um por minuto, até cinco por hora). Você continua usando o app normalmente enquanto isso.",
        ],
      },
      {
        id: "senha",
        question: "Esqueci minha senha. E agora?",
        answer: [
          "Na tela de entrada, clique em “Esqueci minha senha”, informe o e-mail da conta e digite o código de 6 dígitos que chegar por e-mail para escolher uma nova senha. Por segurança, todos os aparelhos conectados são desconectados depois da troca.",
        ],
      },
    ],
  },
  {
    title: "Lançamentos",
    topics: [
      {
        id: "lancar",
        question: "Como lanço uma receita ou despesa?",
        answer: [
          "Em Transações, clique em “Nova Transação”, escolha o tipo, a conta, a categoria, a data e o valor. Valores aceitam vírgula, como 1.250,50.",
        ],
      },
      {
        id: "transferencia",
        question: "Movi dinheiro entre contas ou paguei a fatura do cartão. Como registro?",
        answer: [
          "Use “Transferir”, em Transações. A transferência sai de uma conta e entra na outra sem contar como gasto nem como receita, então seus totais do mês não ficam inflados.",
        ],
      },
      {
        id: "aporte-meta",
        question: "O aporte em uma meta mexe no saldo das minhas contas?",
        answer: [
          "Se você escolher “De qual conta saiu?” ao registrar o aporte, sim. Em Metas, clique no ícone de moedas, informe o valor e a conta: se a meta tem conta vinculada (ex.: uma poupança), o aporte vira uma transferência para ela; se não tem, o dinheiro sai da conta como reserva. Nos dois casos os saldos mudam e o valor não conta como gasto do mês.",
          "Sem escolher conta, o aporte só soma no progresso da meta (serve para dinheiro que já estava guardado). Para desfazer, exclua o aporte ou a transação gerada: os dois saem juntos.",
        ],
      },
      {
        id: "fixos",
        question: "Como lanço aluguel, assinaturas ou compras parceladas?",
        answer: [
          "Ao criar uma transação, escolha “Todo mês” para lançamentos fixos ou “Parcelado” para dividir em parcelas mensais. Eles entram sozinhos nos meses seguintes. Para ver, pausar ou excluir, abra “Fixos e parcelas” em Transações.",
        ],
      },
      {
        id: "exportar-csv",
        question: "Como levo minhas transações para o Excel?",
        answer: [
          "Em Transações, ajuste os filtros (período, categoria, conta...) e clique em “Exportar CSV”. O arquivo sai com o que a lista mostra, já com acentos e valores no formato brasileiro, e abre direto no Excel. Despesas aparecem com sinal negativo. Está disponível em todos os planos.",
        ],
      },
      {
        id: "importar",
        question: "Posso importar o extrato ou a fatura do banco?",
        answer: [
          "Sim. Em Importar, envie o arquivo e revise as transações encontradas antes de confirmar. No plano Gratuito a importação aceita arquivos CSV e funciona sem IA: os lançamentos entram como Não Classificado e você escolhe a categoria na revisão. Nos planos Pro e Família também aceita PDF e TXT, com categorização por IA.",
        ],
      },
    ],
  },
  {
    title: "Orçamentos e metas",
    topics: [
      {
        id: "orcamento",
        question: "O orçamento vale só para um mês?",
        answer: [
          "Não. O limite que você define vale para todos os meses seguintes até você mudar. Ao alterar o valor, a mudança vale daquele mês em diante e os meses anteriores mantêm o limite que tinham, então o histórico continua correto.",
        ],
      },
      {
        id: "alerta",
        question: "Como sou avisado quando estouro um orçamento?",
        answer: [
          "Quando os gastos de uma categoria passam do limite, enviamos um e-mail. Hoje os avisos chegam apenas por e-mail; você pode desligá-los em Configurações > Notificações.",
        ],
      },
    ],
  },
  {
    title: "Plano e cobrança",
    topics: [
      {
        id: "limites",
        question: "Quais são os limites do plano Gratuito?",
        answer: [
          "Até 50 transações por mês, 3 orçamentos, 2 contas e 2 metas. Ao chegar no limite, o app avisa e mostra como ampliar. Os planos Pro e Família liberam importação de PDF, categorização por IA, insights com IA, investimentos e financiamentos.",
        ],
      },
      {
        id: "teste",
        question: "Como funciona o teste grátis?",
        answer: [
          "O teste do Pro dura 7 dias e você inicia em Configurações > Plano (ou pelo botão “Testar grátis” nas telas do Pro). Ao final, se você não assinar, volta para o Gratuito, sem cobrança.",
        ],
      },
      {
        id: "cancelar",
        question: "Como cancelo minha assinatura?",
        answer: [
          "Em Configurações > Plano, clique em “Cancelar assinatura”. Sem multa. Depois do cancelamento a conta volta para o Gratuito e seus dados continuam guardados.",
        ],
      },
    ],
  },
  {
    title: "Seus dados",
    topics: [
      {
        id: "exportar",
        question: "Como baixo todos os meus dados?",
        answer: [
          "Em Configurações > Privacidade e Dados, use “Exportar meus dados”. Reunimos o que cada parte do FinWise guarda sobre você em um único arquivo para download. Se alguma parte estiver indisponível, o pedido falha em vez de gerar um arquivo incompleto, e você pode tentar de novo em instantes.",
        ],
      },
      {
        id: "excluir",
        question: "O que acontece se eu excluir minha conta?",
        answer: [
          "Em Configurações > Privacidade e Dados, use “Excluir minha conta”. A assinatura paga é cancelada primeiro (se não for possível cancelar, a conta não é excluída e você é avisado). Depois disso você é desconectado, e os dados são apagados definitivamente em 30 dias. Registros de cobrança podem ser mantidos pelo prazo exigido por lei.",
        ],
      },
    ],
  },
];
