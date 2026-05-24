import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma-billing';

// Client do billing_db — acesso com role restrito (planos, promoções, cupons, assinaturas)
// Não tem acesso a auth_db, core_db nem a qualquer outra base de usuários.
const billingPool = new Pool({ connectionString: process.env.BILLING_DB_URL });
const billingAdapter = new PrismaPg(billingPool);
export const billingPrisma = new PrismaClient({ adapter: billingAdapter });
