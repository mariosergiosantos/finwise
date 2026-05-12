# Persistência de Importação

Registros de arquivos importados:

- Sempre incluem `userId`.
- Rastreiam nome do arquivo original, tipo de arquivo, status, contagem, banco, valor e período de referência quando disponíveis.
- Mantenha transições de status explícitas se processamento assíncrono for introduzido.

Transações:

- Persistir com `userId`.
- Vincular a `importedFileId` quando criadas a partir de um upload.
- Resolver IDs de categoria contra registros de categoria confiáveis.
- Continuar ou falhar atomicamente de acordo com a decisão de produto; teste comportamento de sucesso parcial se mantido.
