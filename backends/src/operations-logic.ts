import { createHash } from 'node:crypto';
import type { EsimUnit, Order, Prisma, Refund, WebhookEvent } from '@prisma/client';

type MoneyValue = number | string | Prisma.Decimal | null | undefined;
export type UnitStatus = 'QUEUED' | 'PROCESSING' | 'FAILED' | 'ISSUED' | 'REFUNDED';
export type OrderStatus = 'PROCESSING' | 'FAILED' | 'COMPLETED' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
export type Financials = {
  grossMyr: number; feesMyr: number; netProceedsMyr: number; providerCostMyr: number;
  buyerRefundMyr: number; providerCreditMyr: number; profitMyr: number;
};
type UnitFields = Pick<EsimUnit, 'id' | 'orderId' | 'ordinal' | 'productId' | 'variationId' |
  'productName' | 'country' | 'allowance' | 'days' | 'status' | 'activation' | 'deliveryStatus' | 'createdAt' | 'updatedAt'>;
export type UnitSource = UnitFields & {
  priceMyr: MoneyValue; costUsd?: MoneyValue; fxRate?: MoneyValue;
  qrCode?: string | null; iccid?: string | null; providerOrderNo?: string | null;
  idempotencyKey?: string; order?: Pick<Order, 'externalId' | 'channel' | 'customerName'>;
};
export type UnitView = UnitFields & {
  priceMyr: number; costUsd?: number; fxRate?: number; qrCode?: string | null; iccid?: string | null;
  providerOrderNo?: string | null; idempotencyKey?: string; externalId?: string; channel?: string; customerName?: string;
};
type RefundFields = Pick<Refund, 'id' | 'orderId' | 'unitId' | 'reason' | 'status' | 'activationAtRequest' | 'createdAt' | 'updatedAt'>;
export type RefundSource = RefundFields & {
  buyerRefundMyr: MoneyValue; providerCreditUsd?: MoneyValue; providerCreditMyr?: MoneyValue;
  fxRate?: MoneyValue; note?: string | null; order?: Pick<Order, 'id' | 'externalId' | 'channel' | 'customerName' | 'email'>;
  unit?: UnitSource;
};
export type RefundView = RefundFields & {
  buyerRefundMyr: number; providerCreditUsd?: number | null; providerCreditMyr?: number | null;
  fxRate?: number; note?: string | null; order?: RefundSource['order']; unit?: UnitView;
};
type OrderFields = Pick<Order, 'id' | 'externalId' | 'channel' | 'customerName' | 'email' | 'status' | 'createdAt' | 'updatedAt'>;
export type ProfitInput = {
  grossMyr: MoneyValue; feesMyr?: MoneyValue;
  units?: Array<{status: string; iccid?: string | null; costUsd?: MoneyValue; fxRate?: MoneyValue}>;
  refunds?: Array<{status: string; buyerRefundMyr: MoneyValue; providerCreditMyr?: MoneyValue}>;
};
export type OrderSource = OrderFields & Omit<ProfitInput, 'units' | 'refunds'> & {
  financeSource?: string; units?: UnitSource[]; refunds?: RefundSource[]; events?: WebhookEvent[];
};
export type OrderView = OrderFields & Pick<Financials, 'grossMyr' | 'buyerRefundMyr'> & Partial<Financials> & {
  units: UnitView[]; refunds: RefundView[]; financeSource?: string; events?: WebhookEvent[];
};
export type AdminOrderView = OrderView & Financials;
type SerializeOptions = { buyer?: boolean; redactQr?: boolean };
const DEFAULT_SECRET = 'local-demo-provider-webhook-secret';
const n = (value: MoneyValue) => Number(value ?? 0);
const round = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const sha = (value: string) => createHash('sha256').update(String(value)).digest('hex');

function amountOf(unit: Pick<UnitSource, 'costUsd' | 'fxRate'>) { return round(n(unit.costUsd) * n(unit.fxRate)); }

export function deriveOrderStatus(units: ReadonlyArray<{status: string}>): OrderStatus {
  if (units.length > 0 && units.every(unit => unit.status === 'REFUNDED')) return 'REFUNDED';
  if (units.some(unit => ['QUEUED', 'PROCESSING'].includes(unit.status))) return 'PROCESSING';
  if (units.some(unit => unit.status === 'FAILED')) return 'FAILED';
  if (units.some(unit => unit.status === 'REFUNDED')) return 'PARTIALLY_REFUNDED';
  return units.length > 0 && units.every(unit => unit.status === 'ISSUED') ? 'COMPLETED' : 'PROCESSING';
}

export function calculateProfit(order: ProfitInput): Financials {
  const grossMyr = round(n(order.grossMyr));
  const feesMyr = round(n(order.feesMyr));
  // The mock charges only on successful issuance, not on an accepted/failed request.
  // ICCID remains on refunded units to retain the historical purchase/cost.
  const providerCostMyr = round((order.units ?? []).filter(unit => unit.iccid || unit.status === 'ISSUED').reduce((sum, unit) => sum + amountOf(unit), 0));
  const settledRefunds = (order.refunds ?? []).filter(refund => ['APPROVED', 'COMPLETED'].includes(refund.status));
  const buyerRefundMyr = round(settledRefunds.reduce((sum, refund) => sum + n(refund.buyerRefundMyr), 0));
  const providerCreditMyr = round(settledRefunds.reduce((sum, refund) => sum + n(refund.providerCreditMyr), 0));
  const netProceedsMyr = round(grossMyr - feesMyr - buyerRefundMyr);
  return { grossMyr, feesMyr, netProceedsMyr, providerCostMyr, buyerRefundMyr, providerCreditMyr, profitMyr: round(netProceedsMyr - providerCostMyr + providerCreditMyr) };
}

export function serializeUnit(unit: UnitSource, { buyer = false, redactQr = false }: SerializeOptions = {}): UnitView {
  const safe: UnitView = {
    id: unit.id, orderId: unit.orderId, ordinal: unit.ordinal, productId: unit.productId, variationId: unit.variationId,
    productName: unit.productName, country: unit.country, allowance: unit.allowance, days: unit.days,
    priceMyr: n(unit.priceMyr), status: unit.status, activation: unit.activation, deliveryStatus: unit.deliveryStatus,
    createdAt: unit.createdAt, updatedAt: unit.updatedAt,
  };
  if (unit.status === 'ISSUED' && unit.deliveryStatus === 'DELIVERED' && !redactQr) safe.qrCode = unit.qrCode;
  if (buyer) {
    // The customer's portal needs only the plan, status and its own install data.
    // A partial-refund unit never exposes its ICCID or QR.
    if (unit.status !== 'REFUNDED' && unit.iccid) safe.iccid = unit.iccid;
    return safe;
  }
  return {
    ...safe, costUsd: n(unit.costUsd), fxRate: n(unit.fxRate), providerOrderNo: unit.providerOrderNo,
    iccid: unit.iccid, idempotencyKey: unit.idempotencyKey,
    ...(unit.order ? { externalId: unit.order.externalId, channel: unit.order.channel, customerName: unit.order.customerName } : {}),
  };
}

export function serializeRefund(refund: RefundSource, { buyer = false }: SerializeOptions = {}): RefundView {
  const safe: RefundView = { id: refund.id, orderId: refund.orderId, unitId: refund.unitId, reason: refund.reason, status: refund.status,
    buyerRefundMyr: n(refund.buyerRefundMyr), activationAtRequest: refund.activationAtRequest, createdAt: refund.createdAt, updatedAt: refund.updatedAt };
  if (buyer) return safe;
  return { ...safe, providerCreditUsd: refund.providerCreditUsd == null ? null : n(refund.providerCreditUsd),
    providerCreditMyr: refund.providerCreditMyr == null ? null : n(refund.providerCreditMyr), fxRate: n(refund.fxRate), note: refund.note,
    ...(refund.order ? { order: { id: refund.order.id, externalId: refund.order.externalId, channel: refund.order.channel,
      customerName: refund.order.customerName, email: refund.order.email } } : {}),
    ...(refund.unit ? { unit: serializeUnit(refund.unit, { redactQr: true }) } : {}) };
}

// Never store activation credentials in history/log payloads; webhook logs only identifiers and status.
export function sanitizePayload(payload: Record<string, unknown>): Prisma.JsonObject;
export function sanitizePayload(payload: unknown): Prisma.JsonValue;
export function sanitizePayload(payload: unknown): Prisma.JsonValue {
  if (Array.isArray(payload)) return payload.map(value => sanitizePayload(value));
  if (payload === null || typeof payload === 'string' || typeof payload === 'boolean' || typeof payload === 'number') return payload;
  if (typeof payload !== 'object') return null; // incoming HTTP payloads contain only JSON values
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !['qrCode', 'sign', 'activationCode', 'imsi', 'msisdn'].includes(key)).map(([key, value]) => [key, sanitizePayload(value)]));
}
export function serializeOrder(order: OrderSource, options?: {buyer?: false; redactQr?: boolean}): AdminOrderView;
export function serializeOrder(order: OrderSource, options: SerializeOptions): OrderView;
export function serializeOrder(order: OrderSource, { buyer = false, redactQr = false }: SerializeOptions = {}): OrderView {
  const financials = calculateProfit(order);
  const base: OrderView = {
    id: order.id, externalId: order.externalId, channel: order.channel, customerName: order.customerName, email: order.email,
    status: order.status, createdAt: order.createdAt, updatedAt: order.updatedAt,
    grossMyr: financials.grossMyr, buyerRefundMyr: financials.buyerRefundMyr,
    units: (order.units ?? []).map(unit => serializeUnit(unit, { buyer, redactQr })),
    refunds: (order.refunds ?? []).map(refund => serializeRefund(refund, { buyer })),
  };
  if (buyer) return base;
  return { ...base, ...financials, financeSource: order.financeSource,
    ...(order.events ? { events: order.events.map(event => ({ ...event, payload: sanitizePayload(event.payload) })) } : {}) };
}

export function providerSignature(body: Record<string, unknown>, secret = process.env.PROVIDER_MOCK_SECRET || process.env.PROVIDER_WEBHOOK_SECRET || DEFAULT_SECRET) {
  const fields: string[] = [];
  function flatten(value: unknown, path: string): void {
    if (value === null || value === undefined || value === '') return;
    if (typeof value === 'object') {
      // Provider docs don't define arrays, so this mock uses indexed dot paths (data.data.0.iccid).
      Object.entries(value).forEach(([key, nested]) => flatten(nested, path ? `${path}.${key}` : key));
    } else {
      fields.push(path + String(value));
    }
  }
  const { sign, ...unsigned } = body;
  flatten(unsigned, '');
  return createHash('md5').update(secret + fields.sort().join('') + secret).digest('hex');
}
export function mockPurchaseResponse(idempotencyKey: string) {
  // Same UUID always returns exactly the same provider order number. No real outbound calls.
  return { code: '0000', msg: 'success', data: { orderNo: 'PV-MOCK-' + sha(idempotencyKey).slice(0, 24).toUpperCase() } };
}
