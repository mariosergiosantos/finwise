# Padrao de Modulo

Arquivos esperados do modulo:

```text
src/modules/<domain>/
  <domain>.routes.ts
  <domain>.controller.ts
  <domain>.schema.ts
  <domain>.service.ts
  <domain>.controller.test.ts
  <domain>.service.test.ts
```

Nem todo modulo atualmente possui todos os arquivos. Adicione as camadas faltantes quando a mudanca introduzir logica de negocio reutilizavel ou comportamento de query repetido.

Controllers podem acessar o Prisma diretamente em modulos mais antigos. Para novo comportamento complexo, prefira um service e mantenha o controller fino.

Services devem ser classes. Se contiverem logica de negocio significativa, decore-os com:

```ts
@Logged('DomainName')
export class DomainService {
  private logger!: ContextualLogger;
}
```

Registre novas rotas em `src/app.ts` com um prefixo estavel e tag Swagger.

## Clean Code e SOLID no modulo

- Use responsabilidade unica como criterio para decidir quando extrair um service ou colaborador.
- Nao crie abstracoes genericas antes de existir repeticao ou variacao real.
- Mantenha nomes de arquivos, classes e metodos alinhados ao dominio.
- Se o controller estiver validando, transformando, autorizando, persistindo e montando resposta demais, a fronteira do modulo esta errada.
