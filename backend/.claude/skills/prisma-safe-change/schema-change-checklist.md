# Checklist de Mudança de Schema

- Use IDs UUID string para modelos voltados ao usuário, a menos que o modelo existente use outra chave.
- Mapeie nomes de colunas do banco com `@map("snake_case")`.
- Adicione `@@map("table_name")`.
- Use `Decimal` para valores monetários.
- Adicione índices para `userId`, datas usadas para ordenação e foreign keys usadas em filtros.
- Adicione constraints de unicidade apenas quando a regra de produto for estável.
- Reflita a opcionalidade com precisão nos campos voltados ao TypeScript.
