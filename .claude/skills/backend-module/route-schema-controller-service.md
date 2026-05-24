# Rota, Schema, Controller, Service

Checklist de rota:

- Use `const typedApp = app.withTypeProvider<ZodTypeProvider>()`.
- Adicione `verifyJWT` para rotas protegidas.
- Inclua `tags`, `summary` e `security` nos schemas de rota.
- Anexe schemas de `body`, `querystring` e `params` onde aplicavel.
- Coloque rate limits em rotas publicas, de upload, de auth e de custo de IA.
- Mantenha a rota como declaracao de transporte; nao enterre regra de negocio nela.

Checklist de schema:

- Prefira schemas Zod exportados de `<domain>.schema.ts`.
- Use `.describe()` para campos de API publica.
- Use `z.coerce.number()` apenas quando a coercao de querystring for intencional.
- Reutilize `idParamSchema`, `paginationSchema` e schemas de data de `src/lib/schemas.ts`.

Checklist de controller:

- Faca parse explicito dos inputs da requisicao com os mesmos schemas usados pelas rotas.
- Derive `userId` de `request.user.sub`.
- Retorne 404 para recursos do usuario nao encontrados.
- Retorne 201 para create e 204 para delete bem-sucedido.
- Deixe erros inesperados propagar para o handler global de erros.
- Mantenha a camada HTTP fina: sem regras extensas de negocio, sem orquestracao excessiva e sem helpers genericos desnecessarios.

Checklist de service:

- Mantenha filtros Prisma explicitos.
- Nunca atualize ou exclua apenas por `id` para dados do usuario.
- Evite carregar datasets sem limites a menos que o endpoint precise explicitamente de todas as linhas.
- Mantenha cada service ou metodo com uma responsabilidade clara e dependencias explicitas.
