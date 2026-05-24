import bcrypt from 'bcrypt';
import { prisma } from '../src/lib/prisma';

async function main() {
  const email = 'admin@auth-service.local';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return;
  }

  await prisma.user.create({
    data: {
      email,
      password: await bcrypt.hash('changeme123', 10),
      termsAcceptedAt: new Date(),
      termsVersion: 'seed',
      profile: {
        create: {
          displayName: 'Auth Service Seed',
        },
      },
    },
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
