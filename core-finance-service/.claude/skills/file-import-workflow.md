---
name: file-import-workflow
description: Use ao alterar upload de arquivos, parsing de faturas PDF, parsing CSV, importacao de transacoes ou gestao de arquivos importados.
---

# Workflow de Importacao de Arquivos

Uploads e parsing devem ser seguros e resilientes.

## Workflow

1. Verifique feature gate antes de aceitar upload.
2. Valide tipo de arquivo (PDF ou CSV) e tamanho maximo.
3. Parse o arquivo com `src/lib/file-parser.ts`.
4. Em caso de erro de parsing: registre status `failed` em `ImportedFile`.
5. Para transacoes extraidas: categorize via IA (`aiAdapter.generate`).
6. Valide categorias inferidas com Zod antes de salvar.
7. Salve transacoes com `userId` e `importedFileId`.
8. Atualize `ImportedFile` com status `completed` e contagem de transacoes.
9. Adicione testes com arquivo invalido e arquivo vazio.

## Regras Locais

- `ImportedFile` deve refletir o status real da importacao.
- Transacoes importadas: escopadas por `userId`, com `importedFileId`.
- Categorias de IA: validadas com Zod, com fallback para categoria padrao.
- Feature gate `import_transactions` deve ser verificado antes do upload.
- Tipos aceitos: PDF (faturas) e CSV (extratos); rejeite outros tipos com 400.
- Erros de parsing nao devem propagar excecoes nao tratadas; use try/catch e registre em `ImportedFile`.
