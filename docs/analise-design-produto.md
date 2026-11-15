# Análise de design de produto

Data: 2026-11-14

Escopo: `finwise-hub` (todas as páginas, hooks, landing e planos), seed de planos e gates de
plano no `billing-service`, `core-finance-service`, `wealth-service` e `ai-service`, schema de
dados do `core-finance-service` e `RELATORIO_NEGOCIO_PRODUTO.md`. Feita por leitura de código,
sem uso da aplicação rodando.

Resumo: a base funcional é ampla, mas o produto **promete mais do que entrega**, o **plano
gratuito leva o usuário a becos sem saída** e faltam três conceitos básicos de finanças
pessoais no Brasil (transferência entre contas, lançamento recorrente e parcelamento manual).

Legenda: **[resolvido]** = corrigido em 2026-11-14 (ondas 1 a 3, ver final do arquivo).

## Achados

### A. Promessa x realidade (quebra de confiança)

| # | O que o produto diz | O que o código faz |
|---|---|---|
| A1 **[resolvido: texto]** | Landing: "Receba análises **semanais** sem precisar configurar nada" (`AISection.tsx`) | Não existe agendador de insights no `ai-service`. O insight só nasce quando o usuário clica em "Gerar agora" no painel. |
| A2 **[resolvido: texto]** | Landing: "Seja avisado quando estiver **se aproximando** do limite" | `budget-alert.service.ts` só avisa quando o limite **já estourou**, e só por e-mail. |
| A3 **[resolvido]** | Configurações > Notificações oferece SMS e WhatsApp, com campo de telefone | Só e-mail existe; os outros canais lançam `ChannelNotConfiguredError`. O usuário liga o WhatsApp e nunca recebe nada. |
| A4 **[resolvido: texto]** | Plano Família: "Relatórios por membro", "Suporte prioritário" | Não há tela de relatório por membro (só o seletor de escopo) nem canal de suporte algum no produto. |
| A5 | "Exporte tudo o que o FinWise guarda" / "exclua a sua conta" (landing, FAQ) | O export só traz dados do `auth-service` (`pendingFederatedDomains` lista core-finance, wealth e ai como pendentes). A exclusão marca `purgeScheduledAt`, mas não há worker que apague. |
| A6 | Termos, Privacidade e aba Privacidade | Contêm `[REVISAR COM JURÍDICO]` visível ao usuário (razão social, CNPJ, foro, e-mail de suporte). |
| A7 **[resolvido: texto]** | "Comece em três passos": criar conta grátis → **importar extrato** → analisar | Os passos 2 e 3 (importação, IA, análise) são pagos. Quem segue a landing no plano gratuito trava no passo 2. |
| A8 **[resolvido]** | Trial de 7 dias do Pro existe no `billing-service` | Nenhuma tela inicia o trial; o `PlanTab` só mostra os dias restantes. O melhor argumento de conversão está inacessível. |
| A9 | Página de SEO de Open Finance + bloco "Open Finance com o seu consentimento" | A feature está atrás de `OPEN_FINANCE_ENABLED` (desligada, sem contrato com a Pluggy). |

### B. Plano gratuito e conversão

- **[resolvido]** **B1. Limite atingido vira erro genérico.** Ao bater 50 transações, 3 orçamentos, 2 contas
  ou 2 metas, a API responde 402, mas `Transactions`, `Budgets`, `Accounts` e `Goals` mostram
  só "Erro ao salvar…". O usuário não sabe que é limite de plano nem como resolver.
  `UpgradeRequiredCard` e `isUpgradeRequiredError` já existem, mas só são usados em
  Análise, Investimentos, Financiamentos e Open Finance.
- **B2. Sem medidor de uso.** Em lugar nenhum aparece "32 de 50 transações este mês".
- **[resolvido]** **B3. Limites escondidos.** 2 contas e 2 metas no gratuito não aparecem na tabela de preços.
- **[resolvido]** **B4. Telas pagas parecem liberadas.** "Importar" mostra o fluxo completo para o gratuito
  e só falha depois do upload. No painel, "Insights > Gerar agora" falha em silêncio
  (`useGenerateAIInsights` não trata erro e `useAIInsights` engole o erro com `catch(() => [])`).
- **[resolvido]** **B5. Intenção de plano se perde.** Os três botões da tabela de preços ("Assinar Pro",
  "Assinar Família") levam ao mesmo `/auth?tab=register`; depois do cadastro o usuário cai
  no gratuito e precisa achar Configurações > Plano por conta própria.
- **B6. Gratuito é digitação manual pura.** Sem importação e sem IA, o gratuito não mostra o
  diferencial do produto. Vale liberar uma amostra (ex.: 1 importação por mês) ou o trial.
- **[resolvido]** **B7. Downgrade sem regra.** Ao cancelar, investimentos e financiamentos ficam trancados
  (nem leitura), e o patrimônio líquido do painel muda de composição. Não há tela explicando
  o que acontece com dados acima do limite.

### C. Modelo de finanças incompleto

- **[resolvido]** **C1. Não existe transferência.** `TransactionType` só tem `income` e `expense`. Mover
  dinheiro entre contas ou pagar a fatura do cartão conta como gasto e como receita. O
  paliativo ("Não contar nos totais") só aparece na edição, não na criação.
- **[resolvido]** **C2. Não existe recorrência.** Aluguel, salário e assinaturas precisam ser digitados todo
  mês. O sistema detecta assinaturas, mas não lança nada sozinho.
- **[resolvido]** **C3. Parcelamento só via Open Finance.** `installmentNumber`/`installmentsTotal` existem
  no schema, mas o formulário manual não permite lançar "10x".
- **[resolvido]** **C4. Orçamento mensal tem defeito de modelo.** O onboarding diz "vale para todos os meses
  até você mudar", mas o orçamento é gravado com mês/ano da criação
  (`budget.service.ts`, chave `userId_categoryId_month_year`). Consequências:
  - o e-mail de orçamento estourado só dispara no mês em que o orçamento foi criado;
  - editar o limite num mês seguinte cria uma segunda linha: card duplicado para a mesma categoria;
  - no gratuito, essa edição conta como orçamento novo e bate no limite de 3 ("Erro ao atualizar");
  - não há histórico: não dá para ver como foi o mês passado.
- **[resolvido]** **C5. Valores digitados errado.** `"1.250,50"` vira `1,25` em Transações, Orçamentos, Contas,
  Metas, Investimentos e Financiamentos (`replace(',', '.')`). `parseCurrencyInput` em
  `src/lib/utils.ts` já resolve, mas só o onboarding usa.
- **[resolvido]** **C6. Painel sem período.** A Visão geral é sempre o mês atual; não há seletor de mês nem
  comparação com o mês anterior (a landing promete "comparativos mês a mês").
- **C7. Financiamento não pode ser editado** (só criar, pagar parcela e excluir).
  Investimento exige atualizar "valor atual" à mão, sem lembrete.
- **C8. Aporte em meta não vira transação** nem move saldo de conta: o número da meta e o
  saldo real andam separados.

### D. Cadastro, conta e retenção

- **D1. Sem verificação de e-mail.** Dá para cadastrar com o e-mail de outra pessoa; convites
  de família e alertas vão para um endereço não confirmado.
- **D2. Cadastro mínimo demais.** Sem nome (o avatar usa as 2 primeiras letras do e-mail), sem
  confirmar senha, sem mostrar/ocultar senha, sem login social, sem 2FA — num app de finanças.
- **[resolvido]** **D3. Regra de senha inconsistente.** Cadastro diz 8 caracteres; "Alterar senha" diz
  "Mínimo 6" e o backend exige 8.
- **D4. Sem notificações dentro do app.** Tudo depende de e-mail. Não há sino, resumo
  semanal/mensal, nem lembrete para quem parou de lançar.
- **D5. Sem suporte.** Nenhum "Ajuda", "Fale conosco" ou central de dúvidas no app logado; o
  admin-hub também não tem módulo de atendimento.
- **D6. Mobile.** FAQ assume uso no celular, mas Transações é uma tabela de 6 colunas com
  rolagem horizontal e 6 filtros em linha. Lançar um gasto na rua pede botão rápido e lista em cartões.
- **D7. Sem exportar transações** (CSV/Excel) e sem importar OFX, o formato que todo banco brasileiro oferece.
- **[resolvido em parte]** **D8. Detalhes.** Mês em inglês no gráfico vazio (`Feb`, `Apr`, `May` em `useDashboard.ts`);
  "Resultado do mês" aparece duas vezes no painel do gratuito; Configurações tem 8 abas, com
  "Aparência" e "Personalização" separadas.

### E. Operação (admin)

- Painel admin sem métricas de negócio (MRR, churn, ativação, conversão de trial).
- Sem visão de funil: não dá para saber onde os usuários gratuitos travam (ver B1).

---

## Prioridade recomendada

**Onda 1 — parar de quebrar confiança (pequeno, alto retorno)**
A3, A6, D3, D8, C5, B1, B2, B4, A1/A2/A4/A7 (ajustar o texto à realidade).

**Onda 2 — conversão**
A8 (botão de trial), B5 (levar o plano escolhido até o checkout), B3, B6, B7.

**Onda 3 — modelo de finanças**
C4 (orçamento recorrente de verdade), C1 (transferência), C2 (recorrência), C3, C6.

**Onda 4 — retenção e lançamento público**
D1, D4, D5, A5 (LGPD: bloqueador de lançamento), D6, D7, E.

---

## Entrega de 2026-11-14 (Onda 1)

- Valores em reais: os formulários de Transações, Orçamentos, Contas, Metas, Investimentos e
  Financiamentos usam `parseCurrencyInput` (`"1.250,50"` passa a valer 1250,50, não 1,25).
- Limite de plano: um 402 ao criar ou editar transação, orçamento, conta ou meta mostra
  "Limite do plano atingido", com a quantidade do plano e o botão "Ver planos"
  (`describePlanLimit` em `src/lib/plan-gate.ts`, `src/hooks/usePlanLimitToast.tsx`). Na
  importação em lote o aviso diz quantas transações ainda restam.
- Telas pagas: Importar e o card de Insights mostram o convite de upgrade logo na entrada para
  quem não tem a feature (`hasPlanFeature`); erro ao gerar insights agora aparece.
- Notificações: só o e-mail tem interruptor; SMS, WhatsApp e Push aparecem como "Em breve"; o
  campo de telefone saiu. Os valores já gravados nesses canais são preservados.
- Textos: landing, páginas de funcionalidade e planos (frontend e seed do billing) não prometem
  mais análise semanal, aviso antes de estourar, relatórios por membro nem suporte prioritário; o
  "Comece em três passos" diz o que é pago; o gratuito lista os limites de contas e metas.
- Detalhes: senha nova exige 8 caracteres com letra e número (igual ao backend); gráfico vazio
  com meses em pt-BR; "Resultado do mês" sem duplicata no painel do gratuito; ano de referência da
  importação deixou de ser a lista fixa 2024–2026.

## Entrega de 2026-11-14 (Onda 2: conversão)

- **A8, teste grátis:** botão "Testar o Pro grátis por 7 dias" na aba Plano, nos cards e em todo
  convite de upgrade (PR #69), mais o lembrete antes do fim: e-mail até 48h antes, com job de hora em
  hora no `billing-service`, e faixa no topo do app nos dois últimos dias (PR #70).
- **B5, plano escolhido:** "Assinar Pro" e "Assinar Família" na landing levam `?plan=pro|family` pelo
  cadastro e pelo login; a pessoa cai em Configurações > Plano, com o plano em destaque, o teste grátis
  e "Assinar". O parâmetro só aceita `pro` e `family` (`lib/plan-intent.ts`) e nunca decide para onde o
  navegador vai.
- **B7, regras do downgrade:** "Selecionar Gratuito" derrubava o plano pago na hora e cancelava no
  gateway sem pedir confirmação, enquanto "Cancelar assinatura" prometia acesso até o fim do período.
  Agora há um diálogo único que diz o que continua (nada é apagado) e o que muda (limites do Gratuito,
  Investimentos e Financiamentos ocultos, importação e IA indisponíveis, membros do Família perdem o
  plano, teste grátis encerrado não volta). Quem paga pelo gateway sai ao fim do período; quem está
  em teste ou sem cobrança sai na hora.

**B6 (amostra de importação no Gratuito)** ficou de fora: muda a política de preços e precisa de
decisão de produto (ex.: 1 importação por mês, ou só durante o teste).

## Entrega de 2026-11-14 (Onda 3: modelo de finanças)

- **C4, orçamento que vale até mudar:** cada linha de `budgets` passou a ser uma *versão* que vale do
  seu mês em diante, até aparecer uma mais nova (`effective-budgets.ts`). Corrige quatro defeitos de
  uma vez: o orçamento criado em setembro sumia da análise em novembro, o e-mail de estouro só
  disparava no mês de criação, editar o limite num mês novo gerava card duplicado, e essa edição
  contava como orçamento novo e batia no limite do plano. Excluir encerra a partir do mês atual e
  preserva o histórico (`budgets.active`). A visibilidade da família é aplicada **depois** de escolher a
  versão, para uma versão antiga compartilhada não reaparecer.
- **C1, transferência entre contas:** `POST /transactions/transfers` cria duas pontas ligadas por
  `transfer_group_id`, ambas fora dos totais (relatórios, orçamentos e regra 50-30-20 já respeitavam
  `excludedFromTotals`), e o saldo das contas se ajusta sozinho. Excluir uma ponta exclui a outra;
  editar responde 409; conta conectada ao banco é recusada (o saldo vem do banco); não consome o limite
  de transações do plano. Na tela: botão "Transferir" e selo "Transferência".
- **C2 e C3, fixos e parcelados:** uma única regra mensal (`recurring_transactions`), com número de
  parcelas opcional. As ocorrências com data até hoje saem na hora (inclusive parcelas que já
  venceram); as futuras, por um job de hora em hora. Nunca lança no futuro. Várias réplicas não
  duplicam (claim por índice esperado + unicidade de (regra, data)). Dia 31 cai no último dia dos
  meses curtos, "hoje" é o de Brasília. Fixo pausa (ao retomar não despeja os meses parados);
  parcelamento não pausa. Na tela: campo "Repetição" em Nova Transação, diálogo "Fixos e parcelas" e
  selo "3/10".
- **C6, painel com período:** `stats` e o fluxo de caixa aceitam mês e ano; o painel ganhou o seletor de
  mês, a comparação de entradas, saídas e resultado com o mês anterior, e orçamentos do mês escolhido.
  Saldos, investimentos e dívidas seguem sendo "hoje" e a tela avisa isso quando o mês não é o atual.
  Efeito colateral corrigido: `stats` não tinha limite superior, então lançamento datado de mês futuro
  entrava nos totais de hoje.

**Decisões de produto tomadas por padrão (vale conferir):** parcela é "valor de cada parcela" (não o
total); lançamento gerado por regra não esbarra no limite de transações do plano, mas conta no
consumo do mês para os lançamentos manuais; transferência não consome o limite; máximo de 50 regras
ativas por usuário, primeira data de 12 meses atrás a 24 à frente, 2 a 60 parcelas.

Seguem em aberto: A5 e a onda 4 (entregues abaixo), A6 (textos jurídicos dependem de razão social,
CNPJ e e-mails reais), A9, B2, B6, C7 (editar financiamento) e C8 (aporte em meta não vira
transação). A cobertura global do
`finwise-hub` era 84,7% statements / 86,8% lines antes da onda 1 e está em 86,7% / 88,6%: a meta de
90% continua sendo débito anterior.

## Entrega de 2026-11-14 (Onda 4: retenção e lançamento público)

- **A5, LGPD de verdade (bloqueador de lançamento):** a exportação só trazia o `auth-service` e o
  "excluir conta" marcava a data de apagamento, mas **nenhum job apagava nada**, nem cancelava a
  assinatura paga (a pessoa seguia sendo cobrada depois de excluir a conta). Agora:
  - cada serviço dono de dados (core-finance, billing, wealth, ai e notification) expõe
    `GET /internal/users/:id/export` e `DELETE /internal/users/:id` (notification usa
    `POST /internal/subject-data/export|purge` com os e-mails/telefone, pois guarda por destinatário);
    só o `auth-service` os chama (JWT interno com allowlist de emissor);
  - a exportação reúne tudo; se **qualquer** serviço falhar, o pedido falha (`failed`, não conta no
    limite de 24h) em vez de entregar um pacote incompleto;
  - excluir a conta **cancela a assinatura primeiro**; se o billing não conseguir, responde 503 e a
    conta **não** é excluída;
  - `PurgeService` + worker horário: depois de `purgeScheduledAt` apaga em todos os serviços e só então
    remove o usuário (cascata do auth) e os arquivos de exportação; falha parcial deixa o usuário e
    tenta de novo na rodada seguinte (as rotas são idempotentes);
  - **faturas e eventos de pagamento ficam retidos** (obrigação fiscal): precisa de confirmação do
    jurídico e de constar na Política de Privacidade.
- **D1, confirmação de e-mail:** `users.email_verified_at` (coluna aditiva), código de 6 dígitos no Redis
  (hash, uso único, 30 min, 5 tentativas, 60 s entre envios e 5 por hora), enviado já no cadastro;
  `POST /auth/email-verification/send|confirm` e `emailVerified` em `/auth/me`. No app, uma faixa
  "Confirme seu e-mail" com diálogo para digitar o código. É **lembrete, não bloqueio**: nada trava por
  não confirmar. Exigir confirmação (para convites de família, por exemplo) fica como próximo passo.
  Contas antigas aparecem como não confirmadas e veem o aviso.
- **D5, Ajuda:** tela `/ajuda` com perguntas sobre o que existe hoje, e cartão "Falar com o suporte"
  (mailto) **só quando `VITE_SUPPORT_EMAIL` está definido** (build arg novo do `finwise-hub`). Um teste
  trava os nomes de telas e botões citados no texto.
- **D7, exportar CSV:** `GET /transactions/export` (BOM UTF-8, `;`, decimal com vírgula, datas
  dd/MM/aaaa, despesa negativa), com os filtros da lista, em todos os planos, teto de 50.000 linhas,
  com proteção contra injeção de fórmula. Os filtros de listagem, resumo e exportação passaram a vir de
  um único helper.
- **D6, mobile:** em telas estreitas a tabela de 6 colunas vira lista de cartões (ações sempre visíveis,
  tocar abre a edição) e o cabeçalho de botões quebra linha.

**Mudanças de implantação:** o `auth-service` agora **exige** `WEALTH_SERVICE_URL`, `AI_SERVICE_URL` e
`NOTIFICATION_SERVICE_URL` (já incluídas em `.env.example`, `docker-compose.yml` e
`docker/docker-compose.prod.yml`), e passa a chamar os outros serviços: **publique os serviços de dados
antes do `auth-service`**. A migration de `email_verified_at` é aditiva.

**Decisões por padrão (vale conferir):** canal de suporte é e-mail (sem chat); e-mail não confirmado
não bloqueia nada; a retenção fiscal de faturas segue a regra geral até o jurídico definir o prazo.

Seguem em aberto: D4 (notificações dentro do app), E (métricas do admin), importação OFX, A6, A9, B2, B6,
C7 e C8.

## Entrega de 2026-11-14 (Onda 5: o que sobrou sem depender de decisão)

- **D2, cadastro:** campo opcional "Como quer ser chamado(a)?" (`displayName` em `POST /auth/register`,
  usado no perfil e no e-mail de boas-vindas; as iniciais do avatar passam a vir do nome), "Confirmar
  senha" (avisa e não cria a conta se diferirem) e botão de olho para ver a senha, no cadastro e no login
  (`PasswordInput`). Login social e 2FA seguem fora: são projetos próprios.
- **B2, medidor de uso:** `GET /usage` (core-finance) devolve transações do mês, orçamentos em vigor,
  contas e metas ativas. A contagem sai de `lib/plan-usage.ts`, o mesmo código que o bloqueio de criação
  passou a usar, então o medidor nunca diz "49 de 50" enquanto a API recusa. Em Configurações > Plano há
  "Seu uso do plano" (barras, aviso a partir de 80% e no limite) e, em Transações, um aviso curto antes do
  "Erro ao salvar". Planos sem limite numérico não mostram nada. O prefixo `/usage` entra em
  `docker/nginx/api-routes.conf`: **publique o gateway junto**.
- **C7, editar financiamento:** o PUT e o hook já existiam; faltava a tela. Agora "Editar" abre o mesmo
  diálogo da criação, preenchido (inclusive a observação). Investimento já era editável.

**Não feito, por depender de algo que não está no código:**
- **A9 (Open Finance nos textos públicos):** a landing e `/funcionalidades/open-finance` falam como se o
  recurso estivesse ligado. A doc (`docs/open-finance.md`) diz que fica desligado até o contrato com a
  Pluggy, mas `docker/docker-compose.prod.yml` assume `OPEN_FINANCE_ENABLED=true` por padrão. Precisa
  confirmar o estado real em produção; se estiver desligado, a página sai do registro e as menções somem
  (ou viram "em breve").
- **C8 (aporte em meta virar transação):** precisa definir se o aporte move saldo de conta e se entra
  nos totais do mês.
- Seguem em aberto: D4, E, OFX, A6, B6.

## Entrega de 2026-11-14 (Onda 6: correções da segunda varredura)

Uma segunda varredura, depois das ondas 4 e 5, achou o que as próprias ondas criaram ou deixaram:

- **Confirmação de e-mail sem código:** o código sai no cadastro e vale 30 minutos; contas antigas
  abriam o diálogo sem ter código nenhum. Agora o diálogo pede um código ao abrir (uma vez por sessão,
  para reabrir não invalidar o anterior).
- **Exportação vencida ficava no disco para sempre:** o job horário de apagamento agora também remove
  os arquivos cujo link venceu (7 dias). A linha do pedido fica, para o limite de 1 por dia.
- **Exclusão de conta:** o diálogo diz o que acontece de fato (assinatura cancelada, apagamento em 30
  dias, retenção legal de cobrança).
- **CSV cortado em silêncio:** acima de 50.000 linhas o servidor avisa (`X-Export-Truncated`) e o app
  mostra "Exportação incompleta". O CORS passou a expor `Content-Disposition` e o novo cabeçalho.
- **Dica de limite** usa o nome do plano da pessoa, não "Gratuito" fixo.
- **Seletor de ano** (Transações e Análise) tinha 2024-2026 fixos; agora é dinâmico. Em janeiro de 2027
  a tela deixaria de oferecer o ano corrente.
- **Mensagens da API** do auth-service em pt-BR com acento ("User already exists." virou "Já existe uma
  conta com este e-mail.").

**Não corrigido, por decisão de produto ou escopo (vale conferir):**
- O limite de transações do plano conta pela **data de criação** do lançamento (como sempre foi), não
  pela data da transação: lançar em novembro algo de outubro consome o limite de novembro. O medidor
  mostra o mesmo número do bloqueio de propósito; mudar a regra é decisão de plano.
- O topo de Transações acumula 4 botões e até 3 avisos (e-mail, fim do teste, limite).
- Cadastro envia dois e-mails (boas-vindas e código).
- Conta excluída segue com os jobs rodando (lançamentos fixos) até o apagamento em 30 dias, e não há
  como desfazer a exclusão.
- `admin-service` fora da exportação e do apagamento LGPD (conferir se o log de auditoria guarda dado
  pessoal).
- O `cd.yml` não passa `VITE_SUPPORT_EMAIL` como build arg; sem isso o cartão de contato da Ajuda não
  aparece em produção.
- A meta de 90% de cobertura do `finwise-hub` não é aplicada: o `vitest.config.ts` exige 74%/76%.

## Entrega de 2026-11-15 (Onda 7: aporte em meta vira transação e decisões)

- **C8, aporte em meta que move dinheiro:** `POST /goals/:id/contributions` aceita `fromAccountId`
  (opcional). Meta com conta vinculada: transferência da conta de origem para ela (duas pontas). Meta sem
  conta: uma saída da conta de origem, fora dos totais (dinheiro separado, não gasto). Sem conta de
  origem: só soma no progresso, como antes (dinheiro que já estava guardado). As pontas ficam fora dos
  totais do mês, **não consomem o limite de transações do plano** (têm `transferGroupId`), saem no mesmo
  lote do aporte e não são editáveis. Excluir o aporte, ou qualquer ponta em Transações, desfaz tudo;
  excluir a **meta** mantém o movimento de conta que aconteceu (FK `ON DELETE SET NULL`). Conta conectada
  ao banco (o saldo vem do banco) e a mesma conta nos dois lados são recusadas. Migration aditiva:
  `transactions.goal_contribution_id`. O CSV rotula como "Aporte em meta".
- **A9, Open Finance:** decisão de produto de que estará habilitado em produção; os textos públicos
  estão corretos e `docs/open-finance.md` foi atualizado. O checklist de pré-requisitos (contrato,
  credenciais, `PAYMENTS_ENABLED`) segue valendo antes de ligar no host.

**Decisões registradas (sem mudança de código):**
- **Limite de transações do plano continua contando pela data de criação do lançamento.** Contar pela
  data da transação permitiria burlar o limite lançando em meses diferentes. O medidor de uso mostra o
  mesmo número do bloqueio de propósito.
- **`admin-service` fica fora da exportação e do apagamento LGPD.** Os dados dele são de operadores
  internos, não de titulares usuários do produto.

Seguem em aberto: D4 (notificações dentro do app), E (métricas do admin), importação OFX, A6 (textos
jurídicos) e B6 (amostra de importação no plano gratuito).
