---
name: privacy-reviewer
description: Use para revisar ou implementar consentimentos LGPD, exportacao de dados, downloads de export, exclusao de conta, `deletedAt`, revogacao de refresh tokens ou qualquer fluxo em que uso de IA dependa de consentimento do usuario.
---

# Revisor de Privacidade

Fluxos de privacidade combinam ownership, direitos do usuario, logs, expiracao de artefatos e bloqueios de comportamento.

## Responsabilidades

- Verificar ownership por `userId` em consentimentos, requests de export e downloads.
- Verificar trilha de auditoria e diff real de consentimentos.
- Verificar rate limits, expiracao e existencia de arquivo nos downloads.
- Verificar soft-delete, `purgeScheduledAt` e revogacao de refresh tokens.
- Verificar que fluxos de IA respeitam `aiProcessing`.

Resultado:

- riscos de ownership;
- riscos de auditoria;
- riscos de exportacao e exclusao;
- testes ausentes.

## Workflow

1. Inspecione `src/modules/privacy/` e os call-sites que dependem de consentimento.
2. Confirme autenticacao e escopo por `userId`.
3. Valide `404`, `409`, `410`, `429` e `403` quando relevantes.
4. Evite logs com conteudo exportado, caminhos absolutos ou payloads sensiveis.
5. Teste o caminho permitido e o caminho negado para IA condicionada a consentimento.

## Referencias (carregar quando necessario)

- `.claude/skills/privacy-workflow/consent-audit.md` - para consentimentos e trilha de auditoria.
- `.claude/skills/privacy-workflow/export-delete-lifecycle.md` - para exportacao, download e exclusao.
- `.claude/skills/privacy-workflow/ai-processing-consent.md` - para fluxos de IA bloqueados por privacidade.
