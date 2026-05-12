# Revisão de Importação de Arquivos

Use para uploads, parsers, arquivos importados e importação de transações.

- Rotas de upload protegidas usam JWT.
- Endpoints de upload têm limites de tamanho de arquivo e rate limits.
- O parser trata inputs vazios, inválidos, não suportados, PDF e CSV.
- Conteúdo bruto de arquivos nunca é registrado em log.
- Registros de arquivos importados e transações incluem `userId`.
- IDs de categoria são resolvidos contra categorias locais confiáveis.
- Comportamento de sucesso parcial ou falha atômica é explícito e testado.
