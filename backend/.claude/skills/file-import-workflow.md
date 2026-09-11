---
name: file-import-workflow
description: Use ao alterar parsing de notas fiscais, uploads de transações, tratamento multipart, parsing de PDF/CSV, registros de arquivos importados, limites de arquivo ou pipelines de upload para transação.
---

# Workflow de Importação de Arquivos

O código de importação de arquivos fica em uma fronteira de alto risco: arquivos não confiáveis, variância de parser, custo de IA e persistência do usuário.

## Workflow

1. Inspecione `src/modules/invoices`, `src/modules/transactions`, `src/modules/imported-files` e `src/lib/file-parser.ts` conforme necessário.
2. Valide tratamento multipart e limites de tamanho de arquivo.
3. Evite registrar em log conteúdo bruto de arquivos.
4. Faça parse dos arquivos para transações normalizadas antes da categorização por IA.
5. Mantenha registros de arquivos importados escopados por `userId`.
6. Teste arquivo vazio, tipo não suportado, falha do parser, sucesso parcial e importação bem-sucedida.
7. Considere processamento assíncrono quando o fluxo se tornar caro ou de longa duração.

## Referências Obrigatórias

- Leia `.claude/skills/file-import-workflow/upload-boundary.md` para verificações de segurança e multipart.
- Leia `.claude/skills/file-import-workflow/parser-contract.md` para comportamento do parser.
- Leia `.claude/skills/file-import-workflow/import-persistence.md` para persistência de arquivos importados e transações.
