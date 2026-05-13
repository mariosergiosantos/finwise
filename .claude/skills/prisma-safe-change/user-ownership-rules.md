# Regras de Ownership do Usuário

Para registros do usuário:

- Leitura individual: `findFirst({ where: { id, userId } })` ou um unique composto se existir.
- Atualização: primeiro verifique ownership, depois atualize por identificador único seguro.
- Exclusão: primeiro verifique ownership, depois exclua.
- Listagem: sempre inclua `userId` no `where`.

Evite:

- `findUnique({ where: { id, userId } })` a menos que o Prisma tenha um unique composto correspondente.
- `update({ where: { id } })` após confiar em params da requisição.
- `delete({ where: { id } })` sem validação prévia de ownership.
