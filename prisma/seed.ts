import { PrismaClient } from '../src/generated/prisma-admin';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_SEED_EMAIL ?? 'admin@finwise.local';
  const password = process.env.ADMIN_SEED_PASSWORD ?? 'Admin@123456';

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
  .finally(() => prisma.$disconnect());
