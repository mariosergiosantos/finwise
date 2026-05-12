# Revisão de Importação de Arquivos

Use para uploads, parsers, arquivos importados e importação de transações.

- Rotas de upload protegidas usam JWT.
- Endpoints de upload têm limites de tamanho de arquivo e rate limits.
- O parser trata inputs vazios, inválidos, não suportados, PDF e CSV.
- Conteúdo bruto de arquivos nunca é registrado em log.
- Registros de arquivos importados e transações incluem `userId`.
- IDs de categoria e subcategoria são resolvidos contra categorias locais confiáveis.
- Transações importadas chegam ao bulk com `categoryId` e `subCategoryId` reais; nomes não são contrato de persistência.
- A subcategoria pertence à categoria selecionada antes de salvar.
- Ausência de categoria ou subcategoria em importação bloqueia a persistência da linha/lote conforme o contrato do endpoint.
- Comportamento de sucesso parcial ou falha atômica é explícito e testado.
