/** Public storefront API models. Monetary amounts arrive as numeric MYR values. */
export type PlanType = 'DAILY_PACK' | 'DATA_PACK';
export type PlanFilter = 'all' | 'daily' | 'total';
export type Query = Record<string, string | string[] | undefined>;

export interface Destination {
  country: string;
  countryCode: string;
  fromPrice: number | null;
  dailyFrom: number | null;
  totalFrom: number | null;
}

export interface Plan {
  id: string;
  country: string;
  countryCode: string;
  type: PlanType;
  allowance: string;
  days: number;
  validityDays: number;
  rule?: string | null;
  priceMyr: number;
}
export interface DestinationPlans {
  country: string;
  countryCode: string;
  plans: Plan[];
}
export type CartItem = Plan & {
  variationId: string;
  quantity: number;
};

export type UnitStatusValue = 'QUEUED' | 'PROCESSING' | 'ISSUED' | 'FAILED' | 'REFUNDED';
export type ActivationStatus = 'NOT_ACTIVE' | 'ACTIVE' | 'INUSE';
export type DeliveryStatus = 'PENDING' | 'DELIVERED' | 'BLOCKED';
export type OrderStatus = 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
export type RefundStatus = 'PENDING' | 'APPROVED' | 'COMPLETED' | 'REJECTED';

export interface EsimUnit {
  id: string;
  orderId: string;
  ordinal: number;
  country: string;
  allowance: string;
  days: number;
  priceMyr: number;
  status: UnitStatusValue;
  activation: ActivationStatus;
  deliveryStatus: DeliveryStatus;
  iccid?: string | null;
  qrCode?: string | null;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  unitId: string;
  reason: string;
  status: RefundStatus;
  buyerRefundMyr: number;
  note?: string | null;
}

export interface StoreOrder {
  id: string;
  externalId: string;
  customerName: string;
  email: string;
  status: OrderStatus;
  createdAt: string;
  grossMyr: number;
  buyerRefundMyr: number;
  units: EsimUnit[];
  refunds: RefundRecord[];
}

export type OrderListResponse = StoreOrder[] | {orders: StoreOrder[]; total: number};
export type CreateOrderResponse = StoreOrder | {id?: string; order: StoreOrder};

export interface PlaceOrderRequest {
  channel: 'WEB';
  externalId: string;
  customerName: string;
  email: string;
  items: {variationId: string; quantity: number}[];
}

export interface RefundRequest {
  orderId: string;
  unitId: string;
  email: string;
  reason: string;
}

export interface LoadResult<T> {
  data: T | null;
  loading: boolean;
  error: string;
}
export interface ApiResult<T> extends LoadResult<T> {
  retry: () => void;
}
