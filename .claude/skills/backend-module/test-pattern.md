# Padrão de Testes

Use o menor teste que comprove o comportamento:

- Mudança no controller: atualize `<domain>.controller.test.ts`.
- Mudança no service: atualize `<domain>.service.test.ts`.
- Schema de rota, hook de auth, rate limit ou ciclo de vida do plugin: adicione ou atualize `src/test/integration/*.test.ts`.
- Mudança em lib compartilhada: atualize o `src/lib/*.test.ts` correspondente.

Mocking:

- Prefira mocks compartilhados de `src/test/mocks/`.
- Mock do Prisma na fronteira do módulo.
- Mock de IA através de `aiAdapter.generate`; não faça mock de clientes de provedores diretamente.

Asserções:

- Afirme escopo do usuário nas chamadas ao Prisma.
- Afirme status da resposta e body da resposta para caminhos de erro.
- Cubra falhas de validação quando o comportamento do schema mudar.
- Cubra resultado vazio, não encontrado, proibido, conflito e caminhos de sucesso quando relevante.

Comandos:

```bash
npm test -- <path-or-pattern>
npm run test:integration -- <path-or-pattern>
npm run build
```
