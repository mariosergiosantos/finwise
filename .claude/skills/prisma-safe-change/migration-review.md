# Revisão de Migração

Antes de aceitar SQL de migração:

- Verifique mudanças destrutivas: drops, mudanças de tipo, adições não-nulas.
- Forneça valores padrão ou backfill ao adicionar colunas obrigatórias.
- Verifique nomes de índices e comportamento de unicidade.
- Mantenha migrações determinísticas.
- Não edite migrações históricas que possam já estar aplicadas fora de um cenário de reset local.

Após a migração:

```bash
npx prisma generate
npm run build
```
