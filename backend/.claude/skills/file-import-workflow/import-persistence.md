# Persistência de Importação

Registros de arquivos importados:

- Sempre incluem `userId`.
- Rastreiam nome do arquivo original, tipo de arquivo, status, contagem, banco, valor e período de referência quando disponíveis.
- Mantenha transições de status explícitas se processamento assíncrono for introduzido.

Transações:

- Persistir com `userId`.
- Vincular a `importedFileId` quando criadas a partir de um upload.
- Persistir importações revisadas com `categoryId` e `subCategoryId` reais; nomes de categoria/subcategoria são apenas apresentação e revisão.
- Resolver IDs de categoria e subcategoria contra registros confiáveis do banco, garantindo que a subcategoria pertence à categoria.
- Bloquear a gravação em bulk quando uma transação importada chegar sem `categoryId` ou sem `subCategoryId`.
- Se a categorização automática não resolver um par válido, use apenas fallback determinístico existente no catálogo do usuário ou marque a linha como inválida.
- Continuar ou falhar atomicamente de acordo com a decisão de produto; teste comportamento de sucesso parcial se mantido.
