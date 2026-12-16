import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { prisma } from './db.js';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { Router } from './server.js';
import { deriveOrderStatus, serializeOrder, serializeUnit, serializeRefund, sanitizePayload, providerSignature, mockPurchaseResponse } from './operations-logic.js';
export { calculateProfit, deriveOrderStatus, serializeOrder, serializeRefund, providerSignature, mockPurchaseResponse } from './operations-logic.js';

const CHANNELS = ['WEB', 'SHOPEE', 'LAZADA'] as const;
type Channel = (typeof CHANNELS)[number];
type DbOptions = { db?: PrismaClient };
type BuyerOptions = DbOptions & { buyerEmail?: unknown };
const isChannel = (value: string): value is Channel => CHANNELS.some(channel => channel === value);
const isMarketplaceChannel = (value: string): value is 'SHOPEE' | 'LAZADA' => value === 'SHOPEE' || value === 'LAZADA';
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const asRecord = (value: unknown): Record<string, unknown> => isRecord(value) ? value : {};
const FINANCE = { WEB: 'Website payment receipt (mock)', SHOPEE: 'Shopee escrow amount (mock)', LAZADA: 'Lazada finance transactions (mock)' };
const ACK = { code: '0000', msg: 'success' };
const ORDER_INCLUDE = { units: { orderBy: { ordinal: 'asc' } }, refunds: true } satisfies Prisma.OrderInclude;
const ORDER_DETAIL_INCLUDE = { ...ORDER_INCLUDE, events: { orderBy: { createdAt: 'desc' } } } satisfies Prisma.OrderInclude;
type OrderWithItems = Prisma.OrderGetPayload<{include: typeof ORDER_INCLUDE}>;
type UnitWithOrder = Prisma.EsimUnitGetPayload<{include: {order: true; product: true}}>;
const round = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const n = (value: unknown) => Number(value ?? 0);
const sha = (value: string) => createHash('sha256').update(String(value)).digest('hex');
const errorCode = (error: unknown) => isRecord(error) ? error.code : undefined;
const uniqueConflict = (error: unknown) => errorCode(error) === 'P2002';
// Read-committed plus the order-row lock in refreshOrderStatus avoids stale
// aggregate statuses when multiple unit/provider callbacks arrive concurrently.
async function transaction<T>(db: PrismaClient, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await db.$transaction(fn, { isolationLevel: 'ReadCommitted' }); }
    catch (error) {
      if (errorCode(error) !== 'P2034' || attempt >= 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 10 * (attempt + 1)));
    }
  }
}
function failure(message: string, status = 400) {
  return Object.assign(new Error(message), { status });
}
function requiredText(value: unknown, label: string, max = 180) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw failure(`${label} is required (maximum ${max} characters)`);
  return value.trim();
}
function normalizedEmail(value: unknown) {
  const email = requiredText(value, 'Email', 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw failure('Enter a valid email address');
  return email;
}
function money(value: unknown, label: string, max: number) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean' || !Number.isFinite(Number(value))) throw failure(`${label} must be a valid amount`);
  const numeric = Number(value);
  if (numeric < 0 || numeric > max || Math.abs(numeric * 100 - Math.round(numeric * 100)) > 0.000001) throw failure(`${label} must be between 0 and ${max.toFixed(2)} (maximum two decimal places)`);
  return round(numeric);
}
function orderLookup(channel: string, externalId: string) { return { channel_externalId: { channel, externalId } }; }
async function fetchOrder(db: PrismaClient, id: string, buyerEmail?: string) {
  const order = await db.order.findFirst({
    where: { OR: [{ id }, { externalId: id }], ...(buyerEmail && { channel: 'WEB', email: buyerEmail }) },
    include: ORDER_DETAIL_INCLUDE,
  });
  if (!order) throw failure('Order not found', 404);
  return order;
}
async function refreshOrderStatus(tx: Prisma.TransactionClient, orderId: string) {
  // Take a write lock before reading individual statuses; another unit callback
  // waits here, then computes the order state from the latest committed rows.
  await tx.order.update({ where: { id: orderId }, data: { updatedAt: new Date() } });
  const units = await tx.esimUnit.findMany({ where: { orderId }, select: { status: true } });
  return tx.order.update({ where: { id: orderId }, data: { status: deriveOrderStatus(units) } });
}

function normalizeItems(items: unknown) {
  if (!Array.isArray(items) || !items.length || items.length > 30) throw failure('Add between 1 and 30 product selections');
  const merged = new Map<string, number>();
  for (const item of items) {
    if (!isRecord(item)) throw failure('Invalid item');
    const id = requiredText(item.variationId, 'Variation', 180);
    if (typeof item.quantity !== 'number' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50) throw failure('Quantity must be an integer from 1 to 50');
    merged.set(id, (merged.get(id) ?? 0) + item.quantity);
  }
  if ([...merged.values()].reduce((sum, count) => sum + count, 0) > 50) throw failure('Maximum 50 eSIM units per order');
  return merged;
}
function sameItems(order: OrderWithItems, items: ReadonlyMap<string, number>) {
  const existing = new Map<string | null, number>();
  for (const unit of order.units) existing.set(unit.variationId, (existing.get(unit.variationId) ?? 0) + 1);
  return existing.size === items.size && [...items].every(([id, quantity]) => existing.get(id) === quantity);
}
function verifyIdempotentOrder(order: OrderWithItems, email: string, items: ReadonlyMap<string, number>) {
  if (order.email !== email || !sameItems(order, items)) throw failure('Order reference is already in use with different details', 409);
  return order;
}
export async function createOrder(input: unknown, { db = prisma, trusted = false }: DbOptions & { trusted?: boolean } = {}) {
  if (!isRecord(input)) throw failure('Order request body required');
  const channel = String(input.channel ?? 'WEB').toUpperCase();
  if (!isChannel(channel)) throw failure('Unsupported order channel');
  if (channel !== 'WEB' && !trusted) throw failure('Marketplace orders must arrive through the mock integration', 403);
  const externalId = input.externalId ? requiredText(input.externalId, 'External order reference', 100) : `${channel}-${randomUUID()}`;
  const customerName = requiredText(input.customerName, 'Customer name');
  const email = normalizedEmail(input.email);
  const items = normalizeItems(input.items);
  const where = orderLookup(channel, externalId);
  // External ID is the intake idempotency key. The database's unique index resolves simultaneous submissions.
  const existing = await db.order.findUnique({ where, include: ORDER_INCLUDE });
  if (existing) return serializeOrder(verifyIdempotentOrder(existing, email, items));
  let order: OrderWithItems;
  try {
    order = await transaction(db, async tx => {
      const replay = await tx.order.findUnique({ where, include: ORDER_INCLUDE });
      if (replay) return verifyIdempotentOrder(replay, email, items);
      const settings = await tx.settings.findUnique({ where: { id: 'global' } });
      const fxRate = n(settings?.fxRate ?? 4);
      const variations = await tx.variation.findMany({ where: { id: { in: [...items.keys()] }, channel }, include: { listing: true, product: true } });
      if (variations.length !== items.size || variations.some(variation => variation.listing.status !== 'PUBLISHED')) throw failure('One or more selected products are unavailable for this channel', 409);
      const unitData: (Prisma.EsimUnitUncheckedCreateWithoutOrderInput & { priceMyr: number })[] = [];
      let ordinal = 0;
      for (const variation of variations) {
        for (let index = 0; index < (items.get(variation.id) ?? 0); index++) {
          unitData.push({
            variationId: variation.id, productId: variation.productId, ordinal: ++ordinal, productName: variation.product.name,
            country: variation.product.country, allowance: variation.product.allowance, days: variation.product.days,
            priceMyr: n(variation.priceMyr), costUsd: n(variation.product.costUsd), fxRate,
            idempotencyKey: randomUUID(), status: 'QUEUED', deliveryStatus: 'PENDING',
          });
        }
      }
      const grossMyr = round(unitData.reduce((sum, unit) => sum + unit.priceMyr, 0));
      // Public website price and fees are never accepted from browser input.
      // Internal dummy marketplace orders can carry settlement fees from the mock finance response.
      const feesMyr = channel !== 'WEB' && trusted && input.feesMyr != null ? money(input.feesMyr, 'Marketplace fees', grossMyr) : 0;
      const createdAt = input.createdAt instanceof Date ? input.createdAt :
        typeof input.createdAt === 'number' || typeof input.createdAt === 'string' ? new Date(input.createdAt) : undefined;
      const created = await tx.order.create({ data: {
        externalId, channel, customerName, email, grossMyr, feesMyr, financeSource: FINANCE[channel],
        units: { create: unitData }, status: 'PROCESSING',
        ...(trusted && input.createdAt && createdAt && !isNaN(createdAt.getTime()) ? { createdAt } : {}),
      }, include: ORDER_INCLUDE });
      await tx.webhookEvent.create({ data: { eventKey: `intake:${channel}:${externalId}`, source: channel, type: 'ORDER_RECEIVED',
        reference: externalId, status: 'PROCESSED', orderId: created.id, payload: { quantity: unitData.length, externalId, channel } } });
      return created;
    });
  } catch (error) {
    if (!uniqueConflict(error)) throw error;
    const replay = await db.order.findUnique({ where, include: ORDER_INCLUDE });
    if (!replay) throw error;
    order = verifyIdempotentOrder(replay, email, items);
  }
  return serializeOrder(order);
}

function validProviderSignature(body: Record<string, unknown>) {
  const sign = body?.sign;
  if (typeof sign !== 'string' || !/^[0-9a-f]{32}$/.test(sign)) return false;
  return timingSafeEqual(Buffer.from(sign, 'hex'), Buffer.from(providerSignature(body), 'hex'));
}
function signMock(body: Record<string, unknown>) { return { ...body, sign: providerSignature(body) }; }
function buildMockCallback(unit: UnitWithOrder, fail = false) {
  const digest = sha(unit.idempotencyKey);
  const suffix = BigInt('0x' + digest.slice(0, 12)).toString().padStart(16, '0').slice(-16);
  const orderNo = unit.providerOrderNo ?? mockPurchaseResponse(unit.idempotencyKey).data.orderNo;
  return signMock({ code: fail ? '5044' : '0000', msg: fail ? 'Mock provider has no card available' : 'success',
    timestamp: new Date().toISOString(), data: { eventType: 1, businessType: 'ESIM', idempotencyKey: unit.idempotencyKey,
      orderInfo: { orderNo, channelOrderNo: unit.order.externalId + '-' + unit.ordinal,
        ...(fail ? {} : { iccid: '8997' + suffix, qrCode: `LPA:1$mock.provider.invalid$DEMO-${digest.slice(0, 32).toUpperCase()}` }) } } });
}

export async function handleProviderWebhook(body: unknown, { db = prisma }: DbOptions = {}) {
  if (!isRecord(body) || !validProviderSignature(body)) throw failure('Invalid provider webhook signature', 401);
  const data = asRecord(body.data);
  if (n(data.eventType) !== 1) {
    // Signed profile/order notifications may be retained for diagnostics; issuance only uses eventType 1.
    const key = 'provider:unsupported:' + sha(JSON.stringify(sanitizePayload(body)));
    await db.webhookEvent.upsert({ where: { eventKey: key }, create: { eventKey: key, source: 'PROVIDER', type: `EVENT_${data.eventType ?? 'UNKNOWN'}`, reference: 'n/a', status: 'IGNORED', payload: sanitizePayload(body) }, update: {} });
    return ACK;
  }
  const idem = typeof data.idempotencyKey === 'string' && data.idempotencyKey.length <= 64 ? data.idempotencyKey : null;
  const info = asRecord(data.orderInfo);
  const incomingSuccess = body.code === '0000';
  const issue = typeof info.iccid === 'string' && /^\d{19,20}$/.test(info.iccid) && typeof info.qrCode === 'string' && info.qrCode.startsWith('LPA:1$') && typeof info.orderNo === 'string'
    ? { iccid: info.iccid, qrCode: info.qrCode, providerOrderNo: info.orderNo } : null;
  const validIssue = !incomingSuccess || issue !== null;
  // Different error outcomes get separate events. Exact/equivalent duplicates don't update/deliver again.
  const eventKey = 'provider:issue:' + sha(JSON.stringify([idem, body.code, info.orderNo ?? null, info.iccid ?? null, validIssue]));
  try {
    await transaction(db, async tx => {
      const seen = await tx.webhookEvent.findUnique({ where: { eventKey } });
      if (seen) return;
      const unit = idem ? await tx.esimUnit.findUnique({ where: { idempotencyKey: idem } }) : null;
      const log = { eventKey, source: 'PROVIDER', type: incomingSuccess ? 'ORDER_ISSUED' : 'ORDER_FAILED',
        reference: idem ?? 'unknown', orderId: unit?.orderId ?? null, status: 'IGNORED', payload: sanitizePayload(body) };
      if (!unit || !validIssue || (unit.providerOrderNo && info.orderNo && unit.providerOrderNo !== info.orderNo)) {
        await tx.webhookEvent.create({ data: { ...log, status: !unit ? 'UNMATCHED' : 'REVIEW_REQUIRED' } });
        return;
      }
      if (incomingSuccess && issue) {
        // Conditional update protects against races and later duplicate/failure callbacks.
        const change = await tx.esimUnit.updateMany({ where: { id: unit.id, status: { in: ['QUEUED', 'PROCESSING', 'FAILED'] } }, data: {
          status: 'ISSUED', activation: 'NOT_ACTIVE', ...issue, deliveryStatus: 'DELIVERED',
        } });
        if (change.count) {
          await tx.webhookEvent.create({ data: { ...log, status: 'PROCESSED' } });
          // In this demo exposing the stored LPA in the buyer portal is delivery. No emails are actually sent.
          await tx.webhookEvent.upsert({ where: { eventKey: `delivery:${unit.id}` }, create: { eventKey: `delivery:${unit.id}`,
            orderId: unit.orderId, source: 'SYSTEM', type: 'ESIM_DELIVERED', reference: unit.id, status: 'PROCESSED', payload: { unitId: unit.id, method: 'CUSTOMER_PORTAL' } }, update: {} });
        } else {
          // If a cancellation raced the provider, record the actual cost but never resurrect QR/delivery.
          const late = await tx.esimUnit.updateMany({ where: { id: unit.id, status: 'REFUNDED', iccid: null }, data: { ...issue, qrCode: null, deliveryStatus: 'BLOCKED' } });
          await tx.webhookEvent.create({ data: { ...log, status: late.count ? 'REFUNDED_LATE_ISSUE' : 'DUPLICATE_IGNORED' } });
        }
      } else {
        const change = await tx.esimUnit.updateMany({ where: { id: unit.id, status: { in: ['QUEUED', 'PROCESSING'] } }, data: { status: 'FAILED', deliveryStatus: 'PENDING', ...(typeof info.orderNo === 'string' && info.orderNo ? { providerOrderNo: info.orderNo } : {}) } });
        await tx.webhookEvent.create({ data: { ...log, status: change.count ? 'PROCESSED' : 'DUPLICATE_IGNORED' } });
      }
      await refreshOrderStatus(tx, unit.orderId);
    });
  } catch (error) {
    // Transaction rolled back if another delivery took this event key simultaneously.
    // Only treat a genuine duplicate of this event as acknowledged, never swallow unrelated integrity errors.
    if (!uniqueConflict(error) || !await db.webhookEvent.findUnique({ where: { eventKey } })) throw error;
  }
  return ACK;
}

// Durable pending work is represented by units in the database, not timers.
// A crash between accepting and calling back leaves a PROCESSING row to resume on the next poll.
async function acceptUnit(unit: UnitWithOrder, db: PrismaClient) {
  const mock = mockPurchaseResponse(unit.idempotencyKey); // same UUID => same purchase on every retry
  await transaction(db, async tx => {
    const accepted = await tx.esimUnit.updateMany({ where: { id: unit.id, status: 'QUEUED' }, data: { status: 'PROCESSING', providerOrderNo: mock.data.orderNo } });
    if (accepted.count) {
      await tx.webhookEvent.upsert({ where: { eventKey: `purchase:${unit.idempotencyKey}` }, create: {
        eventKey: `purchase:${unit.idempotencyKey}`, source: 'PROVIDER', type: 'PURCHASE_ACCEPTED', reference: mock.data.orderNo,
        status: 'PROCESSING', orderId: unit.orderId, payload: { productCode: unit.product.code, channelOrderNo: unit.order.externalId + '-' + unit.ordinal, idempotencyKey: unit.idempotencyKey, orderNo: mock.data.orderNo },
      }, update: { status: 'PROCESSING' } });
      await refreshOrderStatus(tx, unit.orderId);
    }
  });
}
async function completeUnit(unit: UnitWithOrder, db: PrismaClient) {
  // Named seed/reference FAIL once (then retry works). The failure event remains durable across restarts.
  const previousFailure = await db.webhookEvent.findFirst({ where: { reference: unit.idempotencyKey, type: 'ORDER_FAILED' } });
  const fail = unit.order.externalId.includes('FAIL') && unit.ordinal === 1 && !previousFailure;
  return handleProviderWebhook(buildMockCallback(unit, fail), { db });
}
export async function settleSeedOrder(orderId: string, { db = prisma, deferOrdinals = [] }: DbOptions & {deferOrdinals?: number[]} = {}) {
  const units = await db.esimUnit.findMany({ where: { orderId, status: 'QUEUED' }, include: { order: true, product: true }, orderBy: { ordinal: 'asc' } });
  for (const unit of units) {
    await acceptUnit(unit, db);
    if (!deferOrdinals.includes(unit.ordinal)) {
      const accepted = await db.esimUnit.findUnique({ where: { id: unit.id }, include: { order: true, product: true } });
      if (accepted?.status === 'PROCESSING') await completeUnit(accepted, db);
    }
  }
}
let processing = false;
export async function processFulfilment({ db = prisma, force = false }: DbOptions & {force?: boolean} = {}) {
  if (processing && db === prisma) return { busy: true, accepted: 0, callbacks: 0 };
  if (db === prisma) processing = true;
  let accepted = 0, callbacks = 0;
  try {
    const pending = await db.esimUnit.findMany({ where: { status: 'PROCESSING', ...(!force && { updatedAt: { lte: new Date(Date.now() - 1000) } }) },
      include: { order: true, product: true }, orderBy: { updatedAt: 'asc' }, take: 30 });
    for (const unit of pending) { await completeUnit(unit, db); callbacks++; }
    const queued = await db.esimUnit.findMany({ where: { status: 'QUEUED' }, include: { order: true, product: true }, orderBy: { createdAt: 'asc' }, take: 30 });
    for (const unit of queued) { await acceptUnit(unit, db); accepted++; }
    return { accepted, callbacks };
  } finally {
    if (db === prisma) processing = false;
  }
}
export function startFulfilmentWorker(intervalMs = 1600) {
  const timer = setInterval(() => processFulfilment().catch(error => console.error('Fulfilment worker:', error instanceof Error ? error.message : String(error))), intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

export async function retryUnit(id: string, { db = prisma }: DbOptions = {}) {
  const unit = await db.esimUnit.findUnique({ where: { id } });
  if (!unit) throw failure('eSIM unit not found', 404);
  if (unit.status !== 'FAILED') throw failure('Only failed units may be retried', 409);
  await transaction(db, async tx => {
    const change = await tx.esimUnit.updateMany({ where: { id, status: 'FAILED' }, data: { status: 'QUEUED', deliveryStatus: 'PENDING' } });
    if (!change.count) throw failure('Unit has already been retried', 409);
    await tx.webhookEvent.create({ data: { eventKey: `retry:${id}:${randomUUID()}`, source: 'SYSTEM', type: 'PURCHASE_RETRY', reference: unit.idempotencyKey,
      orderId: unit.orderId, status: 'QUEUED', payload: { unitId: id, sameIdempotencyKey: true } } });
    await refreshOrderStatus(tx, unit.orderId);
  });
  return serializeUnit(await db.esimUnit.findUniqueOrThrow({ where: { id } }), { redactQr: true });
}

export async function requestRefund(body: unknown, { db = prisma, buyerEmail }: BuyerOptions = {}) {
  const input = asRecord(body);
  const orderId = requiredText(input?.orderId, 'Order ID'), unitId = requiredText(input?.unitId, 'eSIM unit ID');
  const reason = requiredText(input?.reason, 'Reason', 1000);
  const normalized = buyerEmail ? normalizedEmail(buyerEmail) : null;
  const unit = await db.esimUnit.findUnique({ where: { id: unitId }, include: { order: true } });
  if (!unit || (unit.orderId !== orderId && unit.order.externalId !== orderId) || (normalized && (unit.order.email !== normalized || unit.order.channel !== 'WEB'))) throw failure('Order or eSIM not found', 404);
  if (unit.status === 'REFUNDED') throw failure('This eSIM is already refunded', 409);
  // Browser/marketplace customer suggests an amount; the amount is recorded as settlement only upon admin approval.
  const requested = input.buyerRefundMyr == null ? n(unit.priceMyr) : money(input.buyerRefundMyr, 'Requested refund', n(unit.priceMyr));
  const create = { orderId: unit.orderId, unitId, reason, status: 'PENDING', buyerRefundMyr: requested,
    activationAtRequest: unit.activation, fxRate: unit.fxRate };
  try {
    const refund = await transaction(db, async tx => {
      const current = await tx.refund.findUnique({ where: { unitId } });
      if (current && current.status !== 'REJECTED') return current; // callback retry / double-click, same refund row
      const saved = current ? await tx.refund.update({ where: { unitId }, data: { ...create, providerCreditUsd: null, providerCreditMyr: null, note: null } }) : await tx.refund.create({ data: create });
      await tx.webhookEvent.create({ data: { eventKey: `refund-request:${saved.id}:${randomUUID()}`, source: unit.order.channel, type: 'REFUND_REQUESTED',
        reference: saved.id, orderId: unit.orderId, status: 'PROCESSED', payload: { unitId, reason, activationAtRequest: unit.activation } } });
      return saved;
    });
    return serializeRefund(refund, { buyer: Boolean(normalized) });
  } catch (error) {
    if (!uniqueConflict(error)) throw error;
    const refund = await db.refund.findUnique({ where: { unitId } });
    if (!refund) throw error;
    return serializeRefund(refund, { buyer: Boolean(normalized) });
  }
}

export async function updateRefund(id: string, input: unknown, { db = prisma }: DbOptions = {}) {
  if (!isRecord(input)) throw failure('Refund update body required');
  const current = await db.refund.findUnique({ where: { id }, include: { unit: true } });
  if (!current) throw failure('Refund not found', 404);
  const status = input?.status ?? current.status;
  if (typeof status !== 'string' || !['APPROVED', 'COMPLETED', 'REJECTED'].includes(status)) throw failure('Invalid refund status');
  if (current.status === 'COMPLETED' && status !== 'COMPLETED') throw failure('Completed refunds cannot be reopened', 409);
  if (current.status === 'APPROVED' && status === 'REJECTED') throw failure('Buyer refund has already been approved', 409);
  if (current.status === 'REJECTED') throw failure('Rejected refund must be requested again', 409);
  const amount = input.buyerRefundMyr == null ? n(current.buyerRefundMyr) : money(input.buyerRefundMyr, 'Buyer refund', n(current.unit.priceMyr));
  // Once refunded, the buyer amount cannot be silently edited; provider credit can be recorded independently.
  if (['APPROVED', 'COMPLETED'].includes(current.status) && amount !== n(current.buyerRefundMyr)) throw failure('Buyer settlement amount is already recorded', 409);
  const credit = input.providerCreditUsd === undefined ? current.providerCreditUsd : money(input.providerCreditUsd, 'Provider credit', n(current.unit.costUsd));
  if (status === 'COMPLETED' && credit == null) throw failure('Record the manual provider credit (enter 0 if none) to complete');
  const creditMyr = credit == null ? null : round(n(credit) * n(current.fxRate));
  const note = input.note === undefined ? current.note : (typeof input.note === 'string' && input.note.length <= 2000 ? input.note : (() => { throw failure('Note must be at most 2000 characters'); })());
  const updated = await transaction(db, async tx => {
    // Compare-and-swap prevents approval/rejection races.
    const changed = await tx.refund.updateMany({ where: { id, status: current.status, updatedAt: current.updatedAt }, data: {
      status, buyerRefundMyr: amount, providerCreditUsd: status === 'REJECTED' ? null : credit,
      providerCreditMyr: status === 'REJECTED' ? null : creditMyr, note,
    } });
    if (!changed.count) throw failure('Refund has changed; please refresh', 409);
    if (status !== 'REJECTED') {
      // QR is removed from the record and portal, regardless of previous activation.
      // Keep ICCID for provider accounting; no external cancellation/termination/refund is performed.
      await tx.esimUnit.update({ where: { id: current.unitId }, data: { status: 'REFUNDED', qrCode: null, deliveryStatus: 'BLOCKED' } });
      await refreshOrderStatus(tx, current.orderId);
    }
    await tx.webhookEvent.create({ data: { eventKey: `refund-state:${id}:${randomUUID()}`, source: 'SYSTEM', type: `REFUND_${status}`,
      reference: id, orderId: current.orderId, status: 'PROCESSED', payload: { unitId: current.unitId, buyerRefundMyr: amount, providerCreditUsd: credit == null ? null : n(credit) } } });
    return tx.refund.findUniqueOrThrow({ where: { id }, include: { order: true, unit: true } });
  });
  return serializeRefund(updated);
}

const MOCK_MARKETPLACE = {
  SHOPEE: [
    { externalId: 'SHP-261216-8624', countryCode: 'SG', allowance: '1GB', days: 7, quantity: 2, feesMyr: 2.1 },
    { externalId: 'SHP-261216-FAIL-8623', countryCode: 'TH', allowance: '1GB', days: 7, quantity: 3, feesMyr: 2.5 },
    { externalId: 'SHP-261216-8622', countryCode: 'CN', allowance: '1GB', days: 2, quantity: 1, feesMyr: 2 },
  ],
  LAZADA: [
    { externalId: 'LZD-261216-4812', countryCode: 'VN', allowance: '3GB', days: 7, quantity: 1, feesMyr: 2.2 },
    { externalId: 'LZD-261216-4811', countryCode: 'TH', allowance: '1GB', days: 7, quantity: 1, feesMyr: 1.2 },
    { externalId: 'LZD-261216-4810', countryCode: 'SG', allowance: '1GB', days: 5, quantity: 2, feesMyr: 1.5 },
  ],
};
export async function importMockMarketplaceOrders(inputChannel: unknown, { db = prisma }: DbOptions = {}) {
  const channel = String(inputChannel ?? '').toUpperCase();
  if (!isMarketplaceChannel(channel)) throw failure('Unsupported mock marketplace channel');
  const orders = [];
  const createdIds = [];
  let imported = 0;
  // A deterministic fixture emulates marketplace order polling and net settlement fees.
  for (const fixture of MOCK_MARKETPLACE[channel]) {
    const variation = await db.variation.findFirst({ where: { channel, listing: { status: 'PUBLISHED' },
      product: { countryCode: fixture.countryCode, type: 'DAILY_PACK', allowance: fixture.allowance, days: fixture.days } } });
    if (!variation) continue;
    const exists = await db.order.findUnique({ where: orderLookup(channel, fixture.externalId) });
    const order = await createOrder({ channel, externalId: fixture.externalId, customerName: channel === 'SHOPEE' ? 'Shopee buyer' : 'Lazada buyer',
      email: `${fixture.externalId.toLowerCase()}@demo.invalid`, items: [{ variationId: variation.id, quantity: fixture.quantity }], feesMyr: fixture.feesMyr }, { db, trusted: true });
    if (!exists) { imported++; createdIds.push(order.id); }
    orders.push(serializeOrder(order, { redactQr: true }));
  }
  return { channel, imported, orders, createdIds };
}

async function listOrders(query: Record<string, string>, { buyerEmail }: {buyerEmail?: string} = {}) {
  const where: Prisma.OrderWhereInput = {};
  if (buyerEmail) { where.email = buyerEmail; where.channel = 'WEB'; }
  else {
    if (query.channel) where.channel = String(query.channel).toUpperCase();
    if (query.email) where.email = normalizedEmail(query.email);
  }
  if (query.status) where.status = String(query.status).toUpperCase();
  const orders = await prisma.order.findMany({ where, include: ORDER_INCLUDE, orderBy: { createdAt: 'desc' } });
  return { orders: orders.map(order => serializeOrder(order, { buyer: Boolean(buyerEmail), redactQr: true })), total: orders.length };
}
export function registerOperations(router: Router) {
  router.get('/api/orders', ({ query }) => listOrders(query));
  router.get('/api/orders/:id', async ({ params }) => serializeOrder(await fetchOrder(prisma, params.id)));
  router.post('/api/orders', async ({ body }) => {
    const order = await createOrder(body);
    return serializeOrder(order, { buyer: true, redactQr: true });
  });
  router.get('/api/store/orders', ({ query }) => listOrders(query, { buyerEmail: normalizedEmail(query.email) }));
  router.get('/api/store/orders/:id', async ({ params, query }) => serializeOrder(await fetchOrder(prisma, params.id, normalizedEmail(query.email)), { buyer: true }));
  router.get('/api/fulfilment', async ({ query }) => {
    const units = await prisma.esimUnit.findMany({ where: query.status ? { status: String(query.status).toUpperCase() } : {}, include: { order: true }, orderBy: { createdAt: 'desc' } });
    return { units: units.map(unit => serializeUnit(unit, { redactQr: true })), total: units.length };
  });
  router.post('/api/fulfilment/:id/retry', ({ params }) => retryUnit(params.id));
  router.post('/api/fulfilment/process', () => processFulfilment({ force: true }));
  router.post('/api/provider/webhook', ({ body }) => handleProviderWebhook(body));
  router.get('/api/refunds', async ({ query }) => {
    const refunds = await prisma.refund.findMany({ where: query.status ? { status: String(query.status).toUpperCase() } : {}, include: { order: true, unit: true }, orderBy: { createdAt: 'desc' } });
    return { refunds: refunds.map(refund => serializeRefund(refund)), total: refunds.length };
  });
  router.get('/api/refunds/:id', async ({ params }) => {
    const refund = await prisma.refund.findUnique({ where: { id: params.id }, include: { order: true, unit: true } });
    if (!refund) throw failure('Refund not found', 404);
    return serializeRefund(refund);
  });
  router.post('/api/refunds', ({ body, query }) => requestRefund(body, { buyerEmail: body?.email || query?.email }));
  router.post('/api/store/refunds', ({ body }) => requestRefund(body, { buyerEmail: normalizedEmail(body?.email) }));
  router.patch('/api/refunds/:id', ({ params, body }) => updateRefund(params.id, body));
  // Authenticated mock marketplace callback source is simulated by the local integration only.
  router.post('/api/marketplaces/:channel/refunds', async ({ params, body }) => {
    const channel = String(params.channel).toUpperCase();
    if (!isMarketplaceChannel(channel)) throw failure('Invalid marketplace', 404);
    const order = await prisma.order.findFirst({ where: { channel, externalId: requiredText(body?.externalId, 'External order reference') }, include: { units: true } });
    const unit = order?.units.find(unit => unit.id === body.unitId || unit.ordinal === body.ordinal);
    if (!order || !unit) throw failure('Order unit not found', 404);
    return requestRefund({ orderId: order.id, unitId: unit.id, reason: body.reason, buyerRefundMyr: body.buyerRefundMyr });
  });
}
