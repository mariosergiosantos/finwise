import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma-admin';

// Client do admin_db — apenas AdminUser e AdminAuditLog
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
export const adminPrisma = new PrismaClient({ adapter });
