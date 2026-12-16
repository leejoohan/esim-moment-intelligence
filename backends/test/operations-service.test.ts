import test from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import type { OrderSource, UnitSource } from '../src/operations-logic.js';

// A small deterministic repository verifies service behavior without starting MySQL.
// The optional operations-mysql.test.ts exercises actual constraints and transactions.
type IntakeUnit = Pick<UnitSource, 'variationId' | 'productId' | 'ordinal' | 'productName' | 'country' | 'allowance' | 'days' | 'priceMyr' | 'costUsd' | 'fxRate' | 'idempotencyKey' | 'status' | 'deliveryStatus'>;
type IntakeData = Omit<OrderSource,'id'|'units'|'refunds'|'createdAt'|'updatedAt'> & { createdAt?: Date; units: { create: IntakeUnit[] } };
function intakeRepository(){
  let stored: OrderSource | undefined;
  let eventCount=0;
  const db={
    settings:{findUnique:async()=>({fxRate:4})},
    variation:{findMany:async()=>[{id:'variant',productId:'product',channel:'WEB',priceMyr:23.4,listing:{status:'PUBLISHED'},product:{name:'Thailand 1GB/day 7d',country:'Thailand',allowance:'1GB',days:7,costUsd:3.9}}]},
    order:{
      findUnique:async({where}: {where:{channel_externalId:{channel:string;externalId:string}}})=>stored?.externalId===where.channel_externalId.externalId&&stored?.channel===where.channel_externalId.channel?stored:null,
      create:async({data}: {data:IntakeData})=>{
        const createdAt = data.createdAt ?? new Date();
        const updatedAt = createdAt;
        stored = { ...data, id:'order', createdAt, updatedAt, refunds:[],
          units:data.units.create.map((u,i)=>({ ...u, id:'unit-'+i, orderId:'order', activation:'NOT_ACTIVE', createdAt, updatedAt })) };
        return stored;
      },
    },
    webhookEvent:{create:async()=>{eventCount++;}},
    $transaction:async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(db),
  };
  // The in-memory fake implements only the tested Prisma operations.
  return {db:db as unknown as PrismaClient,eventCount:()=>eventCount};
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
  await assert.rejects(createOrder({...body,email:'intruder@example.test'},{db}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===409);
  await assert.rejects(createOrder({...body,items:[{variationId:'variant',quantity:4}]},{db}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===409);
  await assert.rejects(createOrder({...body,channel:'SHOPEE'},{db}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===403);
});
test('provider webhook rejects invalid signature before any database write',async()=>{
  const {handleProviderWebhook}=await import('../src/operations.js');
  const inaccessibleDB=new Proxy({}, {get(){throw Error('Unexpected DB access');}});
  await assert.rejects(handleProviderWebhook({code:'0000',sign:'not-supported',data:{eventType:1}},{db:inaccessibleDB as unknown as PrismaClient}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===401);
});
