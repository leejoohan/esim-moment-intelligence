import type { PrismaClient } from '@prisma/client';
import { createOrder, importMockMarketplaceOrders, settleSeedOrder, requestRefund, updateRefund } from '../src/operations.js';

// ID-based seed scenarios are deterministic; rerunning seed never rewrites or re-fulfills existing orders.
async function findWebVariant(db: PrismaClient, countryCode = 'TH', allowance = '1GB', days = 7) {
  const variation = await db.variation.findFirst({ where: { channel: 'WEB', listing: { status: 'PUBLISHED' },
    product: { countryCode, allowance, days, type: 'DAILY_PACK' } } });
  if (!variation) throw new Error(`Missing seeded website variation: ${countryCode} ${allowance} ${days}d`);
  return variation;
}
function ago(days: number) { return new Date(Date.now() - days * 86400_000); }
type SeedWebOptions = { externalId: string; customerName: string; email: string; quantity: number; countryCode?: string; allowance?: string; days?: number; date?: Date; refund?: boolean; activated?: boolean };
async function seedWeb(db: PrismaClient, {externalId, customerName, email, quantity, countryCode = 'TH', allowance='1GB', days=7, date=ago(0), refund=false, activated=false}: SeedWebOptions) {
  const existing = await db.order.findUnique({ where: { channel_externalId: { channel: 'WEB', externalId } } });
  if (existing) return null;
  const variation = await findWebVariant(db, countryCode, allowance, days);
  const order = await createOrder({ channel: 'WEB', externalId, customerName, email, items: [{ variationId: variation.id, quantity }], createdAt: date }, {db, trusted: true});
  await settleSeedOrder(order.id, {db});
  if (activated) await db.esimUnit.updateMany({ where: { orderId: order.id, ordinal: 1, status: 'ISSUED' }, data: { activation: 'INUSE' } });
  if (refund) {
    const unit = await db.esimUnit.findFirst({ where: { orderId: order.id, ordinal: quantity } });
    if (!unit) throw new Error('Missing seeded eSIM unit');
    const requested = await requestRefund({ orderId: order.id, unitId: unit.id, reason: 'Travel plans changed before activation', buyerRefundMyr: Number(unit.priceMyr) }, {db});
    await updateRefund(requested.id, {status:'COMPLETED', buyerRefundMyr:Number(unit.priceMyr), providerCreditUsd:Math.min(2,Number(unit.costUsd)), note:'Mock manual provider credit recorded by support.'}, {db});
  }
  return order;
}

export async function seedOrders(db: PrismaClient) {
  // Three eSIMs in one order; one has been used, one ready to install and one partially refunded.
  await seedWeb(db, {externalId: 'WEB-261216-1008', customerName:'Mei Tan', email:'mei.tan@example.com', quantity:3, activated:true, refund:true});
  await seedWeb(db, {externalId: 'WEB-261216-1007', customerName:'Amir Rahman', email:'amir@example.com', quantity:1, date:ago(2)});
  await seedWeb(db, {externalId: 'WEB-261216-1006', customerName:'Jason Lim', email:'jason@example.com', quantity:2, date:ago(3), countryCode:'SG'});
  await seedWeb(db, {externalId: 'WEB-261216-1005', customerName:'Alicia Lee', email:'alicia@example.com', quantity:2, date:ago(5), countryCode:'CN'});
  // Fixture marketplace imports share the exact same intake and per-unit state machine.
  for (const channel of ['SHOPEE', 'LAZADA']) {
    const batch = await importMockMarketplaceOrders(channel, { db });
    for (const order of batch.orders.filter(o => batch.createdIds.includes(o.id))) {
      const defer = order.externalId.endsWith('8624') ? [2] : order.externalId.endsWith('4811') ? [1] : [];
      await settleSeedOrder(order.id, {db, deferOrdinals:defer});
      // Before-use cancellation, provider full credit; actual fees still reduce profit.
      if (order.externalId.endsWith('8622')) {
        const unit = await db.esimUnit.findFirst({ where: { orderId: order.id, ordinal: 1 } });
        if (unit?.status === 'ISSUED') {
          const refund = await requestRefund({orderId:order.id, unitId:unit.id, reason:'Cancelled before activation'}, {db});
          await updateRefund(refund.id, {status:'COMPLETED', buyerRefundMyr:Number(unit.priceMyr), providerCreditUsd:Number(unit.costUsd), note:'Mock full manual provider credit'}, {db});
        }
      }
      // After-use refund with zero provider credit.
      if (order.externalId.endsWith('4810')) {
        const unit = await db.esimUnit.findFirst({ where: { orderId: order.id, ordinal: 1 } });
        if (unit?.status === 'ISSUED') {
          await db.esimUnit.update({where:{id:unit.id},data:{activation:'INUSE'}});
          const amount = Math.round(Number(unit.priceMyr) * 100 * 0.35) / 100;
          const refund = await requestRefund({orderId:order.id, unitId:unit.id, reason:'Connectivity issue after using plan for two days',buyerRefundMyr:amount},{db});
          await updateRefund(refund.id, {status:'COMPLETED',buyerRefundMyr:amount,providerCreditUsd:0,note:'Mock provider credited zero after use'}, {db});
        }
      }
      // A pending request exemplifies a separate buyer refund and outstanding provider credit.
      if (order.externalId.endsWith('4812')) {
        const unit = await db.esimUnit.findFirst({ where: { orderId: order.id, ordinal: 1 } });
        if (unit?.status === 'ISSUED') {
          await requestRefund({orderId:order.id,unitId:unit.id,reason:'Buyer requested cancellation before issuing to traveler'}, {db});
        }
      }
    }
  }
  console.log('Mock orders seeded:', await db.order.count(), 'orders,', await db.esimUnit.count(), 'individual eSIMs,', await db.refund.count(), 'refunds');
}
