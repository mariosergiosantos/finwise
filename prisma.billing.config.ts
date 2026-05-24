import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Config secundária — usa billing_db (BILLING_DB_URL) com role restrito
// O admin-service acessa o billing_db apenas para leitura/escrita de planos, promoções e cupons.
export default defineConfig({
  schema: 'prisma/billing-schema.prisma',
  datasource: {
    url: process.env['BILLING_DB_URL'],
  },
});
