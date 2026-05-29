---
name: privacy-workflow
description: Use ao alterar fluxos LGPD: consentimentos, exportacao de dados, exclusao de conta, deletedAt ou bloqueios por consentimento. Aplica-se a src/modules/privacy e campos de privacidade no schema.
---

# Workflow de Privacidade (LGPD)

Fluxos LGPD devem preservar todos os direitos do usuario.

## Workflow

1. Mapeie o tipo de fluxo: consentimento, exportacao, exclusao ou soft-delete.
2. Para consentimentos: registre em `UserConsent` e audite em `ConsentLog`.
3. Para exportacao: inclua todos os dados pessoais do usuario no pacote.
4. Para exclusao: defina `deletedAt` (soft delete), agende `purgeScheduledAt`.
5. Verifique que toda leitura de usuario autenticado checa `deletedAt IS NULL`.
6. Adicione testes para usuario sem consentimento e usuario deletado.

## Regras Locais

- Soft delete e obrigatorio; delete fisico so via purge agendado.
- Usuarios deletados nao devem aparecer em nenhuma resposta autenticada.
- Consentimentos sao auditados: guarde o historico de mudancas.
- Exportacao de dados deve ser gerada assincronamente e expirar apos download.
