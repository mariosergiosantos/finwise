# Validação Zod para Saída de IA

Use um schema próximo ao código consumidor:

```ts
const aiResultSchema = z.object({
  categoryName: z.string().min(1),
  subCategoryName: z.string().optional(),
  confidence: z.number().min(0).max(1),
});
```

Fluxo de parse recomendado:

1. Localize os delimitadores JSON.
2. `JSON.parse` dentro de `try/catch`.
3. Valide com `schema.safeParse`.
4. Registre um aviso conciso em caso de falha.
5. Retorne um fallback conservador.

Não confie em IDs, categorias, datas, valores ou scores de confiança diretamente do modelo.
Resolva IDs contra valores permitidos do banco de dados sempre que possível.

Para categorização de importações:

- `categoryId` e `subCategoryId` retornados pela IA são sugestões; valide ambos contra o catálogo permitido do usuário.
- Garanta que a subcategoria pertence à categoria antes de devolver o resultado ao controller ou frontend.
- Normalize ou aplique fallback antes de expor a resposta de parse, para que `/invoices/parse` entregue IDs persistíveis quando a linha for válida.
- Se não houver par válido de categoria/subcategoria, bloqueie a persistência em vez de salvar `null`.
