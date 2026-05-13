---
name: security-review
description: Use ao alterar autenticação, autorização, variáveis de ambiente, secrets, uploads, logs, rate limits, mensagens de erro, criptografia, JWTs, refresh tokens ou acesso a dados do usuário.
---

# Revisão de Segurança

Revise a fronteira da requisição primeiro: identidade, input, escopo de dados, logs e controles de custo.

## Workflow

1. Identifique rotas públicas e rotas protegidas.
2. Verifique hooks de auth e verificações de ownership.
3. Valide todos os inputs com Zod.
4. Verifique variáveis de ambiente e tratamento de secrets.
5. Verifique logs quanto a dados sensíveis.
6. Verifique limites de upload e formatos aceitos.
7. Verifique rate limits em endpoints públicos, de auth, de upload e de custo de IA.
8. Adicione testes para caminhos de negação.

## Referências Obrigatórias

- Leia `.claude/skills/security-review/auth-env-secrets.md` para mudanças de auth e configuração.
- Leia `.claude/skills/security-review/rate-limit.md` para endpoints propensos a abuso.
- Leia `.claude/skills/security-review/logging-redaction.md` para logs e tratamento de erros.
