import { prisma } from '../src/db.js';
import { seedCatalogue } from './seed-catalogue.js';
import { seedOrders } from './seed-orders.js';

try {
  await seedCatalogue(prisma);
  await seedOrders(prisma);
  const [products, listings, orders] = await Promise.all([
    prisma.providerProduct.count(), prisma.listing.count(), prisma.order.count()
  ]);
  console.log(`Seed complete: ${products} provider products, ${listings} listings, ${orders} orders. Existing records preserved.`);
} catch (error) {
  console.error('Seed failed:', error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
