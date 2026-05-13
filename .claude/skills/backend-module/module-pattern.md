# Padrão de Módulo

Arquivos esperados do módulo:

```text
src/modules/<domain>/
  <domain>.routes.ts
  <domain>.controller.ts
  <domain>.schema.ts
  <domain>.service.ts
  <domain>.controller.test.ts
  <domain>.service.test.ts
```

Nem todo módulo atualmente possui todos os arquivos. Adicione as camadas faltantes quando a mudança introduzir lógica de negócio reutilizável ou comportamento de query repetido.

Controllers podem acessar o Prisma diretamente em módulos mais antigos. Para novo comportamento complexo, prefira um service e mantenha o controller fino.

Services devem ser classes. Se contiverem lógica de negócio significativa, decore-os com:

```ts
@Logged('DomainName')
export class DomainService {
  private logger!: ContextualLogger;
}
```

Registre novas rotas em `src/app.ts` com um prefixo estável e tag Swagger.
