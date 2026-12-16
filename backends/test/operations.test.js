import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { calculateProfit, deriveOrderStatus, serializeOrder, providerSignature, mockPurchaseResponse } from '../src/operations-logic.js';

const unit = (status = 'ISSUED', extra = {}) => ({ id:'unit1',productName:'Thailand 1GB/day',costUsd:'3.90',fxRate:'4',priceMyr:'23.40',
  status,iccid:'89970000000000000001',qrCode:'LPA:1$mock.invalid$TEST',deliveryStatus:'DELIVERED',providerOrderNo:'provider-one',idempotencyKey:'stable-key',...extra });
const order = (units, refunds = []) => ({ id:'order1',channel:'WEB',grossMyr:'70.20',feesMyr:0,units,refunds,events:[{payload:{sign:'secret',data:{qrCode:'LPA:SECRET',orderNo:'provider-one'}}}] });

test('profit accounts separately for buyer reimbursement and manual provider credit, including zero', () => {
  const units = [unit(),unit(),unit('REFUNDED')];
  const refund = {status:'COMPLETED',buyerRefundMyr:'23.40',providerCreditUsd:'2',providerCreditMyr:'8'};
  assert.deepEqual(calculateProfit(order(units,[refund])),{grossMyr:70.2,feesMyr:0,netProceedsMyr:46.8,providerCostMyr:46.8,buyerRefundMyr:23.4,providerCreditMyr:8,profitMyr:8});
  assert.equal(calculateProfit(order(units,[{...refund,providerCreditMyr:0}])).profitMyr,0);
  assert.equal(calculateProfit(order(units,[{...refund,status:'PENDING'}])).profitMyr,23.4);
  assert.equal(calculateProfit({...order(units,[refund]),feesMyr:2.1}).profitMyr,5.9);
});
test('unissued failed provider purchases cost nothing, but refunded issued units retain cost', () => {
  const units=[unit('QUEUED',{iccid:null}),unit('FAILED',{iccid:null}),unit('REFUNDED')];
  assert.equal(calculateProfit(order(units)).providerCostMyr,15.6);
});
test('derive status from every individual eSIM, not the first successful unit', () => {
  const states=(...statuses)=>statuses.map(status=>({status}));
  assert.equal(deriveOrderStatus(states('ISSUED','PROCESSING','QUEUED')),'PROCESSING');
  assert.equal(deriveOrderStatus(states('ISSUED','FAILED')),'FAILED');
  assert.equal(deriveOrderStatus(states('ISSUED','ISSUED')),'COMPLETED');
  assert.equal(deriveOrderStatus(states('ISSUED','REFUNDED')),'PARTIALLY_REFUNDED');
  assert.equal(deriveOrderStatus(states('REFUNDED','REFUNDED')),'REFUNDED');
});
test('buyer detail exposes only own eligible install data; lists and refunded units hide QR', () => {
  const o=order([unit(),unit('REFUNDED',{id:'unit2'})],[{status:'COMPLETED',providerCreditMyr:8,providerCreditUsd:2,buyerRefundMyr:23.4,note:'private note'}]);
  const buyer=serializeOrder(o,{buyer:true});
  assert.equal(buyer.units[0].qrCode,'LPA:1$mock.invalid$TEST');
  assert.equal(buyer.units[1].qrCode,undefined);
  assert.equal(buyer.units[1].iccid,undefined);
  assert.equal(buyer.units[0].providerOrderNo,undefined);
  assert.equal(buyer.units[0].idempotencyKey,undefined);
  assert.equal(buyer.units[0].costUsd,undefined);
  assert.equal(buyer.providerCostMyr,undefined);
  assert.equal(buyer.profitMyr,undefined);
  assert.equal(buyer.refunds[0].providerCreditUsd,undefined);
  assert.equal(buyer.events,undefined);
  const admin=serializeOrder(o);
  assert.equal(admin.units[1].qrCode,undefined);
  assert.equal(admin.events[0].payload.data.qrCode,undefined);
  assert.equal(admin.events[0].payload.sign,undefined);
  assert.equal(serializeOrder(o,{redactQr:true}).units[0].qrCode,undefined);
});
test('provider signature uses sorted non-empty nested paths, excludes sign, and includes secret both sides', () => {
  const body={sign:'ignore',code:'0000',data:{eventType:1,idempotencyKey:'abc',orderInfo:{orderNo:'X',qrCode:'LPA:1',optional:null}},msg:''};
  const expected=createHash('md5').update('secretcode0000data.eventType1data.idempotencyKeyabcdata.orderInfo.orderNoXdata.orderInfo.qrCodeLPA:1secret').digest('hex');
  assert.equal(providerSignature(body,'secret'),expected);
  assert.equal(providerSignature({...body,sign:'different'},'secret'),expected);
  assert.notEqual(providerSignature({...body,code:'4000'},'secret'),expected);
});
test('mock provider acceptance is idempotent by the same per-unit key',()=>{
  assert.deepEqual(mockPurchaseResponse('key-a'),mockPurchaseResponse('key-a'));
  assert.notEqual(mockPurchaseResponse('key-a').data.orderNo,mockPurchaseResponse('key-b').data.orderNo);
  assert.match(mockPurchaseResponse('key-a').data.orderNo,/^PV-MOCK-/);
});
