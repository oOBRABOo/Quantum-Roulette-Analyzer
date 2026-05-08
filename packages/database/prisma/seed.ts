import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  await prisma.provider.upsert({ where: { slug: 'evolution' }, update: {}, create: { slug: 'evolution', name: 'Evolution', status: 'active' } });
  await prisma.provider.upsert({ where: { slug: 'pragmatic' }, update: {}, create: { slug: 'pragmatic', name: 'Pragmatic', status: 'active' } });
  await prisma.provider.upsert({ where: { slug: 'betco' }, update: {}, create: { slug: 'betco', name: 'Betco', status: 'active' } });
  await prisma.plan.create({ data: { name: 'Pro', price: '97.00', billingCycle: 'monthly', featuresJson: ['dashboard','signals','reports'] } }).catch(() => {});
  await prisma.strategy.upsert({ where: { slug: 'fusion' }, update: {}, create: { slug: 'fusion', name: 'Fusion', version: '1.0.0', configJson: { enabled: true } } });
}
main().finally(() => prisma.$disconnect());
