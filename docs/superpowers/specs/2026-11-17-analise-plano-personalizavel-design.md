# Análise: plano de divisão da renda personalizável + tela em 3 blocos

Data: 2026-11-17. Branch: `feat/analise-plano-personalizavel`.

## Por quê

A tela de Análise prendia o usuário à regra 50-30-20 e mostrava números pouco confiáveis:

- A fatia de cada despesa vem de `Category.ruleType`, que o finwise-hub não mostrava nem deixava
  editar. Categoria sem tipo caía calada em "Lifestyle".
- "Financeiro 20%" só somava despesas em categorias `FINANCIAL_GOALS`. Aportes em metas e
  transferências para investimento ficam fora dos totais, então quem poupa pelo próprio app aparecia
  com cerca de 0%.
- "Meta de Saúde" repetia os mesmos três critérios como nota; "Orçado x gasto" repetia a tela de
  Orçamentos; "Gastos por instituição" não levava a ação; não havia comparação entre meses.

## Decisões (do usuário)

- Uma tela, três blocos: **Estou no plano?** / **O que mudou** / **Onde economizar**.
- O usuário escolhe os percentuais: modelos prontos (50-30-20, 60-20-20, 70-20-10) ou os seus,
  inteiros, somando 100.
- Fatia **Futuro** = o que foi guardado: despesas em categorias `FINANCIAL_GOALS` + aportes em metas +
  transferências para contas `investment`. Posições só do wealth-service ficam de fora: não têm
  histórico de aportes, e somá-las contaria em dobro quem também registrou a transferência.
- Saem: Meta de Saúde, Gastos por instituição, tabela Orçado x gasto.

## Abordagens consideradas

1. **Ampliar `GET /analytics/overview` (escolhida).** Uma chamada devolve os três blocos; os campos
   antigos (`financialRule`, `saasAnalysis`, `budgetAccuracy`) seguem por compatibilidade.
2. Um endpoint por bloco. Descartada: três consultas ao mesmo mês sem ganho, e a tela carrega tudo
   junto de qualquer forma.

## Desenho

- **Plano**: tabela `user_income_plans` (migration aditiva, `CHECK` de soma 100). Sem linha vale
  50-30-20. `GET/PUT /analytics/income-plan`, atrás do mesmo gate da tela (Análises Avançadas).
  Entra no export e no purge da LGPD.
- **Classificação** (`analytics/income-buckets.ts`): a subcategoria vale antes da categoria ("Uber/99"
  é Estilo de vida dentro de "Transporte", Essencial). Sem tipo vira `unclassified`, com a lista de
  categorias; `isSystem` diz se o usuário pode editar o tipo (categoria própria) ou precisa escolher a
  subcategoria (categoria padrão, somente leitura).
- **Futuro** (`analytics/future-contributions.ts`): o único lugar que lê de propósito pontas fora dos
  totais. Aportes por `contributedAt` no mês (metas no escopo); transferências em contas `investment`
  sem `goalContributionId` (a ponta de um aporte já foi contada). Resgates abatem os aportes do mês,
  até zero.
- **O que mudou**: gasto do mês contra a média dos 3 meses anteriores, dividindo só pelos meses que
  tiveram gasto; até 6 categorias com maior variação absoluta.
- **Onde economizar**: assinaturas com status `increased`/`duplicate` (o SaaS Hunter passou a devolver
  `previousAmount`) e orçamentos estourados.
- **Visão familiar**: os números somam a família no escopo pedido; os alvos são os de quem olha.
- **Frontend**: `Analysis.tsx` em três blocos; `IncomePlanDialog` (FormDialog) com modelos e campos
  próprios; seletor "Tipo no plano" no `CategoryPanel`; rótulos em `src/lib/income-plan.ts`.

## Fica para depois

- Usuário não consegue mudar o tipo de uma categoria **do sistema** (ex.: "Alimentação" sem
  subcategoria, "Outros"). Pediria uma tabela de sobreposição por usuário.
- Open Finance: aplicações feitas no app do banco chegam como lançamento fora dos totais na conta
  corrente, sem `transferGroupId`, e não entram em Futuro.
