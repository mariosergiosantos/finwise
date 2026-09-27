import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma-admin';
import bcrypt from 'bcrypt';
import {
  assertAdminSeedCredentialsAllowed,
  DEFAULT_ADMIN_SEED_EMAIL,
  DEFAULT_ADMIN_SEED_PASSWORD,
} from '../src/lib/admin-seed-guard';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const email = process.env.ADMIN_SEED_EMAIL ?? DEFAULT_ADMIN_SEED_EMAIL;
  const password = process.env.ADMIN_SEED_PASSWORD ?? DEFAULT_ADMIN_SEED_PASSWORD;

  // Achado 1 do pentest 2026-09-26: recusa (lança, saída != 0 via .catch abaixo)
  // criar o admin com as credenciais públicas padrão em NODE_ENV=production.
  assertAdminSeedCredentialsAllowed({ nodeEnv: process.env.NODE_ENV, email, password });

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin já existe: ${email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.adminUser.create({
    data: {
      email,
      passwordHash,
      role: 'SUPERADMIN',
      isActive: true,
    },
  });

  console.log(`✅ Admin criado: ${admin.email} (${admin.role}) — ID: ${admin.id}`);
  console.log('⚠️  Troque a senha após o primeiro login em produção!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => Promise.all([prisma.$disconnect(), pool.end()]));
