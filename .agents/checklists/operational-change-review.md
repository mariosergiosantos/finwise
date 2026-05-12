# Revisão de Mudança Operacional

Use para CI, Docker, scripts, métricas, health e dependências.

- Comandos de build e test estão alinhados entre local e CI.
- Variáveis de ambiente de runtime estão documentadas e validadas.
- Imagem Docker não inclui secrets.
- Health checks são baratos e não expõem informações sensíveis.
- Métricas evitam labels de alta cardinalidade.
- Logs preservam o correlation ID e evitam valores sensíveis.
- Mudanças de dependências são intencionais e testadas.
