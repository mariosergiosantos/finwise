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
