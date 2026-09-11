---
description: Revisão de mudança operacional — execute ao alterar CI, Docker, scripts, métricas ou dependências.
allowed-tools: Read, Glob, Grep, Bash
---

Revise a mudança operacional verificando:

- Comandos de build e test estão alinhados entre local e CI.
- Variáveis de ambiente de runtime estão documentadas e validadas.
- Imagem Docker não inclui secrets.
- Health checks são baratos e não expõem informações sensíveis.
- Métricas evitam labels de alta cardinalidade.
- Logs preservam o correlation ID e evitam valores sensíveis.
- Mudanças de dependências são intencionais e testadas.
