import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Config padrão — usa admin_db (DATABASE_URL)
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
