---
description: Revisão de importação de arquivos — execute ao alterar upload, parser, NF ou importação de transações.
allowed-tools: Read, Glob, Grep
---

Revise o fluxo de importação de arquivos verificando:

- Rotas de upload protegidas usam JWT.
- Endpoints de upload têm limites de tamanho de arquivo e rate limits.
- O parser trata inputs vazios, inválidos, não suportados, PDF e CSV.
- Conteúdo bruto de arquivos nunca é registrado em log.
- Registros de arquivos importados e transações incluem `userId`.
- IDs de categoria e subcategoria são resolvidos contra categorias locais confiáveis.
- Transações importadas chegam ao bulk com `categoryId` e `subCategoryId` reais; nomes não são contrato de persistência.
- A subcategoria pertence à categoria selecionada antes de salvar.
- Ausência de categoria ou subcategoria em importação bloqueia a persistência da linha/lote.
- Comportamento de sucesso parcial ou falha atômica é explícito e testado.
