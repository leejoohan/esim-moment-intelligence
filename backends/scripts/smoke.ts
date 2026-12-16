/**
 * End-to-end local *demo* verification. This creates a new website order and
 * records a mock refund; never run against a production database.
 * Usage: npm run smoke (from app/backends) (API_BASE=http://localhost:4000/api)
 */
import assert from 'node:assert/strict';
const base = process.env.API_BASE || 'http://localhost:4000/api';
interface CatalogueResponse { products: unknown[]; total: number }
interface GroupingResponse { counts: Record<'WEB'|'SHOPEE'|'LAZADA',number>; totalProducts: number }
interface ListingResponse { listings: Array<{skuCount:number;ratio:number}> }
interface PlansResponse { plans: Array<{id:string;type:string;allowance:string;days:number}> }
interface OrderResponse {
  id:string;
  units:Array<{id:string;status:string;deliveryStatus?:string;qrCode?:string|null;priceMyr:number}>;
  buyerRefundMyr:number;
  providerCreditMyr:number;
}
interface RefundResponse {id:string}
interface OrdersResponse {total:number}
async function request<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(base + path, {
    method, headers: {'Content-Type':'application/json'},
    ...(body === undefined ? {} : {body:JSON.stringify(body)})
  });
  const data: unknown = await response.json();
  assert.ok(response.ok, `${method} ${path}: ${response.status} ${JSON.stringify(data)}`);
  return data as T;
}
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve,ms));
await request('/health');
const {products,total}=await request<CatalogueResponse>('/products');
assert.equal(total,570);
assert.equal(products.length,570);
const grouping=await request<GroupingResponse>('/grouping');
assert.deepEqual(grouping.counts,{WEB:10,SHOPEE:41,LAZADA:11});
assert.equal(grouping.totalProducts,570);
for(const channel of ['WEB','SHOPEE','LAZADA']){
  const {listings}=await request<ListingResponse>('/listings?channel='+channel);
  assert.equal(listings.reduce((a,l)=>a+l.skuCount,0),570);
  if(channel==='SHOPEE')assert.ok(listings.every(l=>l.skuCount<=50&&l.ratio<=7));
  if(channel==='LAZADA')assert.ok(listings.every(l=>l.skuCount<=60));
}
console.log('✓ Catalogue: all 570 products mapped per channel, marketplace limits verified');

const plans=(await request<PlansResponse>('/store/plans/TH')).plans;
const plan=plans.find(p=>p.type==='DAILY_PACK'&&p.allowance==='1GB'&&p.days===7);
assert.ok(plan,'Seeded Thailand 1 GB/day 7 day plan');
const externalId='WEB-SMOKE-'+Date.now(), email='smoke@example.test';
const payload={channel:'WEB',externalId,customerName:'Demo Smoke Test',email,items:[{variationId:plan.id,quantity:3}]};
const order=await request<OrderResponse>('/orders','POST',payload);
const duplicate=await request<OrderResponse>('/orders','POST',payload);
assert.equal(order.id,duplicate.id);
assert.equal(order.units.length,3);
assert.equal(duplicate.units.length,3);
console.log('✓ Order creation: one order, exactly three units after duplicate request');

let issued: OrderResponse | undefined;
for(let i=0;i<20;i++){
  issued=await request<OrderResponse>('/orders/'+order.id);
  if(issued.units.every(u=>u.status==='ISSUED'))break;
  await request('/fulfilment/process','POST',{});
  await pause(500);
}
assert.ok(issued && issued.units.every(u=>u.status==='ISSUED'),'All three units fulfilled asynchronously');
const buyer=await request<OrderResponse>('/store/orders/'+order.id+'?email='+encodeURIComponent(email));
assert.ok(buyer.units.every(u=>u.qrCode&&u.deliveryStatus==='DELIVERED'));
const unit=issued.units[0];
const refund=await request<RefundResponse>('/refunds','POST',{orderId:order.id,unitId:unit.id,reason:'Smoke-test partial refund'});
await request('/refunds/'+refund.id,'PATCH',{status:'COMPLETED',buyerRefundMyr:unit.priceMyr,providerCreditUsd:0,note:'Demo zero credit'});
const after=await request<OrderResponse>('/orders/'+order.id);
assert.equal(after.units.filter(u=>u.status==='REFUNDED').length,1);
assert.equal(after.units.filter(u=>u.status==='ISSUED').length,2);
const sanitized=await request<OrderResponse>('/store/orders/'+order.id+'?email='+encodeURIComponent(email));
const sanitizedUnit=sanitized.units.find(u=>u.id===unit.id);
assert.ok(sanitizedUnit && !sanitizedUnit.qrCode);
assert.equal(after.buyerRefundMyr,unit.priceMyr);
assert.equal(after.providerCreditMyr,0);
console.log('✓ Per-unit fulfilment, partial refund, zero manual credit and QR blocking verified');

for(const channel of ['SHOPEE','LAZADA']){
  await request('/integrations/'+channel+'/sync','POST',{});
  const a=await request<OrdersResponse>('/orders?channel='+channel);
  await request('/integrations/'+channel+'/sync','POST',{});
  const b=await request<OrdersResponse>('/orders?channel='+channel);
  assert.equal(a.total,b.total,'Duplicate marketplace imports must not create duplicate orders');
  assert.ok(a.total>0);
}
await request('/reports');
await request('/webhooks');
console.log('✓ Mock Shopee and Lazada imports, reports and webhook logs verified');
console.log('All demo smoke checks passed.');
