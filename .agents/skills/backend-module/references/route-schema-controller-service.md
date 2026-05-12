# Rota, Schema, Controller, Service

Checklist de rota:

- Use `const typedApp = app.withTypeProvider<ZodTypeProvider>()`.
- Adicione `verifyJWT` para rotas protegidas.
- Inclua `tags`, `summary` e `security` nos schemas de rota.
- Anexe schemas de `body`, `querystring` e `params` onde aplicável.
- Coloque rate limits em rotas públicas, de upload, de auth e de custo de IA.

Checklist de schema:

- Prefira schemas Zod exportados de `<domain>.schema.ts`.
- Use `.describe()` para campos de API pública.
- Use `z.coerce.number()` apenas quando a coerção de querystring for intencional.
- Reutilize `idParamSchema`, `paginationSchema` e schemas de data de `src/lib/schemas.ts`.

Checklist de controller:

- Faça parse explícito dos inputs da requisição com os mesmos schemas usados pelas rotas.
- Derive `userId` de `request.user.sub`.
- Retorne 404 para recursos do usuário não encontrados.
- Retorne 201 para create e 204 para delete bem-sucedido.
- Deixe erros inesperados propagar para o handler global de erros.

Checklist de service:

- Mantenha filtros Prisma explícitos.
- Nunca atualize ou exclua apenas por `id` para dados do usuário.
- Evite carregar datasets sem limites a menos que o endpoint precise explicitamente de todas as linhas.
