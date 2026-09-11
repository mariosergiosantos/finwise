---
description: Revisao pre-implementacao. Execute antes de desenhar ou iniciar a implementacao de qualquer mudanca neste microservico.
allowed-tools: Read, Glob, Grep
---

Antes de comecar a implementacao, responda:

- Qual e o comportamento esperado? Descreva em uma frase.
- Qual modulo, worker ou caminho e o ponto de entrada da mudanca?
- Ha chamada de IA envolvida? Ela passa por `aiAdapter.generate`?
- Ha cache em camadas envolvido? `TransactionCache` ou `CompanyIntelligence` sera consultado?
- Ha worker Redis Streams envolvido? Qual stream e consumer group?
- O endpoint e publico (JWT de usuario) ou interno (service token)?
- Qual schema Prisma e afetado? Ha necessidade de migracao?
- Quais testes existentes cobrem a area afetada?
- Quais novos testes serao necessarios (incluindo caminhos de negacao)?
- Ha dependencias entre servicos (auth-service, billing-service, core-finance-service) que precisam ser mockadas?

Nao escreva codigo antes de responder essas perguntas.
