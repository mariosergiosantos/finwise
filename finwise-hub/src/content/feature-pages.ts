import type { FaqItem } from "./faq";

/**
 * Páginas públicas de funcionalidade (`/funcionalidades/:slug`), escritas para buscas
 * sem marca ("controle de gastos", "orçamento pessoal"...).
 *
 * Regra de conteúdo, a mesma do `TrustSection`: só entra o que o produto faz hoje,
 * no plano certo. Preços ficam de fora porque vêm da API de billing e podem mudar;
 * limites do plano gratuito seguem o seed do billing-service e `src/lib/plans.ts`.
 * A página de Open Finance pressupõe `OPEN_FINANCE_ENABLED=true` em produção; se a
 * funcionalidade for desligada, a página sai daqui junto.
 */

export type FeatureSlug =
  | "controle-de-gastos"
  | "orcamento-pessoal"
  | "importacao-de-extratos"
  | "open-finance"
  | "metas-financeiras"
  | "controle-de-investimentos"
  | "categorizacao-com-ia";

export interface FeatureSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface FeaturePageContent {
  slug: FeatureSlug;
  /** Nome curto, usado em links, breadcrumb e rodapé. */
  name: string;
  /** `<title>`: até 60 caracteres. */
  title: string;
  /** Meta description: entre 120 e 160 caracteres. */
  description: string;
  eyebrow: string;
  h1: string;
  intro: string[];
  /** Em qual plano a funcionalidade está. */
  availability: string;
  sections: FeatureSection[];
  steps: { title: string; text: string }[];
  faq: FaqItem[];
  related: FeatureSlug[];
  /** Data (ISO) da última revisão do texto; vai para o `lastmod` do sitemap. */
  updatedAt: string;
}

export const FEATURE_PAGES: FeaturePageContent[] = [
  {
    slug: "controle-de-gastos",
    name: "Controle de gastos",
    title: "Controle de gastos pessoais online e grátis | FinWise",
    description:
      "Registre receitas e despesas, filtre por categoria e conta e veja o saldo do mês num painel claro. Controle de gastos pessoais grátis, sem planilha.",
    eyebrow: "Controle de gastos",
    h1: "Controle de gastos pessoais sem planilha",
    intro: [
      "Saber para onde o dinheiro vai é o primeiro passo para sobrar no fim do mês. O FinWise junta receitas e despesas num só lugar e mostra o saldo, a evolução mês a mês e as categorias que mais pesam no seu orçamento.",
      "Você registra os lançamentos em poucos segundos, organiza por categoria e conta e encontra qualquer gasto com filtros e busca. Nada de fórmulas quebradas ou abas espalhadas.",
    ],
    availability:
      "Disponível no plano gratuito, com até 50 transações por mês. Os planos Pro e Família liberam transações ilimitadas.",
    sections: [
      {
        heading: "Todas as suas despesas em um painel",
        paragraphs: [
          "O dashboard consolida receitas, despesas e saldo do período e compara com os meses anteriores. Assim você percebe rápido se um mês saiu do padrão e qual categoria puxou a diferença.",
        ],
        bullets: [
          "Saldo do mês e comparativo com os meses anteriores.",
          "Despesas agrupadas por categoria e subcategoria.",
          "Contas separadas: conta corrente, cartão, carteira e outras que você cadastrar.",
        ],
      },
      {
        heading: "Encontre qualquer lançamento",
        paragraphs: [
          "Na tela de transações você navega por mês e combina filtros por tipo (receita ou despesa), categoria, subcategoria e conta, além de buscar pela descrição. O resumo no topo acompanha os filtros, então dá para responder perguntas como “quanto gastei com mercado neste mês?” em um clique.",
        ],
      },
      {
        heading: "Menos digitação com Open Finance, importação e IA",
        paragraphs: [
          "Se preferir não lançar tudo à mão, os planos pagos conectam suas contas e cartões pelo Open Finance, com o seu consentimento, ou importam extratos em PDF, CSV ou TXT. Os lançamentos chegam com categoria sugerida e você mantém o controle sobre o que entra.",
        ],
      },
    ],
    steps: [
      { title: "Crie sua conta grátis", text: "Cadastro em menos de um minuto, sem cartão de crédito." },
      { title: "Cadastre suas contas", text: "Informe onde o seu dinheiro fica: banco, cartão ou carteira." },
      { title: "Registre os gastos", text: "Lance cada despesa com valor, data e categoria, ou importe o extrato." },
      { title: "Acompanhe o painel", text: "Veja o saldo do mês e as categorias que mais consomem a sua renda." },
    ],
    faq: [
      {
        question: "O controle de gastos do FinWise é gratuito?",
        answer:
          "Sim. O plano gratuito não expira e inclui o dashboard financeiro e até 50 transações por mês. Para lançar mais do que isso, os planos Pro e Família liberam transações ilimitadas.",
      },
      {
        question: "Preciso conectar minha conta bancária?",
        answer:
          "Não. Você pode lançar os gastos manualmente. Nos planos pagos, também pode conectar o banco pelo Open Finance, com o seu consentimento, ou importar o extrato em PDF, CSV ou TXT.",
      },
      {
        question: "Consigo usar o FinWise pelo celular?",
        answer:
          "Sim. O FinWise é um aplicativo web responsivo e funciona no navegador do celular ou do computador. Ainda não há aplicativo nativo nas lojas.",
      },
    ],
    related: ["open-finance", "orcamento-pessoal", "categorizacao-com-ia"],
    updatedAt: "2026-11-13",
  },
  {
    slug: "orcamento-pessoal",
    name: "Orçamento pessoal",
    title: "Orçamento pessoal mensal por categoria | FinWise",
    description:
      "Defina um limite mensal por categoria e acompanhe quanto já usou. O FinWise destaca o orçamento que chega a 80% e avisa por e-mail quando ele estoura.",
    eyebrow: "Orçamento pessoal",
    h1: "Orçamento pessoal mensal que você consegue cumprir",
    intro: [
      "Um orçamento funciona quando você enxerga, durante o mês, quanto ainda pode gastar. No FinWise você define um limite mensal para cada categoria e acompanha o consumo à medida que os lançamentos entram.",
      "Em vez de descobrir no fim do mês que passou do ponto, você vê a barra de cada orçamento subir e recebe o sinal de atenção antes de estourar.",
    ],
    availability:
      "Disponível no plano gratuito com até 3 orçamentos ativos. Os planos Pro e Família liberam orçamentos ilimitados.",
    sections: [
      {
        heading: "Limites por categoria, atualizados sozinhos",
        paragraphs: [
          "Cada orçamento é ligado a uma categoria, como mercado, transporte ou lazer. O valor gasto vem das transações daquela categoria no mês, sem conta manual.",
        ],
        bullets: [
          "Limite mensal em reais para cada categoria.",
          "Percentual usado e valor restante sempre à vista.",
          "Resumo que mostra se todos os orçamentos estão dentro do limite.",
        ],
      },
      {
        heading: "Alertas antes de estourar",
        paragraphs: [
          "Quando o gasto de uma categoria chega a 80% do limite, o orçamento passa para o estado de atenção. Ao passar de 100%, ele aparece como estourado. Assim você sabe exatamente onde segurar até o fim do mês.",
        ],
      },
      {
        heading: "Como montar um orçamento pessoal",
        paragraphs: [
          "Comece pelas despesas fixas (moradia, contas, transporte) e reserve uma parte da renda para poupança antes de definir os gastos variáveis. Uma referência conhecida é a regra 50-30-20: 50% para necessidades, 30% para desejos e 20% para objetivos financeiros. Nos planos pagos, o FinWise calcula essa divisão a partir das suas transações, e você pode trocar os percentuais pelos que fazem sentido para você, como 60-20-20 ou 70-20-10.",
        ],
      },
    ],
    steps: [
      { title: "Escolha as categorias", text: "Comece pelas que mais pesam: mercado, moradia, transporte, lazer." },
      { title: "Defina o limite mensal", text: "Use a média dos últimos meses como ponto de partida." },
      { title: "Lance os gastos", text: "Cada transação da categoria consome o orçamento automaticamente." },
      { title: "Ajuste no mês seguinte", text: "Reveja os limites que estouraram ou que ficaram folgados." },
    ],
    faq: [
      {
        question: "Quantos orçamentos posso criar de graça?",
        answer:
          "O plano gratuito permite até 3 orçamentos ativos. Nos planos Pro e Família os orçamentos são ilimitados.",
      },
      {
        question: "O orçamento reinicia todo mês?",
        answer:
          "Sim. O limite é mensal: a cada mês o consumo é calculado a partir das transações daquele período.",
      },
      {
        question: "Posso dividir o orçamento com a família?",
        answer:
          "Sim, no plano Família. Você convida até 3 pessoas (são 4 membros com você) e acompanha orçamentos compartilhados com a visão de cada pessoa.",
      },
    ],
    related: ["controle-de-gastos", "metas-financeiras", "categorizacao-com-ia"],
    updatedAt: "2026-11-13",
  },
  {
    slug: "importacao-de-extratos",
    name: "Importação de extratos",
    title: "Importar extrato bancário em PDF ou CSV | FinWise",
    description:
      "Envie o extrato ou a fatura do cartão em PDF, CSV ou TXT e revise os lançamentos antes de confirmar. A IA sugere a categoria de cada gasto.",
    eyebrow: "Importação de extratos",
    h1: "Importe o extrato do banco em PDF, CSV ou TXT",
    intro: [
      "Lançar gasto por gasto toma tempo e é fácil esquecer algum. Com a importação do FinWise você envia o arquivo que o banco já te dá e os lançamentos chegam prontos para revisão.",
      "Nada entra direto nas suas contas: os lançamentos importados ficam numa caixa de revisão, onde você confere valores, datas e categorias antes de confirmar em lote.",
    ],
    availability: "Disponível nos planos Pro e Família.",
    sections: [
      {
        heading: "Formatos aceitos",
        paragraphs: [
          "O FinWise lê extratos e faturas de cartão em PDF, além de arquivos CSV e TXT. O CSV funciona com qualquer instituição que exporte nesse formato, e o leitor de PDF é compatível com os principais bancos brasileiros, como Itaú, Bradesco, Nubank, Inter, Santander e Caixa.",
        ],
        bullets: ["PDF de extrato ou de fatura de cartão.", "CSV exportado pelo banco.", "TXT com os lançamentos."],
      },
      {
        heading: "Revisão antes de confirmar",
        paragraphs: [
          "Depois do envio, cada lançamento aparece na caixa de importação com a categoria sugerida pela IA. Você corrige o que precisar e confirma tudo de uma vez. Assim o histórico continua confiável, mesmo quando o arquivo traz algo inesperado.",
        ],
      },
      {
        heading: "Categorização automática",
        paragraphs: [
          "A inteligência artificial lê a descrição de cada lançamento e sugere a categoria mais provável. Quanto mais você usa, menos ajustes precisa fazer na revisão.",
        ],
      },
    ],
    steps: [
      { title: "Exporte o arquivo no banco", text: "Baixe o extrato ou a fatura em PDF, CSV ou TXT pelo app ou site do banco." },
      { title: "Envie para o FinWise", text: "Na tela de importação, escolha o arquivo e a conta de destino." },
      { title: "Revise os lançamentos", text: "Confira valores, datas e as categorias sugeridas pela IA." },
      { title: "Confirme em lote", text: "Os lançamentos entram nas suas transações e no painel." },
    ],
    faq: [
      {
        question: "Quais bancos são compatíveis com a importação?",
        answer:
          "O leitor de PDF funciona com os principais bancos brasileiros, como Itaú, Bradesco, Nubank, Inter, Santander e Caixa. O formato CSV funciona com qualquer instituição que exporte nesse formato.",
      },
      {
        question: "A importação está no plano gratuito?",
        answer: "Em parte. O plano gratuito importa arquivos CSV, sem IA (você escolhe as categorias na revisão). PDF, TXT e a categorização por IA fazem parte dos planos Pro e Família.",
      },
      {
        question: "Os lançamentos entram sem eu conferir?",
        answer:
          "Não. Tudo passa pela caixa de revisão, onde você ajusta o que precisar antes de confirmar.",
      },
    ],
    related: ["open-finance", "categorizacao-com-ia", "controle-de-gastos"],
    updatedAt: "2026-11-13",
  },
  {
    slug: "open-finance",
    name: "Open Finance",
    title: "Open Finance: conecte suas contas e cartões | FinWise",
    description:
      "Conecte contas, cartões, investimentos e empréstimos pelo Open Finance, com seu consentimento. Os lançamentos chegam sozinhos e já categorizados.",
    eyebrow: "Open Finance",
    h1: "Conecte seu banco pelo Open Finance e pare de digitar lançamentos",
    intro: [
      "Com o Open Finance, o FinWise busca os dados direto no seu banco, com a sua autorização. Contas, cartões de crédito, investimentos e empréstimos aparecem no painel sem você digitar nem importar arquivo.",
      "A conexão só acontece quando você autoriza no app do banco, e você pode desconectar e revogar o acesso a qualquer momento.",
    ],
    availability:
      "Disponível nos planos Pro (até 3 conexões) e Família (até 8 conexões). No período de teste, 1 conexão.",
    sections: [
      {
        heading: "O que chega pela conexão",
        paragraphs: [
          "Depois de conectar, o FinWise traz o que o banco compartilha pelo Open Finance e mantém tudo atualizado.",
        ],
        bullets: [
          "Contas e saldos, com as transações já categorizadas.",
          "Cartões de crédito, com faturas fechadas e limite.",
          "Investimentos, que entram na sua carteira.",
          "Empréstimos e financiamentos, com as parcelas comprometidas.",
        ],
      },
      {
        heading: "Atualização automática, com você no controle",
        paragraphs: [
          "Os dados são atualizados automaticamente uma vez por dia. Se quiser algo mais recente, use o botão Atualizar da conexão, disponível uma vez por hora. A sincronização nunca desfaz o que você ajustou: a categoria que você corrigiu continua como você deixou.",
          "Transferências entre as suas próprias contas ficam fora dos totais de receitas e despesas, para não contar o mesmo dinheiro duas vezes.",
        ],
      },
      {
        heading: "Consentimento e privacidade",
        paragraphs: [
          "Você escolhe o banco e autoriza o compartilhamento no próprio app da instituição. Para desconectar, decida se quer manter o histórico (os dados viram lançamentos manuais, que você pode editar) ou apagar tudo. Retirar o consentimento de Open Finance nas configurações de privacidade revoga todas as conexões.",
          "Guardamos só o necessário para as suas finanças: dados de terceiros que aparecem nos lançamentos, como o documento de quem recebeu um pagamento, não são armazenados.",
        ],
      },
    ],
    steps: [
      { title: "Escolha o banco", text: "Na tela de contas, toque em Conectar banco e procure a sua instituição." },
      { title: "Autorize no app do banco", text: "Confirme o compartilhamento no ambiente do próprio banco." },
      { title: "Aguarde a primeira carga", text: "Contas, cartões e lançamentos aparecem em alguns minutos." },
      { title: "Acompanhe sem digitar", text: "O painel se atualiza sozinho todos os dias." },
    ],
    faq: [
      {
        question: "O Open Finance está no plano gratuito?",
        answer:
          "Não. A conexão com bancos faz parte dos planos Pro (até 3 conexões) e Família (até 8 conexões). No período de teste é possível conectar 1 banco.",
      },
      {
        question: "Posso desconectar o banco quando quiser?",
        answer:
          "Sim. Você desconecta direto no FinWise e escolhe entre manter o histórico como lançamentos manuais ou apagar os dados daquela conexão.",
      },
      {
        question: "Com que frequência os dados são atualizados?",
        answer:
          "Automaticamente uma vez por dia. Você também pode pedir uma atualização pelo botão Atualizar, uma vez por hora por conexão.",
      },
    ],
    related: ["controle-de-gastos", "categorizacao-com-ia", "controle-de-investimentos"],
    updatedAt: "2026-11-13",
  },
  {
    slug: "metas-financeiras",
    name: "Metas financeiras",
    title: "Metas financeiras: planeje e acompanhe | FinWise",
    description:
      "Crie metas financeiras com valor e prazo, registre cada aporte e acompanhe quanto falta para a reserva de emergência, a viagem ou a casa própria.",
    eyebrow: "Metas financeiras",
    h1: "Metas financeiras com valor, prazo e progresso",
    intro: [
      "Juntar dinheiro fica mais fácil quando o objetivo tem nome, valor e data. No FinWise você cria metas como reserva de emergência, viagem ou entrada do apartamento e acompanha o progresso a cada aporte.",
      "Cada meta mostra quanto já foi guardado, quanto falta e o prazo que você definiu, para você saber se está no ritmo certo.",
    ],
    availability:
      "Disponível no plano gratuito com até 2 metas ativas. Os planos Pro e Família liberam metas ilimitadas.",
    sections: [
      {
        heading: "Do objetivo ao plano",
        paragraphs: [
          "Defina o nome, o valor-alvo e, se quiser, um prazo. A partir daí, cada aporte registrado atualiza o progresso da meta.",
        ],
        bullets: [
          "Valor-alvo e prazo opcional.",
          "Registro de aportes com valor e data.",
          "Arquive metas concluídas sem perder o histórico.",
        ],
      },
      {
        heading: "Ideias de metas para começar",
        paragraphs: [
          "Uma reserva de emergência costuma ser a primeira meta: a referência mais comum é guardar de três a seis meses do seu custo de vida. Depois dela, vale separar metas para objetivos de médio prazo, como uma viagem, a troca do carro ou a entrada de um imóvel.",
        ],
      },
      {
        heading: "Metas e orçamento trabalham juntos",
        paragraphs: [
          "O dinheiro da meta sai do que sobra no orçamento. Ao combinar limites por categoria com metas de poupança, você transforma a sobra do mês em progresso visível.",
        ],
      },
    ],
    steps: [
      { title: "Dê um nome à meta", text: "Reserva de emergência, viagem, entrada do apartamento." },
      { title: "Defina valor e prazo", text: "O prazo é opcional, mas ajuda a medir o ritmo." },
      { title: "Registre os aportes", text: "Cada valor guardado atualiza o progresso." },
      { title: "Conclua e arquive", text: "Metas atingidas saem da lista ativa e o histórico fica guardado." },
    ],
    faq: [
      {
        question: "Quantas metas posso ter no plano gratuito?",
        answer: "Até 2 metas ativas. Nos planos Pro e Família as metas são ilimitadas.",
      },
      {
        question: "O FinWise guarda o dinheiro das metas?",
        answer:
          "Não. O FinWise organiza e acompanha as suas metas; o dinheiro continua na conta ou no investimento que você escolher.",
      },
      {
        question: "Posso reativar uma meta arquivada?",
        answer: "Sim. Metas arquivadas podem ser reativadas a qualquer momento, com os aportes preservados.",
      },
    ],
    related: ["orcamento-pessoal", "controle-de-investimentos", "controle-de-gastos"],
    updatedAt: "2026-11-13",
  },
  {
    slug: "controle-de-investimentos",
    name: "Controle de investimentos",
    title: "Controle de investimentos e carteira | FinWise",
    description:
      "Acompanhe sua carteira de investimentos em um só lugar: total investido, valor atual, rendimento e alocação por tipo e por instituição.",
    eyebrow: "Controle de investimentos",
    h1: "Controle de investimentos com a carteira toda em um só lugar",
    intro: [
      "Quem investe em mais de uma corretora ou banco costuma perder a visão do todo. O FinWise reúne seus investimentos numa carteira única e mostra quanto você aplicou, quanto vale hoje e quanto rendeu.",
      "A alocação por tipo e por instituição ajuda a ver se a carteira está concentrada demais e se combina com os seus objetivos.",
    ],
    availability: "Disponível nos planos Pro e Família, junto com o controle de financiamentos.",
    sections: [
      {
        heading: "O resumo da sua carteira",
        paragraphs: [
          "No topo, o valor atual da carteira, o total investido e o rendimento acumulado. Abaixo, gráficos de alocação mostram a distribuição do patrimônio.",
        ],
        bullets: [
          "Valor atual, total investido e rendimento.",
          "Alocação por tipo de investimento.",
          "Alocação por instituição financeira.",
          "Aportes, resgates e rendimentos registrados, com histórico para desfazer um lançamento errado.",
        ],
      },
      {
        heading: "Investimentos e dívidas no mesmo lugar",
        paragraphs: [
          "No mesmo plano você acompanha financiamentos e empréstimos: parcelas, saldo devedor e a evolução de cada contrato. Assim o painel mostra o patrimônio líquido de verdade, descontando o que ainda está em aberto.",
        ],
      },
      {
        heading: "Diversificação com clareza",
        paragraphs: [
          "Ver a carteira por tipo e por instituição deixa evidente quando boa parte do dinheiro está num único produto ou banco. É uma leitura simples para revisar a estratégia com calma, sem depender de várias telas diferentes.",
        ],
      },
    ],
    steps: [
      { title: "Cadastre cada aplicação", text: "Informe tipo, instituição e valor investido." },
      { title: "Atualize o valor atual", text: "O rendimento é calculado a partir do que você investiu." },
      { title: "Analise a alocação", text: "Veja a distribuição por tipo e por instituição." },
      { title: "Inclua as dívidas", text: "Cadastre financiamentos para ver o patrimônio líquido completo." },
    ],
    faq: [
      {
        question: "O controle de investimentos está no plano gratuito?",
        answer: "Não. Investimentos e financiamentos fazem parte dos planos Pro e Família.",
      },
      {
        question: "O FinWise faz recomendação de investimentos?",
        answer:
          "Não. O FinWise organiza e mostra a sua carteira; ele não recomenda produtos nem faz operações financeiras.",
      },
      {
        question: "Posso acompanhar financiamentos junto?",
        answer:
          "Sim. Nos mesmos planos você cadastra financiamentos e empréstimos e acompanha parcelas e saldo devedor.",
      },
    ],
    related: ["open-finance", "metas-financeiras", "controle-de-gastos"],
    updatedAt: "2026-11-13",
  },
  {
    slug: "categorizacao-com-ia",
    name: "Categorização com IA",
    title: "Categorização automática de gastos com IA | FinWise",
    description:
      "A IA do FinWise categoriza seus gastos, detecta assinaturas recorrentes e mostra a divisão da sua renda (50-30-20 ou a sua), com insights para economizar.",
    eyebrow: "Inteligência artificial",
    h1: "Categorização de gastos com inteligência artificial",
    intro: [
      "Categorizar cada gasto é a parte mais chata do controle financeiro e a que mais faz as pessoas desistirem. No FinWise, a inteligência artificial lê a descrição de cada lançamento e sugere a categoria certa.",
      "Com os gastos organizados, a IA vai além: aponta assinaturas recorrentes, mostra como a sua renda se divide entre necessidades, desejos e objetivos e destaca o que mudou em relação ao mês anterior.",
    ],
    availability: "Disponível nos planos Pro e Família.",
    sections: [
      {
        heading: "Categorias sugeridas automaticamente",
        paragraphs: [
          "Ao importar um extrato ou receber lançamentos pelo Open Finance, cada transação chega com uma categoria sugerida. Você só ajusta o que estiver diferente do seu jeito de organizar.",
        ],
      },
      {
        heading: "Insights que apontam onde agir",
        paragraphs: ["Quando você pede, a IA lê seus lançamentos e resume o que merece atenção."],
        bullets: [
          "Detecção de assinaturas e cobranças recorrentes, como streaming, apps e academia.",
          "Divisão da renda entre essencial, estilo de vida e futuro, no 50-30-20 ou nos percentuais que você escolher.",
          "Variação de gastos em relação ao mês anterior.",
          "Destaque para os orçamentos que passaram de 80% do limite.",
        ],
      },
      {
        heading: "Seus dados, sob o seu controle",
        paragraphs: [
          "O uso de IA depende do seu consentimento, que pode ser revisto nas configurações de privacidade. Você também pode exportar ou excluir seus dados a qualquer momento, conforme a LGPD.",
        ],
      },
    ],
    steps: [
      { title: "Importe ou lance os gastos", text: "A IA trabalha sobre as suas transações." },
      { title: "Revise as sugestões", text: "Ajuste as categorias que quiser antes de confirmar." },
      { title: "Leia os insights", text: "Veja assinaturas, a divisão da renda e as variações do mês." },
      { title: "Ajuste o orçamento", text: "Use o que a IA encontrou para definir limites mais realistas." },
    ],
    faq: [
      {
        question: "A IA do FinWise está no plano gratuito?",
        answer: "Não. Categorização e insights com IA fazem parte dos planos Pro e Família.",
      },
      {
        question: "Posso corrigir a categoria sugerida?",
        answer: "Sim. A sugestão é um ponto de partida; você revisa e altera qualquer categoria.",
      },
      {
        question: "O que é a regra 50-30-20?",
        answer:
          "É uma referência de orçamento que destina 50% da renda a necessidades, 30% a desejos e 20% a objetivos financeiros, como poupança e investimentos. O FinWise calcula a sua divisão a partir das transações, e você pode usar outros percentuais, como 60-20-20.",
      },
    ],
    related: ["open-finance", "importacao-de-extratos", "controle-de-gastos"],
    updatedAt: "2026-11-13",
  },
];

export function getFeaturePage(slug: string | undefined): FeaturePageContent | undefined {
  return FEATURE_PAGES.find((page) => page.slug === slug);
}

export function featurePath(slug: FeatureSlug): string {
  return `/funcionalidades/${slug}`;
}
