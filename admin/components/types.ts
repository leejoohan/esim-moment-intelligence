/** Wire types for the admin's catalogue, pricing and dashboard REST endpoints. */
export type SalesChannel = 'WEB' | 'SHOPEE' | 'LAZADA';
export type IntegrationChannel = SalesChannel | 'PROVIDER';
export type PlanType = 'DAILY_PACK' | 'DATA_PACK';
export type ListingStatus = 'DRAFT' | 'PUBLISHED';
export type SyncStatus = 'PENDING' | 'SYNCED';

export interface ProviderProduct {
  id: string;
  code: string;
  name: string;
  country: string;
  countryCode: string;
  type: PlanType;
  allowance: string;
  days: number;
  validityDays: number;
  costUsd: number;
  priceMyr: number;
  rule: string;
  activeType: string | null;
}

export interface Variation extends ProviderProduct {
  listingId: string;
  productId: string;
  channel: SalesChannel;
  defaultPrice: number;
  overridePrice: number | null;
  syncStatus: SyncStatus;
}
export interface Listing {
  id: string;
  channel: SalesChannel;
  country: string;
  countryCode: string;
  type: PlanType;
  title: string;
  status: ListingStatus;
  skuCount: number;
  minPrice: number;
  maxPrice: number;
  ratio: number;
  variations?: Variation[];
}
export interface ProductsResponse { products: ProviderProduct[]; total: number }
export interface ListingsResponse { listings: Listing[]; total: number }
export interface PricingResponse extends PricingPolicy { variations: Variation[] }
export interface PricingPolicy { fxRate: number; markup: number }
export interface DestinationCoverage extends Record<SalesChannel, number> { country: string; countryCode: string; products: number }
export interface GroupingResponse {
  totalProducts: number;
  counts: Record<SalesChannel, number>;
  coverage: DestinationCoverage[];
  groups: Listing[];
  violations: Array<{ listingId?: string; channel?: SalesChannel; error: string }>;
  valid: boolean;
}
export interface Integration {
  channel: IntegrationChannel;
  description: string;
  status: string;
  mode: string;
  lastSync: string | null;
}
export interface DashboardAmounts {
  grossMyr: number;
  proceedsMyr: number;
  providerCostMyr: number;
  netRefundMyr: number;
  profitMyr: number;
}
export interface DashboardOrder {
  id: string;
  externalId?: string;
  createdAt: string;
  channel: SalesChannel;
  units?: Array<{ id: string }>;
  unitCount?: number;
  status: string;
  profitMyr: number;
}
export interface DashboardReport extends DashboardAmounts {
  units: { issued: number; processing: number; failed: number; refunded: number; queued: number };
  daily: Array<{ date: string; profitMyr: number }>;
  channels: Array<DashboardAmounts & { channel: SalesChannel }>;
  recentOrders: DashboardOrder[];
}
