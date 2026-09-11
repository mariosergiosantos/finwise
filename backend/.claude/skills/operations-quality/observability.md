# Observabilidade

Health:

- `/health` deve verificar dependências críticas de forma barata.
- Retorne status suficiente para operadores sem vazar secrets.

Métricas:

- Mantenha `/metrics` disponível para Prometheus.
- Evite labels de alta cardinalidade como IDs brutos de usuário, descrições ou nomes de arquivos.

Logs:

- Use logs estruturados Pino.
- Preserve a propagação do correlation ID.
- Registre em log provedor, duração, contagens e status codes.
- Não registre em log secrets, arquivos brutos, prompts brutos ou tokens.
