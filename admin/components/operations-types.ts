/** Admin operations' API response contracts (JSON transport, not Prisma records). */
export type MoneyValue = number | string | null;
export type UnitStatus = 'QUEUED' | 'PROCESSING' | 'FAILED' | 'ISSUED' | 'REFUNDED';
export type RefundDecision = 'APPROVED' | 'COMPLETED' | 'REJECTED';

export interface OrderSummary {
  id: string;
  externalId: string;
  channel: string;
  customerName: string;
  email: string;
}

export interface Unit {
  id: string;
  orderId: string;
  ordinal: number;
  productId: string;
  variationId?: string | null;
  productName: string;
  country: string;
  allowance: string;
  days: number;
  priceMyr: MoneyValue;
  costUsd: MoneyValue;
  fxRate: MoneyValue;
  status: UnitStatus;
  activation: string;
  deliveryStatus: string;
  providerOrderNo?: string | null;
  iccid?: string | null;
  qrCode?: string | null;
  idempotencyKey?: string;
  reference?: string;
  externalId?: string;
  channel?: string;
  customerName?: string;
  order?: OrderSummary;
  attempts?: number;
  attempt?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEvent {
  id?: string;
  title?: string;
  description?: string | null;
  message?: string;
  reference?: string | null;
  status?: string;
  type?: string;
  createdAt?: string;
  at?: string;
  payload?: Readonly<Record<string, unknown>> | null;
}

export interface WebhookEvent extends ActivityEvent {
  id: string;
  source: string;
  type: string;
  status: string;
  createdAt: string;
  attempt?: number;
  ack?: string | number;
}

export interface Refund {
  id: string;
  orderId: string;
  unitId: string;
  reason: string;
  status: string;
  buyerRefundMyr: MoneyValue;
  activationAtRequest: string;
  providerCreditUsd: MoneyValue;
  providerCreditMyr: MoneyValue;
  fxRate: MoneyValue;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
  order?: OrderSummary;
  unit?: Unit;
  events?: ActivityEvent[];
}

export interface Order extends OrderSummary {
  status: string;
  createdAt: string;
  updatedAt: string;
  units: Unit[];
  refunds: Refund[];
  grossMyr: MoneyValue;
  feesMyr: MoneyValue;
  netProceedsMyr: MoneyValue;
  providerCostMyr: MoneyValue;
  buyerRefundMyr: MoneyValue;
  providerCreditMyr: MoneyValue;
  profitMyr: MoneyValue;
  financeSource?: string;
  events?: ActivityEvent[];
}

export interface OrderList { orders: Order[]; total: number }
export interface UnitList { units: Unit[]; total: number }
export interface RefundList { refunds: Refund[]; total: number }
export interface WebhookList { events: WebhookEvent[]; total: number }
export interface FinancialTotals {
  grossMyr: MoneyValue;
  feesMyr: MoneyValue;
  proceedsMyr: MoneyValue;
  providerCostMyr: MoneyValue;
  buyerRefundMyr: MoneyValue;
  providerCreditMyr: MoneyValue;
  netRefundMyr: MoneyValue;
  profitMyr: MoneyValue;
}
export interface ChannelReport extends FinancialTotals { channel: string }
export interface DayReport { date: string; profitMyr: MoneyValue }
export interface DestinationReport { country: string; profitMyr: MoneyValue }
export interface ProfitReport extends FinancialTotals {
  channels: ChannelReport[];
  daily: DayReport[];
  destinations: DestinationReport[];
}
export interface Integration {
  channel: string;
  description?: string;
  status?: string;
  mode?: string;
  lastSync?: string | null;
}
export type IntegrationList = Integration[] | { integrations: Integration[] };
export interface Settings {
  fxRate: MoneyValue;
  markup: MoneyValue;
}
