/**
 * End-to-end local *demo* verification. This creates a new website order and
 * records a mock refund; never run against a production database.
 * Usage: node backends/scripts/smoke.mjs (from app/) (API_BASE=http://localhost:4000/api)
 */
import assert from 'node:assert/strict';
const base = process.env.API_BASE || 'http://localhost:4000/api';
async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method, headers: {'Content-Type':'application/json'},
    ...(body === undefined ? {} : {body:JSON.stringify(body)})
  });
  const data = await response.json();
  assert.ok(response.ok, `${method} ${path}: ${response.status} ${JSON.stringify(data)}`);
  return data;
}
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
await request('/health');
const {products,total}=await request('/products');
assert.equal(total,570);
assert.equal(products.length,570);
const grouping=await request('/grouping');
assert.deepEqual(grouping.counts,{WEB:10,SHOPEE:41,LAZADA:11});
assert.equal(grouping.totalProducts,570);
for(const channel of ['WEB','SHOPEE','LAZADA']){
  const {listings}=await request('/listings?channel='+channel);
  assert.equal(listings.reduce((a,l)=>a+l.skuCount,0),570);
  if(channel==='SHOPEE')assert.ok(listings.every(l=>l.skuCount<=50&&l.ratio<=7));
  if(channel==='LAZADA')assert.ok(listings.every(l=>l.skuCount<=60));
}
console.log('✓ Catalogue: all 570 products mapped per channel, marketplace limits verified');

const plans=(await request('/store/plans/TH')).plans;
const plan=plans.find(p=>p.type==='DAILY_PACK'&&p.allowance==='1GB'&&p.days===7);
assert.ok(plan,'Seeded Thailand 1 GB/day 7 day plan');
const externalId='WEB-SMOKE-'+Date.now(), email='smoke@example.test';
const payload={channel:'WEB',externalId,customerName:'Demo Smoke Test',email,items:[{variationId:plan.id,quantity:3}]};
const order=await request('/orders','POST',payload);
const duplicate=await request('/orders','POST',payload);
assert.equal(order.id,duplicate.id);
assert.equal(order.units.length,3);
assert.equal(duplicate.units.length,3);
console.log('✓ Order creation: one order, exactly three units after duplicate request');

let issued;
for(let i=0;i<20;i++){
  issued=await request('/orders/'+order.id);
  if(issued.units.every(u=>u.status==='ISSUED'))break;
  await request('/fulfilment/process','POST',{});
  await pause(500);
}
assert.ok(issued.units.every(u=>u.status==='ISSUED'),'All three units fulfilled asynchronously');
const buyer=await request('/store/orders/'+order.id+'?email='+encodeURIComponent(email));
assert.ok(buyer.units.every(u=>u.qrCode&&u.deliveryStatus==='DELIVERED'));
const unit=issued.units[0];
const refund=await request('/refunds','POST',{orderId:order.id,unitId:unit.id,reason:'Smoke-test partial refund'});
await request('/refunds/'+refund.id,'PATCH',{status:'COMPLETED',buyerRefundMyr:unit.priceMyr,providerCreditUsd:0,note:'Demo zero credit'});
const after=await request('/orders/'+order.id);
assert.equal(after.units.filter(u=>u.status==='REFUNDED').length,1);
assert.equal(after.units.filter(u=>u.status==='ISSUED').length,2);
const sanitized=await request('/store/orders/'+order.id+'?email='+encodeURIComponent(email));
assert.ok(!sanitized.units.find(u=>u.id===unit.id).qrCode);
assert.equal(after.buyerRefundMyr,unit.priceMyr);
assert.equal(after.providerCreditMyr,0);
console.log('✓ Per-unit fulfilment, partial refund, zero manual credit and QR blocking verified');

for(const channel of ['SHOPEE','LAZADA']){
  await request('/integrations/'+channel+'/sync','POST',{});
  const a=await request('/orders?channel='+channel);
  await request('/integrations/'+channel+'/sync','POST',{});
  const b=await request('/orders?channel='+channel);
  assert.equal(a.total,b.total,'Duplicate marketplace imports must not create duplicate orders');
  assert.ok(a.total>0);
}
await request('/reports');
await request('/webhooks');
console.log('✓ Mock Shopee and Lazada imports, reports and webhook logs verified');
console.log('All demo smoke checks passed.');
