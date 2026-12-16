import { existsSync, readFileSync } from 'node:fs';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const CHANNELS = ['WEB', 'SHOPEE', 'LAZADA'] as const;
export type Channel = typeof CHANNELS[number];
export const isChannel = (value: string): value is Channel => Object.hasOwn(LIMITS, value);
export const COUNTRY_NAMES = {CN: 'China', TH: 'Thailand', SG: 'Singapore', VN: 'Vietnam', 'HK|MO': 'Hong Kong & Macau'};
export type CountryCode = keyof typeof COUNTRY_NAMES;
export const COUNTRY_CODES = Object.keys(COUNTRY_NAMES) as CountryCode[];
export const isCountryCode = (value: string): value is CountryCode => Object.hasOwn(COUNTRY_NAMES, value);
export const TYPE_NAMES = {DAILY_PACK: 'Day pass', DATA_PACK: 'Data plan'};
export type PlanType = keyof typeof TYPE_NAMES;
const isPlanType = (value: string): value is PlanType => Object.hasOwn(TYPE_NAMES,value);
const PLAN_TYPES = Object.keys(TYPE_NAMES) as PlanType[];
export const LIMITS: Record<Channel, {sku:number;ratio:number}> = {WEB: {sku: Infinity, ratio: Infinity}, SHOPEE: {sku: 50, ratio: 7}, LAZADA: {sku: 60, ratio: Infinity}};

export function normalizeCountry(value: unknown): string {
  if (!value) return '';
  const raw = String(value).trim();
  if (['HK', 'MO', 'HK-MO', 'HK|MO', 'HK_MO', 'HKMO'].includes(raw.toUpperCase())) return 'HK|MO';
  return COUNTRY_CODES.find(code => code === raw.toUpperCase() || COUNTRY_NAMES[code].toLowerCase() === raw.toLowerCase()) || raw.toUpperCase();
}

export function normalizeType(value: unknown): string {
  if (!value) return '';
  const raw = String(value).trim().toLowerCase();
  return PLAN_TYPES.find(t => raw === t.toLowerCase() || raw === TYPE_NAMES[t].toLowerCase()) || String(value).toUpperCase();
}

type MoneyValue = number | string | Prisma.Decimal;
interface GroupProduct {
  code: string;
  countryCode: string;
  type: string;
  allowance: string;
  days: number;
}
export interface CatalogueProduct extends GroupProduct {
  name: string;
  country: string;
  countryCode: CountryCode;
  type: PlanType;
  validityDays: number;
  costUsd: number;
  rule: string;
  activeType: string;
}
type VariationProduct = { product: GroupProduct; priceMyr: MoneyValue };
type ValidationRow = GroupProduct | VariationProduct;
type GroupRows = {channel:string;countryCode:string;products?:readonly ValidationRow[];variations?:readonly ValidationRow[]};
export interface GroupValidation {
  skuCount: number;
  minPrice: number;
  maxPrice: number;
  ratio: number;
}
export interface ListingGroup extends GroupValidation {
  groupKey: string;
  channel: Channel;
  country: string;
  countryCode: CountryCode;
  type: PlanType;
  title: string;
  allowances: string[];
  days: number[];
  products: CatalogueProduct[];
}

interface ProviderProductInput {
  productCode:string;
  productName:string;
  productType:PlanType;
  countryCodeList:string[];
  netPrice:number | string;
  usagePeriod:number;
  validityPeriod:number;
  highSpeed?:string;
  dataTotal?:number | string;
  dataUnit?:string;
  ruleDesc?:string;
  activeType:string;
}
function record(value: unknown): value is Record<string,unknown> {
  return typeof value==='object' && value!==null;
}
function providerInput(value: unknown): value is ProviderProductInput {
  if (!record(value)) return false;
  return typeof value.productCode==='string' && typeof value.productName==='string' &&
    typeof value.productType==='string' && isPlanType(value.productType) &&
    Array.isArray(value.countryCodeList) && value.countryCodeList.every((code: unknown)=>typeof code==='string') &&
    (typeof value.netPrice==='number'||typeof value.netPrice==='string') &&
    Number.isFinite(Number(value.netPrice)) && typeof value.usagePeriod==='number' &&
    typeof value.validityPeriod==='number' && typeof value.activeType==='string' &&
    (value.highSpeed===undefined||typeof value.highSpeed==='string') &&
    (value.dataTotal===undefined||typeof value.dataTotal==='number'||typeof value.dataTotal==='string') &&
    (value.dataUnit===undefined||typeof value.dataUnit==='string') &&
    (value.ruleDesc===undefined||typeof value.ruleDesc==='string') &&
    (value.productType!=='DATA_PACK'||(value.dataTotal!==undefined&&value.dataUnit!==undefined));
}

export function sourceProducts(): CatalogueProduct[] {
  // app/documents remains authoritative. Support both src/ (development)
  // and dist/src/ (compiled production) without depending on process.cwd().
  const source = new URL('../../documents/provider-products.json', import.meta.url);
  const compiledSource = new URL('../../../documents/provider-products.json', import.meta.url);
  const parsed: unknown = JSON.parse(readFileSync(existsSync(source)?source:compiledSource, 'utf8'));
  if (!record(parsed)||!record(parsed.data)) throw new Error('Provider catalogue schema unrecognised');
  const data = parsed.data;
  if (!Array.isArray(data.list)||typeof data.total!=='number') throw new Error('Provider catalogue schema unrecognised');
  const products:CatalogueProduct[] = data.list.map((p:unknown):CatalogueProduct => {
    if (!providerInput(p)) throw new Error('Provider catalogue product schema unrecognised');
    const countryCode = p.countryCodeList.join('|');
    if (!isCountryCode(countryCode)) throw new Error('Unknown country ' + countryCode);
    return {
      code: p.productCode,
      name: p.productName,
      country: COUNTRY_NAMES[countryCode],
      countryCode,
      type: p.productType,
      allowance: p.productType === 'DAILY_PACK' ? (p.highSpeed || 'Unlimited') : String(p.dataTotal) + p.dataUnit,
      days: p.usagePeriod,
      validityDays: p.validityPeriod,
      costUsd: Number(p.netPrice),
      rule: p.ruleDesc || '',
      activeType: p.activeType
    };
  });
  if (products.length !== data.total || new Set(products.map(p => p.code)).size !== products.length) throw new Error('Duplicate or incomplete catalogue');
  return products;
}
export function money(value: MoneyValue): number {
  const result = Math.round((Number(value) + Number.EPSILON * Math.max(1, Math.abs(Number(value)))) * 100) / 100;
  if (!Number.isFinite(result)) throw new Error('Invalid monetary value');
  return result;
}

export function defaultPrice(costUsd: MoneyValue, fxRate:MoneyValue = 4, markup:MoneyValue = 1.5): number {
  // Exact half-up rounding in integer units: source cost is cents, FX and
  // multiplier are stored to four decimal places. This avoids half-cent float drift.
  const cost = BigInt(Math.round(Number(costUsd) * 100));
  const fx = BigInt(Math.round(Number(fxRate) * 10000));
  const factor = BigInt(Math.round(Number(markup) * 10000));
  if (cost < 0n || fx <= 0n || factor <= 0n) throw new Error('Invalid default price inputs');
  return Number((cost * fx * factor + 50000000n) / 100000000n) / 100;
}
const cents = (value: MoneyValue | undefined) => Math.round(Number(value) * 100);
export const sortAllowance = (a: string, b: string): number => {
  const rank = (v:string) => v === 'Unlimited' ? Infinity : Number.parseFloat(v);
  return rank(a) === rank(b) ? String(a).localeCompare(b) : rank(a) - rank(b);
};

const productOf = (row:ValidationRow):GroupProduct => 'product' in row ? row.product : row;

export function validateGroup<T extends ValidationRow>(channel:string, rows: readonly T[], priceOf:(row:T)=>MoneyValue|undefined = r => 'priceMyr' in r ? r.priceMyr : undefined): GroupValidation {
  if (!isChannel(channel)) throw new Error('Unknown channel: ' + channel);
  if (!rows.length) throw new Error('Empty listing');
  const products = rows.map(productOf);
  // A group must be rectangular and unique even for WEB, to avoid invalid combinations.
  const country = products[0].countryCode, type = products[0].type;
  if (products.some(p => p.countryCode !== country || p.type !== type)) throw new Error('A listing cannot mix destinations or plan types');
  const allowances = new Set(products.map(p => p.allowance));
  const days = new Set(products.map(p => p.days));
  const combinations = new Set(products.map(p => p.allowance + '|' + p.days));
  const codes = new Set(products.map(p => p.code));
  if (codes.size !== products.length || combinations.size !== products.length || combinations.size !== allowances.size * days.size) {
    throw new Error('Duplicate or missing variation / provider product');
  }
  const prices = rows.map(r => cents(priceOf(r)));
  if (prices.some(p => !Number.isFinite(p) || p <= 0)) throw new Error('All prices must be positive');
  const min = Math.min(...prices), max = Math.max(...prices);
  const limit = LIMITS[channel];
  if (rows.length > limit.sku) throw new Error(channel + ' SKU cap exceeded: ' + rows.length + '/' + limit.sku);
  if (max > min * limit.ratio) throw new Error(channel + ' price ratio exceeds ' + limit.ratio + '×');
  return {skuCount: rows.length, minPrice: min / 100, maxPrice: max / 100, ratio: max / min};
}

function splitGroup(rows:CatalogueProduct[], channel:Channel, priceOf:(p:CatalogueProduct)=>MoneyValue):CatalogueProduct[][] {
  if (!rows.length) return [];
  const limit = LIMITS[channel];
  const prices = rows.map(r => cents(priceOf(r)));
  if (rows.length <= limit.sku && Math.max(...prices) <= Math.min(...prices) * limit.ratio) return [rows];
  // Split complete duration bands first, preserving rectangular variation matrices.
  const days = [...new Set(rows.map(r => r.days))].sort((a, b) => a - b);
  const allowances = [...new Set(rows.map(r => r.allowance))].sort(sortAllowance);
  const key = days.length > 1 ? 'days' : 'allowance';
  const sorted = key === 'days' ? days : allowances;
  if (sorted.length < 2) throw new Error('Unsplittable group cannot meet marketplace constraints');
  const left = new Set<string|number>(sorted.slice(0, Math.floor(sorted.length / 2)));
  return [
    ...splitGroup(rows.filter(r => left.has(r[key])), channel, priceOf),
    ...splitGroup(rows.filter(r => !left.has(r[key])), channel, priceOf),
  ];
}

function titleFor(rows:readonly CatalogueProduct[]):string {
  const allowances = [...new Set(rows.map(r => r.allowance))].sort(sortAllowance);
  const days = [...new Set(rows.map(r => r.days))].sort((a, b) => a - b);
  const data = allowances.length === 1 ? allowances[0] : allowances.includes('Unlimited') ? allowances.join('/') : allowances[0].replace(/GB$/, '') + '–' + allowances.at(-1);
  const span = days.length === 1 ? days[0] + ' day' + (days[0] !== 1 ? 's' : '') : days[0] + '–' + days.at(-1) + ' days';
  const type = rows[0].type === 'DATA_PACK' ? 'Data Plan' : (allowances.length === 1 && allowances[0] === 'Unlimited' ? 'Unlimited' : 'Daily');
  return rows[0].country + ' ' + type + ' — ' + (type === 'Unlimited' ? '' : data + ', ') + span;
}

function toListing(rows:CatalogueProduct[], channel:Channel, priceOf:(p:CatalogueProduct)=>MoneyValue):ListingGroup {
  const validation = validateGroup(channel, rows, priceOf);
  const codehash = createHash('sha256').update(rows.map(p => p.code).sort().join('\n')).digest('hex').slice(0, 24);
  return {
    groupKey: channel + ':' + rows[0].countryCode + ':' + rows[0].type + ':' + codehash,
    channel, country: rows[0].country, countryCode: rows[0].countryCode,
    type: rows[0].type, title: titleFor(rows), ...validation,
    allowances: [...new Set(rows.map(p => p.allowance))].sort(sortAllowance),
    days: [...new Set(rows.map(p => p.days))].sort((a,b) => a-b),
    products: [...rows].sort((a,b) => sortAllowance(a.allowance,b.allowance) || a.days-b.days)
  };
}

/** Group all products into complete Data × Days rectangles. No products are dropped. */
export function generateGroups(products:readonly CatalogueProduct[] = sourceProducts(), fxRate:MoneyValue = 4, markup:MoneyValue = 1.5):ListingGroup[] {
  const result:ListingGroup[] = [];
  const priceOf = (p:CatalogueProduct) => defaultPrice(p.costUsd, fxRate, markup);
  for (const code of COUNTRY_CODES) {
    const destination = products.filter(p => p.countryCode === code);
    const daily = destination.filter(p => p.type === 'DAILY_PACK');
    const total = destination.filter(p => p.type === 'DATA_PACK');
    const ordinary = daily.filter(p => ['1GB', '2GB', '3GB'].includes(p.allowance));
    const special = daily.filter(p => !['1GB', '2GB', '3GB'].includes(p.allowance));
    const bands:CatalogueProduct[][] = [];
    for (const [lo,hi] of [[1,3],[4,12],[13,30]]) bands.push(ordinary.filter(p => p.days >= lo && p.days <= hi));
    for (const [lo,hi] of [[1,2],[3,20],[21,30]]) bands.push(special.filter(p => p.days >= lo && p.days <= hi));
    bands.push(total.filter(p => Number.parseFloat(p.allowance) <= 5), total.filter(p => Number.parseFloat(p.allowance) >= 10));
    const grouped = {
      WEB: [daily, total].filter(r => r.length),
      SHOPEE: bands.flatMap(rows => splitGroup(rows, 'SHOPEE', priceOf)),
      LAZADA: [daily,total].flatMap(rows => splitGroup(rows, 'LAZADA', priceOf)),
    };
    for (const channel of CHANNELS) {
      result.push(...grouped[channel].map(rows => toListing(rows, channel, priceOf)));
    }
  }
  validateCoverage(products, result);
  return result;
}

export function validateCoverage(products:readonly GroupProduct[], groups:readonly GroupRows[]):boolean {
  for (const channel of CHANNELS) {
    const codes = groups.filter(g => g.channel === channel).flatMap(g => (g.products || g.variations || []).map(p => productOf(p).code));
    const expected = new Set(products.map(p => p.code));
    if (codes.length !== expected.size || new Set(codes).size !== expected.size || codes.some(code => !expected.has(code))) {
      throw new Error('Provider coverage mismatch for ' + channel);
    }
  }
  return true;
}

export function groupCoverage(products:readonly GroupProduct[], groups:readonly GroupRows[]) {
  return COUNTRY_CODES.map(code => {
    const subset = groups.filter(g => g.countryCode === code);
    return {
      country: COUNTRY_NAMES[code], countryCode: code,
      products: products.filter(p => p.countryCode === code).length,
      WEB:subset.filter(g=>g.channel==='WEB').length,
      SHOPEE:subset.filter(g=>g.channel==='SHOPEE').length,
      LAZADA:subset.filter(g=>g.channel==='LAZADA').length
    };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const products = sourceProducts(), groups = generateGroups(products);
  console.table(groupCoverage(products, groups));
  console.log('Totals', Object.fromEntries(CHANNELS.map(c => [c, groups.filter(g => g.channel === c).length])));
  if (process.argv.includes('--json')) console.log(JSON.stringify(groups.map(g => ({...g, products: g.products.map(p => p.code)})), null, 2));
  else console.table(groups.map(({channel,country,type,title,skuCount,minPrice,maxPrice,ratio}) => ({channel,country,type,title,skuCount,minPrice,maxPrice,ratio: ratio.toFixed(2)})));
}
