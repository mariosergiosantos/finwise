---
description: Revisao de importacao de arquivos. Execute ao alterar upload, parser ou importacao de transacoes.
allowed-tools: Read, Glob, Grep
---

Revise o fluxo de importacao:

- O feature gate `import_transactions` e verificado antes do upload?
- O tipo e tamanho do arquivo sao validados (somente PDF e CSV)?
- Erros de parsing registram status `failed` em `ImportedFile`?
- Transacoes importadas sao escopadas por `userId` com `importedFileId`?
- Categorias inferidas por IA sao validadas com Zod antes de salvar?
- Ha fallback para categoria padrao quando IA nao consegue categorizar?
- `ImportedFile` e atualizado com status `completed` e contagem de transacoes ao fim?
- Existem testes com arquivo invalido e arquivo vazio?
- Excecoes de parsing sao capturadas e nao propagadas como erros nao tratados?
