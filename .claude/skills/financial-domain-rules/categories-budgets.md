# Categorias e Orçamentos

Categorias:

- Categorias do sistema têm `isSystem: true`.
- Categorias do usuário têm `userId`.
- Mudanças em categorias personalizadas devem ser escopadas ao proprietário.
- Subcategorias usam `parentId`.
- Prefira `ruleType` e `transactionType` em vez de correspondência por nome quando possível.

Orçamentos:

- Orçamentos são do usuário.
- A unicidade de orçamento atualmente é por `userId` e `categoryId`.
- Verifique se mês/ano deve participar da unicidade antes de alterar comportamento de orçamento recorrente.
