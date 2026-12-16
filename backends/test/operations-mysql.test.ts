import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { EsimUnit } from '@prisma/client';

// Explicit opt-in: requires Prisma generate plus migrated/seeded MySQL.
// Test uses a unique order and removes that order's dependent rows in finally.
test('MySQL end-to-end: idempotent order, per-unit callback, retry, partial refund, late callback', {skip:process.env.RUN_DB_TESTS !== '1'}, async()=>{
  const { prisma } = await import('../src/db.js');
  const { createOrder, settleSeedOrder, retryUnit, processFulfilment, handleProviderWebhook, requestRefund, updateRefund, serializeOrder, providerSignature } = await import('../src/operations.js');
  let orderId: string | undefined;
  try {
    const variation=await prisma.variation.findFirst({where:{channel:'WEB',listing:{status:'PUBLISHED'}}});
    assert.ok(variation,'Seed the catalogue before running MySQL test');
    const input={channel:'WEB',externalId:'TEST-FAIL-'+randomUUID(),customerName:'Test Buyer',email:'integration@example.invalid',items:[{variationId:variation.id,quantity:3}],feesMyr:999999};
    const submissions=await Promise.all([createOrder(input),createOrder(input)]);
    orderId=submissions[0].id;
    assert.equal(submissions[1].id,orderId);
    assert.equal(submissions[0].feesMyr,0,'browser cannot override trusted fees');
    assert.equal(submissions[0].units.length,3);
    assert.equal(new Set(submissions[0].units.map(u=>u.idempotencyKey)).size,3);
    await assert.rejects(createOrder({...input,email:'another@example.invalid'}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===409);
    await settleSeedOrder(orderId,{deferOrdinals:[3]});
    let dbOrder=await prisma.order.findUnique({where:{id:orderId},include:{units:{orderBy:{ordinal:'asc'}},refunds:true}});
    assert.ok(dbOrder);
    assert.deepEqual(dbOrder.units.map(u=>u.status),['FAILED','ISSUED','PROCESSING']);
    const failed=dbOrder.units[0], issued=dbOrder.units[1], pending=dbOrder.units[2];
    await retryUnit(failed.id);
    assert.equal((await prisma.esimUnit.findUnique({where:{id:failed.id}}))?.idempotencyKey,failed.idempotencyKey);
    await settleSeedOrder(orderId);
    const makeCallback=(u: EsimUnit, iccid: string | null)=>{const b={code:'0000',msg:'success',data:{eventType:1,idempotencyKey:u.idempotencyKey,orderInfo:{orderNo:u.providerOrderNo,iccid,qrCode:'LPA:1$mock.invalid$TEST'}}};return {...b,sign:providerSignature(b)};};
    const accepted=makeCallback(issued,issued.iccid);
    const deliveryCount=()=>prisma.webhookEvent.count({where:{orderId,type:'ESIM_DELIVERED'}});
    const before=await deliveryCount();
    await Promise.all([handleProviderWebhook(accepted),handleProviderWebhook(accepted)]);
    assert.equal(await deliveryCount(),before);
    await assert.rejects(handleProviderWebhook({...accepted,sign:'00000000000000000000000000000000'}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===401);
    await assert.rejects(requestRefund({orderId,unitId:issued.id,reason:'test'},{buyerEmail:'other@example.invalid'}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===404);
    const refund=await requestRefund({orderId,unitId:pending.id,reason:'Cancelled before issuance'});
    assert.equal(refund.status,'PENDING');
    await updateRefund(refund.id,{status:'APPROVED',buyerRefundMyr:Number(pending.priceMyr)});
    await assert.rejects(updateRefund(refund.id,{status:'COMPLETED'}),(e:unknown)=>e instanceof Error && 'status' in e && e.status===400);
    await updateRefund(refund.id,{status:'COMPLETED',providerCreditUsd:0});
    await handleProviderWebhook(makeCallback(pending,'89970000000000000000'));
    dbOrder=await prisma.order.findUnique({where:{id:orderId},include:{units:{orderBy:{ordinal:'asc'}},refunds:true}});
    assert.ok(dbOrder);
    assert.equal(dbOrder.units[2].status,'REFUNDED');
    assert.equal(dbOrder.units[2].deliveryStatus,'BLOCKED');
    assert.equal(dbOrder.units[2].qrCode,null);
    assert.equal(dbOrder.units[2].iccid,'89970000000000000000','late provider purchase retained for cost');
    assert.equal(dbOrder.status,'PARTIALLY_REFUNDED');
    assert.equal(serializeOrder(dbOrder,{buyer:true}).units[2].qrCode,undefined);
    assert.equal(serializeOrder(dbOrder).providerCreditMyr,0);
  } finally {
    if(orderId){
      await prisma.webhookEvent.deleteMany({where:{orderId}});
      await prisma.refund.deleteMany({where:{orderId}});
      await prisma.esimUnit.deleteMany({where:{orderId}});
      await prisma.order.delete({where:{id:orderId}});
    }
    await prisma.$disconnect();
  }
});
