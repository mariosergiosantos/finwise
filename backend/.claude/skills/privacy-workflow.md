---
name: privacy-workflow
description: Use ao alterar consentimentos LGPD, exportacao de dados, download de export, exclusao de conta, `deletedAt`, revogacao de refresh tokens ou qualquer fluxo que condicione processamento por IA a consentimento do usuario.
---

# Workflow de Privacidade

Mudancas de privacidade tocam direitos do usuario, ownership, expiracao de artefatos e bloqueios de comportamento.

## Workflow

1. Inspecione `src/modules/privacy/`, `src/modules/auth/` e os call-sites que dependem de consentimento.
2. Confirme que todas as rotas usam usuario autenticado e escopo por `userId`.
3. Trate consentimento como dado auditavel: atualizacao parcial, diff correto e trilha de auditoria.
4. Para exportacao, valide rate limit, transicao de status, expiracao de download, ownership do arquivo e ausencia de vazamento de dados sensiveis em logs.
5. Para exclusao de conta, confirme `deletedAt`, `purgeScheduledAt` e revogacao de refresh tokens.
6. Quando IA depender de privacidade, bloqueie o fluxo explicitamente se `aiProcessing` estiver desativado.
7. Adicione testes para 403, 404, 409, 410, 429 e para acesso cruzado entre usuarios quando relevante.

## Referencias Obrigatorias

- Leia `.claude/skills/privacy-workflow/consent-audit.md` para consentimentos e trilhas de auditoria.
- Leia `.claude/skills/privacy-workflow/export-delete-lifecycle.md` para exportacao, download e exclusao de conta.
- Leia `.claude/skills/privacy-workflow/ai-processing-consent.md` para fluxos em que IA depende de consentimento do usuario.
