import test from 'node:test';
import assert from 'node:assert/strict';

// A small deterministic repository verifies service behavior without starting MySQL.
// The optional operations-mysql.test.js exercises actual constraints and transactions.
function intakeRepository(){
  let stored, eventCount=0;
  const db={
    settings:{findUnique:async()=>({fxRate:4})},
    variation:{findMany:async()=>[{id:'variant',productId:'product',channel:'WEB',priceMyr:23.4,listing:{status:'PUBLISHED'},product:{name:'Thailand 1GB/day 7d',country:'Thailand',allowance:'1GB',days:7,costUsd:3.9}}]},
    order:{
      findUnique:async({where})=>stored?.externalId===where.channel_externalId.externalId&&stored?.channel===where.channel_externalId.channel?stored:null,
      create:async({data})=>{stored={id:'order',...data,units:data.units.create.map((u,i)=>({id:'unit-'+i,...u})),refunds:[]};return stored;},
    },
    webhookEvent:{create:async()=>{eventCount++;}},
    $transaction:async(fn)=>fn(db),
  };
  return {db,eventCount:()=>eventCount};
}
test('service intake makes one eSIM per paid quantity, ignores client money, and reuses an identical order',async()=>{
  const {createOrder}=await import('../src/operations.js');
  const {db,eventCount}=intakeRepository();
  const body={externalId:'reference',channel:'WEB',email:' Buyer@example.test ',customerName:'Buyer',feesMyr:9999,items:[{variationId:'variant',quantity:2},{variationId:'variant',quantity:1}]};
  const first=await createOrder(body,{db}), replay=await createOrder(body,{db});
  assert.equal(first.id,replay.id);
  assert.equal(first.units.length,3);
  assert.equal(first.grossMyr,70.2);
  assert.equal(first.feesMyr,0);
  assert.equal(first.email,'buyer@example.test');
  assert.equal(first.status,'PROCESSING');
  assert.equal(new Set(first.units.map(u=>u.idempotencyKey)).size,3);
  assert.deepEqual(first.units.map(u=>u.idempotencyKey),replay.units.map(u=>u.idempotencyKey));
  assert.equal(eventCount(),1);
  await assert.rejects(createOrder({...body,email:'intruder@example.test'},{db}),e=>e.status===409);
  await assert.rejects(createOrder({...body,items:[{variationId:'variant',quantity:4}]},{db}),e=>e.status===409);
  await assert.rejects(createOrder({...body,channel:'SHOPEE'},{db}),e=>e.status===403);
});
test('provider webhook rejects invalid signature before any database write',async()=>{
  const {handleProviderWebhook}=await import('../src/operations.js');
  const inaccessibleDB=new Proxy({}, {get(){throw Error('Unexpected DB access');}});
  await assert.rejects(handleProviderWebhook({code:'0000',sign:'not-supported',data:{eventType:1}},{db:inaccessibleDB}),e=>e.status===401);
});
