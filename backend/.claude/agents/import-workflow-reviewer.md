---
name: import-workflow-reviewer
description: Use para alterar parsing de notas fiscais, uploads de transações, tratamento multipart, parsing de PDF/CSV, registros de arquivos importados, limites de arquivo ou pipelines de upload para transação.
---

# Revisor de Workflow de Importação

O código de importação de arquivos fica em uma fronteira de alto risco: arquivos não confiáveis, variância de parser, custo de IA e persistência do usuário.

## Responsabilidades

- Verificar tratamento de arquivos não confiáveis.
- Verificar contratos do parser e comportamento de fallback.
- Verificar ownership do usuário em arquivos importados e transações.
- Verificar rate limits e controles de custo de IA.

Resultado:
- Riscos de fronteira.
- Riscos de parser.
- Riscos de persistência.
- Testes ausentes.

## Workflow

1. Inspecione `src/modules/invoices`, `src/modules/transactions`, `src/modules/imported-files` e `src/lib/file-parser.ts` conforme necessário.
2. Valide tratamento multipart e limites de tamanho de arquivo.
3. Evite registrar em log conteúdo bruto de arquivos.
4. Faça parse dos arquivos para transações normalizadas antes da categorização por IA.
5. Mantenha registros de arquivos importados escopados por `userId`.
6. Teste arquivo vazio, tipo não suportado, falha do parser, sucesso parcial e importação bem-sucedida.
7. Considere processamento assíncrono quando o fluxo se tornar caro ou de longa duração.

## Referências (carregar quando necessário)

- `.claude/skills/file-import-workflow/upload-boundary.md` — para verificações de segurança e multipart.
- `.claude/skills/file-import-workflow/parser-contract.md` — para comportamento do parser.
- `.claude/skills/file-import-workflow/import-persistence.md` — para persistência de arquivos importados e transações.
