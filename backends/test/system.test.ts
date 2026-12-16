import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type { Server } from 'node:http';
import type { Prisma } from '@prisma/client';
import { aggregateReport, reportWhere, redactPayload, registerSystem, type SystemDatabase, type WebhookEventEntry } from '../src/system.js';
import { createRouter, createHttpServer, httpError } from '../src/server.js';
import { serializeOrder, type UnitSource, type RefundSource, type OrderSource, type AdminOrderView } from '../src/operations-logic.js';

function fixture() {
  const date=new Date('2026-06-22T16:05:00Z');
  const unit=(id:string,country:string,status='ISSUED',priceMyr=23.4,costUsd=3.9,fxRate=4):UnitSource=>({
    id,country,status,priceMyr,costUsd,fxRate,iccid:'fixture-'+id,deliveryStatus:'DELIVERED',qrCode:'LPA:1$mock$fixture',
    orderId:'fixture',ordinal:id.charCodeAt(0),productId:'fixture-product',variationId:null,
    productName:'Fixture plan',allowance:'1GB',days:1,activation:'NOT_ACTIVE',createdAt:date,updatedAt:date
  });
  const orderFields={customerName:'Fixture customer',email:'fixture@example.com',status:'COMPLETED',updatedAt:date};
  const refundFields={reason:'Fixture refund',activationAtRequest:'NOT_ACTIVE',createdAt:date,updatedAt:date};
  const rows:OrderSource[]=[{
    ...orderFields,id:'web-1',externalId:'web-1',channel:'WEB',createdAt:date,grossMyr:70.2,feesMyr:0,
    units:[unit('a','Thailand'),unit('b','Thailand'),unit('c','Thailand','REFUNDED')],
    refunds:[{...refundFields,orderId:'web-1',id:'r1',unitId:'c',status:'COMPLETED',buyerRefundMyr:23.4,providerCreditMyr:8} satisfies RefundSource]
  },{
    ...orderFields,id:'shop-1',externalId:'shop-1',channel:'SHOPEE',createdAt:new Date('2026-06-22T15:55:00Z'),grossMyr:30.01,feesMyr:2.01,
    units:[unit('d','Singapore','ISSUED',20,2,4),{...unit('e','Japan','PROCESSING',10.01,3,4),iccid:null,qrCode:null}],
    refunds:[{...refundFields,orderId:'shop-1',id:'r2',unitId:'d',status:'REQUESTED',buyerRefundMyr:5,providerCreditMyr:0} satisfies RefundSource]
  }];
  return rows.map(row=>serializeOrder(row,{redactQr:true}));
}

test('profit, per-channel, per-day and destinations reconcile stored transaction costs/refunds',()=>{
  const rows=fixture();
  assert.equal(rows[0].profitMyr,8);
  assert.equal(rows[1].profitMyr,20);
  const r=aggregateReport(rows);
  assert.equal(r.grossMyr,100.21);
  assert.equal(r.proceedsMyr,98.2);
  assert.equal(r.providerCostMyr,54.8);
  assert.equal(r.buyerRefundMyr,23.4);
  assert.equal(r.providerCreditMyr,8);
  assert.equal(r.netRefundMyr,-15.4);
  assert.equal(r.profitMyr,28);
  assert.deepEqual(r.units,{issued:3,processing:1,failed:0,refunded:1,queued:0});
  assert.deepEqual(r.counts,{orders:2,units:5});
  assert.deepEqual(r.daily,[{date:'2026-06-22',profitMyr:20},{date:'2026-06-23',profitMyr:8}]);
  assert.equal(Math.round(r.channels.reduce((sum,row)=>sum+row.profitMyr,0)*100),2800);
  assert.equal(Math.round(r.destinations.reduce((sum,row)=>sum+row.profitMyr,0)*100),2800);
  assert.equal(r.destinations.find(row=>row.country==='Thailand')?.profitMyr,8);
  assert.equal(r.recentOrders[0].id,'web-1');
  assert.ok(r.recentOrders.every(o=>o.units.every(u=>!u.qrCode)));
});

test('report dates are Malaysia-local inclusive boundaries and bad filters rejected',()=>{
  assert.deepEqual(reportWhere({channel:'web',from:'2026-06-22',to:'2026-06-23'}),{
    channel:'WEB',createdAt:{gte:new Date('2026-06-21T16:00:00Z'),lte:new Date('2026-06-23T15:59:59.999Z')}
  });
  assert.deepEqual(reportWhere({channel:'ALL'}),{});
  assert.throws(()=>reportWhere({channel:'other'}),{status:400});
  assert.throws(()=>reportWhere({from:'2026-06-30',to:'2026-06-29'}),{status:400});
  assert.throws(()=>reportWhere({from:'2026-02-31'}),{status:400});
});

test('empty aggregate is numeric with every channel',()=>{
  const r=aggregateReport([]);
  assert.equal(r.profitMyr,0);
  assert.deepEqual(r.daily,[]);
  assert.deepEqual(r.channels.map(c=>c.channel),['WEB','SHOPEE','LAZADA']);
  assert.deepEqual(r.destinations,[]);
});

test('webhook payload redaction preserves diagnostic metadata but strips secrets and QR strings',()=>{
  assert.deepEqual(redactPayload({type:'PURCHASE',success:true,sign:'private',data:[{qrcode:'abc',providerOrderNo:'safe',token:'xyz',value:'LPA:1$mock$abc'}]}),{type:'PURCHASE',success:true,sign:'[REDACTED]',data:[{qrcode:'[REDACTED]',providerOrderNo:'safe',token:'[REDACTED]',value:'[REDACTED]'}]});
});

// Drive the real HTTP handler without opening a listening socket. This also works
// in hosted sandboxes that reject local port binding.
async function request<T=unknown>(server:Server,method:string,url:string,payload?:string,headers:Record<string,string>={}):Promise<{status:number;headers:Record<string,string>;body:T}> {
  const req = Readable.from(payload === undefined ? [] : [Buffer.from(payload)]);
  Object.assign(req,{method,url,headers});
  return new Promise((resolve,reject)=>{
    let status=0;
    const responseHeaders:Record<string,string>={};
    const res={
      writableEnded:false,
      setHeader(k:string,v:string){responseHeaders[k]=v;},
      writeHead(s:number,h:Record<string,string>={}){status=s;Object.assign(responseHeaders,h);},
      end(body?:string){this.writableEnded=true; resolve({status,headers:responseHeaders,body:(body?JSON.parse(body):null) as T});}
    };
    try { server.emit('request',req,res); } catch(e) { reject(e); }
  });
}

test('router prioritizes literals, decodes params, handles query/JSON/CORS and returns standard errors',async()=>{
  const router=createRouter();
  router.get('/api/items/:id',({params,query})=>({params,query}));
  router.get('/api/items/report',()=>['literal']);
  router.post('/api/items/:id',({body,params})=>({body,params}));
  router.get('/api/fail',()=>{throw httpError(422,'Invalid plan');});
  router.get('/api/db-fail',()=>{throw Object.assign(new Error('do not disclose'),{code:'P1001'});});
  const server=createHttpServer(router,{bodyLimit:128,logger:{error(){}}});
  const result=await request(server,'GET','/api/items/report');
  assert.deepEqual(result.body,['literal']);
  const param=await request(server,'GET','/api/items/one%20two?q=abc');
  assert.deepEqual(param.body,{params:{id:'one two'},query:{q:'abc'}});
  const written=await request(server,'POST','/api/items/1',JSON.stringify({x:4}),{origin:'http://localhost:3001'});
  assert.deepEqual(written.body,{params:{id:'1'},body:{x:4}});
  assert.equal(written.headers['Access-Control-Allow-Origin'],'http://localhost:3001');
  assert.equal((await request(server,'OPTIONS','/api/items/1',undefined,{origin:'http://localhost:3000'})).status,204);
  assert.equal((await request(server,'GET','/api/absent')).status,404);
  assert.equal((await request(server,'POST','/api/items/1','bad')).status,400);
  assert.equal((await request(server,'POST','/api/items/1','x'.repeat(129))).status,413);
  assert.deepEqual((await request(server,'GET','/api/fail')).body,{error:'Invalid plan'});
  const dbError=await request(server,'GET','/api/db-fail');
  assert.equal(dbError.status,503);
  assert.ok(!JSON.stringify(dbError).includes('do not disclose'));
});

test('system endpoints query filters, mock sync audit and webhook list are connected to data layer',async()=>{
  const orders=fixture();
  const events:WebhookEventEntry[]=[];
  let orderWhere:Prisma.OrderWhereInput|undefined;
  let imported=0;
  let catalogueSeeded=0;
  const fakeDb:SystemDatabase<AdminOrderView>={
    order:{findMany:async options=>{orderWhere=options.where;return orders;}},
    providerProduct:{count:async()=>570},
    webhookEvent:{
      findFirst:async({where})=>events.find(e=>e.source===where.source&&e.type===where.type)||null,
      create:async({data})=>{const e={...data,id:String(events.length+1),createdAt:new Date()};events.unshift(e);return e;},
      findMany:async({where})=>events.filter(e=>!where.source||where.source===e.source),
      count:async({where})=>events.filter(e=>!where.source||where.source===e.source).length,
    },
  };
  const router=createRouter();
  registerSystem<AdminOrderView,typeof fakeDb,AdminOrderView>(router,{prisma:fakeDb,serializeOrder:row=>row,
    importMockMarketplaceOrders:async channel=>({channel,imported:++imported===1?1:0,orders:[orders[1]]}),
    seedCatalogue:async()=>{catalogueSeeded++}
  });
  const server=createHttpServer(router);
  const report=await request<{profitMyr:number}>(server,'GET','/api/reports?channel=web&from=2026-06-22');
  assert.equal(report.status,200);
  assert.equal(report.body.profitMyr,28);
  assert.equal(orderWhere?.channel,'WEB');
  const first=await request<{imported:number}>(server,'POST','/api/integrations/shopee/sync','{}');
  const second=await request<{imported:number}>(server,'POST','/api/integrations/SHOPEE/sync','{}');
  assert.equal(first.body.imported,1);
  assert.equal(second.body.imported,0);
  const provider=await request<{products:number}>(server,'POST','/api/integrations/PROVIDER/sync','{}');
  assert.equal(provider.body.products,570);
  assert.equal(catalogueSeeded,1);
  const integration=await request<Array<{mode:string;channel:string;lastSync:string|null}>>(server,'GET','/api/integrations');
  assert.deepEqual(integration.body.map(i=>i.mode),['MOCK','MOCK','MOCK','MOCK']);
  assert.ok(integration.body.find(i=>i.channel==='SHOPEE')?.lastSync);
  const logs=await request<{total:number;events:Array<{type:string;status:string}>}>(server,'GET','/api/webhooks?source=SHOPEE');
  assert.equal(logs.body.total,2);
  assert.equal(logs.body.events[0].type,'MOCK_SYNC');
  assert.equal(logs.body.events[0].status,'SUCCESS');
  assert.equal((await request(server,'POST','/api/integrations/nonexistent/sync','{}')).status,404);
});

test('every frontend contract endpoint resolves to a registered backend handler',async()=>{
  const {registerCatalogue}=await import('../src/catalogue.js');
  const {registerOperations}=await import('../src/operations.js');
  const router=createRouter();
  registerCatalogue(router);
  registerOperations(router);
  const fakeDb:SystemDatabase<AdminOrderView>={
    order:{findMany:async()=>[]},providerProduct:{count:async()=>0},
    webhookEvent:{findFirst:async()=>null,create:async()=>undefined,findMany:async()=>[],count:async()=>0}
  };
  registerSystem<AdminOrderView,typeof fakeDb,AdminOrderView>(router,{prisma:fakeDb,serializeOrder:row=>row,
    importMockMarketplaceOrders:async()=>({}),seedCatalogue:async()=>undefined});
  for (const [method,path] of [
    ['GET','/api/products'],['GET','/api/listings'],['GET','/api/listings/123'],['GET','/api/grouping'],['POST','/api/listings/regroup'],
    ['PATCH','/api/listings/123'],['GET','/api/pricing'],['PATCH','/api/variations/123'],['POST','/api/pricing/push'],['GET','/api/settings'],
    ['PATCH','/api/settings'],['GET','/api/store/destinations'],['GET','/api/store/plans/HK%7CMO'],['POST','/api/orders'],
    ['GET','/api/orders'],['GET','/api/orders/123'],['GET','/api/store/orders'],['GET','/api/store/orders/123'],['GET','/api/fulfilment'],
    ['POST','/api/fulfilment/123/retry'],['POST','/api/fulfilment/process'],['POST','/api/provider/webhook'],['GET','/api/refunds'],
    ['GET','/api/refunds/123'],['POST','/api/refunds'],['POST','/api/store/refunds'],['PATCH','/api/refunds/123'],['GET','/api/dashboard'],
    ['GET','/api/reports'],['GET','/api/integrations'],['POST','/api/integrations/SHOPEE/sync'],['GET','/api/webhooks']
  ]) assert.equal(typeof router.match(method,path)?.handler,'function',method+' '+path);
});
