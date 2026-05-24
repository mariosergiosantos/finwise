import { prisma } from '../src/lib/prisma';

async function main() {
  console.log('No default seed configured for wealth-service.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
