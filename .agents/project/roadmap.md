# Roadmap e Dívida Técnica

Alta prioridade:

- Governança de secrets: validação de variáveis de ambiente mais robusta e tratamento de secrets em produção.
- Resiliência de IA: decisões de retry, backoff, timeout e circuit breaker.
- Jobs assíncronos: processamento com fila para uploads, parsing e tarefas caras de IA.
- Hardening de segurança: verificações de ownership, redação em logs, rate limits, auditoria de dependências.

Média prioridade:

- Agregação no lado do banco para relatórios de analytics de alto volume.
- Regras financeiras dinâmicas baseadas em categorias em vez de nomes hardcoded.
- Consistência de contratos de API entre módulos.
- Melhor rastreamento de status de importação para arquivos enviados.

Baixa prioridade:

- Módulo de perfil de usuário além do `me` de auth.
- Endpoints de exportação para CSV/PDF.
- Endpoint consolidado de dashboard.

Regra de manutenção:

- Atualize este arquivo apenas quando o roadmap ou a dívida técnica mudar materialmente.
