# Valores Monetários e Datas

Valores monetários:

- Modelos Prisma usam `Decimal` para dinheiro.
- Preserve precisão durante persistência e cálculos.
- Seja explícito ao converter valores para respostas da API.
- Não misture centavos e reais na mesma função sem nomenclatura clara.

Datas:

- Use `transactionDate` para a ocorrência da transação.
- Use `billingDate` para agrupamento por nota fiscal/mês onde aplicável.
- Filtros de mês/ano devem usar início inclusivo e fim exclusivo do próximo mês.
- Evite parsing de string sensível a fuso horário a menos que testado.
