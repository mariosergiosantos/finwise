---
description: Checklist de pre-commit. Execute antes de finalizar ou commitar mudancas no admin-hub.
---

Execute o checklist de pre-commit para as mudancas atuais:

- Execute `npm.cmd run test` para o escopo relevante.
- Em nova funcionalidade, execute `npm.cmd run test:coverage` e confirme cobertura minima de 90%.
- Execute `npm.cmd run build` para verificar erros de TypeScript.
- Execute `npm.cmd run lint` e corrija erros.
- Confirme que hooks chamam `api.*` e nao `fetch` direto.
- Confirme que query keys incluem `admin?.id`.
- Confirme que nenhum secret ou `.env` real foi incluido no commit.
- Confirme que RoleGate foi usado em funcionalidades SUPERADMIN.
- Resuma arquivos alterados e comandos de teste executados.
