# Assertivas do Runtime Real

A suite real ja cobre, entre outros:

- ciclo completo de auth com refresh token e revogacao;
- ownership e filtros por `billingDate` em transacoes;
- categorias, budgets e analytics sobre banco real;
- `GET /health` com Redis real;
- insights de IA via WireMock simulando Ollama;
- seeds isolados por usuario e reset de banco entre testes.

Ao expandir a suite:

- prefira validar comportamento de runtime, nao detalhes internos triviais;
- cubra caminhos de auth, ownership, schema, banco, Redis e IA quando fizerem parte do fluxo real;
- mantenha o setup reutilizavel no helper de containers.
