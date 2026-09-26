# Impacto do projeto E2E no FinWise

Este documento registra o que o pacote `e2e/` encontrou e o que mudou na aplicação por causa dele.

Período coberto: 2026-09-23 a 2026-09-26.
- **Criação do E2E:** plano `docs/superpowers/plans/2026-09-23-e2e-cadastro-pagamento.md`.
- **Correções, fases 1 a 4:** plano `docs/superpowers/plans/2026-09-24-correcao-bugs-fases-1-4.md`.
- **O que ficou em aberto:** `docs/superpowers/plans/2026-09-25-pendencias-fases-1-4.md`.

## Por que o E2E foi decisivo

Antes do E2E, cada backend tinha cobertura unitária acima de 90% e testes de integração verdes, rodando em Podman com WireMock. Mesmo assim, a primeira rodada ao vivo do E2E (2026-09-24) confirmou 7 bugs. Ao desenhar os testes e ler o código de cada jornada, o time achou mais 4.

Cada serviço, isolado, estava certo. Os defeitos apareciam nas **costuras** entre as partes:
- o formato que um serviço envia e outro lê;
- o plano guardado no token do front;
- o cache de features entre serviços;
- o consentimento checado em um fluxo e esquecido em outro;
- o gateway entre o navegador e a API.

Um teste de serviço isolado não enxerga essas costuras. O E2E enxerga, porque faz o que o usuário faz, passando pelo gateway `:9000` e pelos serviços reais: cadastro, trial, upload de extrato, IA, patrimônio, plano Família, LGPD e pagamento.

## O que foi encontrado, por gravidade

### Dinheiro (crítico)

| Bug | O que acontecia | Impacto para o usuário |
|---|---|---|
| **4** | Voltar para FREE mudava o plano só no banco. A assinatura continuava ativa no Stripe. | Cobrado todo mês por um plano que já não tinha. |
| **1** | O Stripe passou a enviar a metadata das faturas em `parent.subscription_details`. O billing lia do lugar antigo e ignorava todos os eventos de fatura. | Renovações e falhas de pagamento nunca eram registradas. |
| **3** | O schema de resposta só aceitava `ACTIVE` e `TRIAL`. Com pagamento atrasado (`PAST_DUE`), `GET /subscriptions/me` quebrava. | A tela de assinatura falhava justo para quem precisava regularizar o pagamento. |

Os bugs 1, 3 e 4 foram achados lendo o código durante o desenho do E2E. A prova ao vivo depende do Stripe sandbox configurado e entra na Fase 6.

### Privacidade e LGPD (crítico)

| Bug | O que acontecia |
|---|---|
| **9** | `POST /transactions/upload` e `POST /ai-insights/generate` mandavam dados financeiros para a IA **sem checar o consentimento** `aiProcessing`. Só `/invoices/parse` checava. |
| **15** | `GET /internal/financial-insights` e `GET /internal/insights`, chamadas sem `userId`, devolviam os insights **de todos os usuários**: sem o filtro, o Prisma não restringia a consulta. Achado ao corrigir o bug 9. |
| **8** | A exportação LGPD só trazia os dados do auth, sem transações, contas, investimentos nem plano. Entra na Fase 5. |
| **12** | O `upsert` de orçamento aceitava uma categoria de outro usuário. Achado no desenho da Fase 5, que corrige o bug. |

### Acesso, plano e conversão (alto)

| Bug | O que acontecia | Impacto |
|---|---|---|
| **2** | O cadastro não criava a assinatura no billing. Trial e cupom respondiam 409 "Assinatura não encontrada." | Atingia **todos os usuários novos**, bem na entrada do funil de conversão. |
| **10** | O trial só existia para o PRO. | Não havia como experimentar o plano Família. |
| **7** | Os insights de IA liam o plano do JWT. | Quem fazia upgrade continuava bloqueado (402) até renovar o login. Pagava e não usava. |
| **6** | As rotas de patrimônio (investimentos, financiamentos, instituições) não tinham gate de plano. | Usuário FREE usava recursos pagos. |

### Dados corretos

- **Bug 5:** o mapeamento do upload descartava o `type` que o parser devolvia, e o ai-service deduzia `income` a partir do valor absoluto. Resultado: **despesas gravadas como receitas**, o que contaminava dashboard, orçamentos e análises de quem importava extratos.

### Estabilidade

- **Bug 11:** quando o Gemini devolvia um insight com `type` fora de `saving|alert|tip`, a validação rejeitava a resposta inteira e a rota respondia 500, de forma intermitente.
- **Bug 14:** o nginx cortava em 15 s, mas o Gemini levou de 1,3 s a 36,5 s. O usuário recebia 504 enquanto a IA terminava sem ninguém esperando. Os provedores de IA também não tinham timeout.

## O efeito cascata

Corrigir os bugs que o E2E achou revelou outros, e as revisões de cada tarefa e da branch inteira acharam mais:

- **Pagamentos:**
  - Um `customer.subscription.deleted` atrasado, de uma assinatura antiga, rebaixava quem tinha assinado de novo.
  - Qualquer 404 do Stripe contava como "assinatura já cancelada", mesmo quando vinha de uma URL mal configurada.
  - Quem já pagava conseguia abrir um trial. Quando ele vencia, o usuário perdia o acesso e continuava sendo cobrado.
  - Eventos de fatura atrasados, de assinatura antiga, mexiam na assinatura atual.
- **Bug 13:** nas versões recentes do Stripe, `period_start` e `period_end` das faturas são do item. As datas de período ficavam erradas (registrado; o acesso não é afetado).
- **Infraestrutura de testes:**
  - No Windows, o Jest dos 7 backends rodava os testes de integração dentro da suíte unitária e não encontrava nenhum teste em pastas com ponto, como os worktrees.
  - A cobertura de branches do billing já estava em 88,45%, abaixo do mínimo de 90%, antes de qualquer mudança.
  - Um teste de integração de analytics estava desatualizado.
  - Loggers do billing criados antes da configuração ficavam silenciados.

## Antes e depois

| Jornada | Antes | Depois |
|---|---|---|
| Cadastro → trial | Falhava para todo usuário novo | Funciona, com PRO ou Família |
| Upgrade → insights de IA | Bloqueado até renovar o login | Liberado na hora; o ai-service consulta o billing e invalida o cache pelo evento `billing.plan_updated` |
| Voltar para FREE | Continuava cobrando no Stripe | Cancela no gateway antes de rebaixar. Se o gateway falhar, responde 502 e não rebaixa. |
| Pagamento atrasado | Erro na tela de assinatura | Mostra `PAST_DUE`, e o acesso continua durante a carência |
| Faturas do Stripe atual | Ignoradas | Processadas; o usuário também é encontrado pelo `providerSubscriptionId` |
| Importar extrato | Despesa virava receita | Tipo preservado |
| IA sem consentimento | Processava mesmo assim | 403 `AI_PROCESSING_DISABLED` no upload, nos insights e no `/internal/extract` |
| Rotas internas do ai-service | Vazavam dados de todos | Exigem `userId` UUID (400) |
| FREE em patrimônio | Acesso livre | 402 no backend e tela de upgrade no front, sem retry |
| Insights de IA | 500 e 504 intermitentes | Itens inválidos normalizados ou descartados; 502 com mensagem clara; gateway espera 60 s e cada provedor tem 25 s |
| Trial sobre plano pago | Permitido, perdia o acesso e seguia cobrado | 409 "Você já tem um plano pago ativo." |

## Em números

- **Commits:** 60 na branch de correção, contando esta página.
  - **Onde:** 7 backends, finwise-hub, gateway nginx e E2E.
  - **Método:** TDD. Cada correção começou por um teste que reproduzia o bug.

| Projeto | Testes unitários | Testes de integração | Cobertura (stmts / branches / funcs / lines) |
|---|---|---|---|
| billing-service | 311 | 71 | 98,73 / 93,53 / 98,87 / 99,28 |
| core-finance-service | 361 | 83 | 98,84 / 92,68 / 97,95 / 99,68 |
| ai-service | 174 | 25 | 99,47 / 92,36 / 94,82 / 99,62 |
| wealth-service | 142 | 35 | 98,45 / 84,46 / 99 / 98,43 |
| auth-service | 184 | — | — |
| finwise-hub | 462 | — | 77,33 (stmts) / 80,06 (lines); não caiu |

O branch coverage do wealth subiu de 82,26% para 84,46%. O do billing, que estava em 88,45%, fechou em 93,53%.

## O que ainda falta

- **Fase 5 — LGPD:**
  - exportação federada completa (bug 8);
  - exclusão definitiva dos dados em todos os serviços;
  - bug 12.
- **Fase 6 — encerramento:**
  - ~~converter os testes `@bug` em testes normais~~: feito em 2026-09-26 para os bugs 2, 5, 6, 7 e 10, depois de uma rodada ao vivo sem pagamento (23 de 24 verdes; a falha é o bug 8, em aberto);
  - prova com Stripe dos bugs 1, 3 e 4, que ainda levam a tag `@bug` e perdem a tag quando passarem ao vivo.
- **Antes de ligar `PAYMENTS_ENABLED`**, corrigir:
  - o botão "Free" cancela na hora, sem aviso;
  - um webhook que falhou nunca é reprocessado;
  - a troca de plano pago pelo checkout deixa a assinatura antiga cobrando.
- **Backlog técnico:** upload com IA acima de 15 s e os demais itens em `docs/superpowers/plans/2026-09-25-pendencias-fases-1-4.md`.

## A lição

Cobertura alta por serviço não garante que as jornadas funcionem. Os bugs mais caros deste ciclo, cobrança indevida, vazamento de dados e perda de conversão, estavam todos entre os serviços. Com os testes `@bug` convertidos em testes normais, o E2E passa a ser uma rede de segurança permanente: uma regressão numa dessas costuras aparece no próximo run, não em produção.
