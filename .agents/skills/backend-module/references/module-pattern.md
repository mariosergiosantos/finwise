# Module Pattern

Expected module files:

```text
src/modules/<domain>/
  <domain>.routes.ts
  <domain>.controller.ts
  <domain>.schema.ts
  <domain>.service.ts
  <domain>.controller.test.ts
  <domain>.service.test.ts
```

Not every module currently has every file. Add missing layers when the change introduces reusable business logic or repeated query behavior.

Controllers may currently access Prisma directly in older modules. For new complex behavior, prefer a service and keep the controller thin.

Services should be classes. If they contain meaningful business logic, decorate them with:

```ts
@Logged('DomainName')
export class DomainService {
  private logger!: ContextualLogger;
}
```

Register new routes in `src/app.ts` with a stable prefix and Swagger tag.
