import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/billing-client';

const pool = new Pool({ connectionString: process.env.BILLING_DB_URL });
const adapter = new PrismaPg(pool);

export const billingPrisma = new PrismaClient({ adapter });
