---
description: Revisao pre-implementacao. Execute antes de desenhar ou iniciar a implementacao de qualquer mudanca neste microservico.
allowed-tools: Read, Glob, Grep
---

Antes de comecar a implementacao, responda:

- Qual e o comportamento esperado? Descreva em uma frase.
- Qual modulo ou caminho e o ponto de entrada da mudanca?
- Ha feature gate envolvido? Qual?
- Ha chamada de IA envolvida? Ela passa por `aiAdapter.generate`?
- Ha upload de arquivo envolvido? O feature gate `import_transactions` sera verificado?
- Ha calculo financeiro envolvido? Qual regra de negocio se aplica (50-30-20, orcamento, periodo)?
- Qual schema Prisma e afetado? Ha necessidade de migracao?
- Quais testes existentes cobrem a area afetada?
- Quais novos testes serao necessarios (incluindo caminhos de negacao)?
- Ha dependencias entre servicos (billing-service, auth-service) que precisam ser mockadas?

Nao escreva codigo antes de responder essas perguntas.
