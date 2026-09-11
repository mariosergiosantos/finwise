# Mocks

Localizações de mocks compartilhados:

- `src/test/mocks/prisma.mock.ts`
- `src/test/mocks/fastify.mock.ts`
- `src/test/mocks/ai-adapter.mock.ts`

Diretrizes:

- Resete mocks no `beforeEach`.
- Faça mock apenas dos métodos do modelo usados pelo teste.
- Prefira IDs, datas e valores decimais realistas.
- Teste casos inválidos e vazios, não apenas sucesso.
