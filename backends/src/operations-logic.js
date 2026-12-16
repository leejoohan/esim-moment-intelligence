import { createHash } from 'node:crypto';
const DEFAULT_SECRET = 'local-demo-provider-webhook-secret';
const n = value => Number(value ?? 0);
const round = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const sha = value => createHash('sha256').update(String(value)).digest('hex');

function amountOf(unit) { return round(n(unit.costUsd) * n(unit.fxRate)); }

export function deriveOrderStatus(units) {
  if (units.length > 0 && units.every(unit => unit.status === 'REFUNDED')) return 'REFUNDED';
  if (units.some(unit => ['QUEUED', 'PROCESSING'].includes(unit.status))) return 'PROCESSING';
  if (units.some(unit => unit.status === 'FAILED')) return 'FAILED';
  if (units.some(unit => unit.status === 'REFUNDED')) return 'PARTIALLY_REFUNDED';
  return units.length && units.every(unit => unit.status === 'ISSUED') ? 'COMPLETED' : 'PROCESSING';
}

export function calculateProfit(order) {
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

export function serializeUnit(unit, { buyer = false, redactQr = false } = {}) {
  const safe = {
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

export function serializeRefund(refund, { buyer = false } = {}) {
  const safe = { id: refund.id, orderId: refund.orderId, unitId: refund.unitId, reason: refund.reason, status: refund.status,
    buyerRefundMyr: n(refund.buyerRefundMyr), activationAtRequest: refund.activationAtRequest, createdAt: refund.createdAt, updatedAt: refund.updatedAt };
  if (buyer) return safe;
  return { ...safe, providerCreditUsd: refund.providerCreditUsd == null ? null : n(refund.providerCreditUsd),
    providerCreditMyr: refund.providerCreditMyr == null ? null : n(refund.providerCreditMyr), fxRate: n(refund.fxRate), note: refund.note,
    ...(refund.order ? { order: { id: refund.order.id, externalId: refund.order.externalId, channel: refund.order.channel,
      customerName: refund.order.customerName, email: refund.order.email } } : {}),
    ...(refund.unit ? { unit: serializeUnit(refund.unit, { redactQr: true }) } : {}) };
}

// Never store activation credentials in history/log payloads; webhook logs only identifiers and status.
export function sanitizePayload(payload) {
  if (Array.isArray(payload)) return payload.map(sanitizePayload);
  if (!payload || typeof payload !== 'object') return payload;
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !['qrCode', 'sign', 'activationCode', 'imsi', 'msisdn'].includes(key)).map(([key, value]) => [key, sanitizePayload(value)]));
}
export function serializeOrder(order, { buyer = false, redactQr = false } = {}) {
  const financials = calculateProfit(order);
  const base = {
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

export function providerSignature(body, secret = process.env.PROVIDER_MOCK_SECRET || process.env.PROVIDER_WEBHOOK_SECRET || DEFAULT_SECRET) {
  const fields = [];
  function flatten(value, path) {
    if (value === null || value === undefined || value === '') return;
    if (typeof value === 'object') {
      // Provider docs don't define arrays, so this mock uses indexed dot paths (data.data.0.iccid).
      Object.keys(value).forEach(key => flatten(value[key], path ? `${path}.${key}` : key));
    } else {
      fields.push(path + String(value));
    }
  }
  const { sign, ...unsigned } = body;
  flatten(unsigned, '');
  return createHash('md5').update(secret + fields.sort().join('') + secret).digest('hex');
}
export function mockPurchaseResponse(idempotencyKey) {
  // Same UUID always returns exactly the same provider order number. No real outbound calls.
  return { code: '0000', msg: 'success', data: { orderNo: 'PV-MOCK-' + sha(idempotencyKey).slice(0, 24).toUpperCase() } };
}
