import { randomUUID } from 'node:crypto';

const CHANNELS = ['WEB','SHOPEE','LAZADA'];
const INTEGRATIONS = [
  {channel:'PROVIDER',description:'Fixture catalogue and asynchronous mock eSIM issuance'},
  {channel:'WEB',description:'Direct store orders and simulated payment settlement'},
  {channel:'SHOPEE',description:'Simulated Malaysia shop orders and escrow proceeds'},
  {channel:'LAZADA',description:'Simulated Malaysia shop orders and finance transactions'},
];
const moneyFields = ['grossMyr','feesMyr','proceedsMyr','providerCostMyr','buyerRefundMyr','providerCreditMyr','netRefundMyr','profitMyr'];
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const cents = value => Math.round(num(value)*100);
const rm = value => value / 100;
const error = (status,message) => Object.assign(new Error(message),{status});

function orderAmounts(order) {
  const grossMyr=cents(order.grossMyr), feesMyr=cents(order.feesMyr);
  const providerCostMyr=cents(order.providerCostMyr), buyerRefundMyr=cents(order.buyerRefundMyr);
  const providerCreditMyr=cents(order.providerCreditMyr);
  const proceedsMyr=grossMyr-feesMyr;
  const netRefundMyr=providerCreditMyr-buyerRefundMyr; // signed adjustment
  return {grossMyr,feesMyr,proceedsMyr,providerCostMyr,buyerRefundMyr,providerCreditMyr,netRefundMyr,
    profitMyr:proceedsMyr-providerCostMyr+netRefundMyr};
}
const emptyAmounts = () => Object.fromEntries(moneyFields.map(k=>[k,0]));
const addAmounts = (target,source) => moneyFields.forEach(k=>target[k]+=source[k]);
const asMyr = amounts => Object.fromEntries(moneyFields.map(k=>[k,rm(amounts[k])]));
const localDate = date => new Date(date).toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'});

function allocate(amount,weights) {
  if (!weights.length) return [];
  const sum = weights.reduce((a,b)=>a+b,0);
  const normal = sum>0 ? weights : weights.map(()=>1);
  const total = normal.reduce((a,b)=>a+b,0);
  const target = Math.abs(amount);
  const shares = normal.map(w=>target*w/total);
  const base = shares.map(Math.floor);
  let remainder = target-base.reduce((a,b)=>a+b,0);
  const ranked = shares.map((share,i)=>({i,fraction:share-base[i]})).sort((a,b)=>b.fraction-a.fraction||a.i-b.i);
  for (let i=0;i<remainder;i++) base[ranked[i%ranked.length].i]++;
  return base.map(x=>amount<0?-x:x);
}

/** Attribute fees by unit sale-price share; refunds and cost by individual eSIM.
 * All amounts reconcile exactly to the order's profit at the cent level. */
function destinationProfits(order,amounts) {
  const units=order.units||[];
  if (!units.length) return [{country:'Unknown',profitCents:amounts.profitMyr}];
  const weight=units.map(unit=>Math.max(0,cents(unit.priceMyr)));
  const gross=allocate(amounts.grossMyr,weight);
  const fees=allocate(amounts.feesMyr,weight);
  let costWeights=units.map(unit=>unit.status==='ISSUED'||!!unit.iccid ? Math.max(0,cents(num(unit.costUsd)*num(unit.fxRate))) : 0);
  if (costWeights.every(v=>v===0)) costWeights=units.map(unit=>Math.max(0,cents(num(unit.costUsd)*num(unit.fxRate))));
  const cost=allocate(amounts.providerCostMyr,costWeights);
  const accepted=(order.refunds||[]).filter(r=>['APPROVED','COMPLETED'].includes(r.status));
  const refundWeight=units.map(unit=>accepted.filter(r=>r.unitId===unit.id).reduce((s,r)=>s+Math.max(0,cents(r.buyerRefundMyr)),0));
  const creditWeight=units.map(unit=>accepted.filter(r=>r.unitId===unit.id).reduce((s,r)=>s+Math.max(0,cents(r.providerCreditMyr)),0));
  const refunds=allocate(amounts.buyerRefundMyr,refundWeight.some(Boolean)?refundWeight:weight);
  const credits=allocate(amounts.providerCreditMyr,creditWeight.some(Boolean)?creditWeight:weight);
  return units.map((unit,i)=>({country:unit.country||'Unknown',profitCents:gross[i]-fees[i]-cost[i]-refunds[i]+credits[i]}));
}

export function aggregateReport(orders) {
  const totals=emptyAmounts(), byChannel=new Map(CHANNELS.map(ch=>[ch,emptyAmounts()]));
  const byDay=new Map(), byCountry=new Map();
  const units={issued:0,processing:0,failed:0,refunded:0,queued:0};
  const counts={orders:0,units:0};
  for (const order of orders) {
    const a=orderAmounts(order);
    counts.orders++;
    addAmounts(totals,a);
    if (!byChannel.has(order.channel)) byChannel.set(order.channel,emptyAmounts());
    addAmounts(byChannel.get(order.channel),a);
    if (order.createdAt && Number.isFinite(new Date(order.createdAt).valueOf())) {
      const date=localDate(order.createdAt);
      byDay.set(date,(byDay.get(date)||0)+a.profitMyr);
    }
    for (const unit of order.units||[]) {
      const state=String(unit.status).toLowerCase();
      if (Object.hasOwn(units,state)) units[state]++;
      counts.units++;
    }
    for (const row of destinationProfits(order,a)) {
      byCountry.set(row.country,(byCountry.get(row.country)||0)+row.profitCents);
    }
  }
  return {
    ...asMyr(totals), units, counts,
    daily:[...byDay].sort(([a],[b])=>a.localeCompare(b)).map(([date,profitMyr])=>({date,profitMyr:rm(profitMyr)})),
    channels:[...byChannel].map(([channel,a])=>({channel,...asMyr(a)})),
    destinations:[...byCountry].map(([country,profitMyr])=>({country,profitMyr:rm(profitMyr)})).sort((a,b)=>b.profitMyr-a.profitMyr),
    recentOrders:[...orders].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,8),
  };
}

function parseDate(value, end=false) {
  if (!value) return undefined;
  let normalized = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    const utcDate = new Date(normalized + 'T00:00:00.000Z');
    if (!Number.isFinite(utcDate.valueOf()) || utcDate.toISOString().slice(0,10)!==normalized) throw error(400,'Invalid report date');
    normalized += end?'T23:59:59.999+08:00':'T00:00:00.000+08:00';
  }
  const date = new Date(normalized);
  if (Number.isNaN(date.valueOf())) throw error(400,'Invalid report date');
  return date;
}
export function reportWhere(query={}) {
  const where={};
  if (query.channel && String(query.channel).toUpperCase() !== 'ALL') {
    const channel=String(query.channel).toUpperCase();
    if (!CHANNELS.includes(channel)) throw error(400,'Invalid sales channel');
    where.channel=channel;
  }
  const from=parseDate(query.from||query.start||query.startDate);
  const to=parseDate(query.to||query.end||query.endDate,true);
  if (from && to && from>to) throw error(400,'Report start date must not be after end date');
  if (from||to) where.createdAt={...(from?{gte:from}:{}),...(to?{lte:to}:{})};
  return where;
}

export function redactPayload(value) {
  if (Array.isArray(value)) return value.map(redactPayload);
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[
    k, /(?:qrcode|qr_code|lpa|activationcode|activation_code|authorization|password|secret|token|signature|^sign$|idempotencykey|idempotency_key)/i.test(k) ?
      '[REDACTED]' : redactPayload(v)
  ]));
  if (typeof value==='string' && /^LPA:1\$/i.test(value)) return '[REDACTED]';
  return value;
}

function normalizeChannel(value) {
  switch(String(value||'').toUpperCase()) {
    case 'WEBSITE': return 'WEB';
    case 'CATALOGUE': case 'CATALOG': case 'ESIM_PROVIDER': return 'PROVIDER';
    default: return String(value||'').toUpperCase();
  }
}

export function registerSystem(router,{prisma,serializeOrder,importMockMarketplaceOrders,seedCatalogue}) {
  const report = async ({query}) => {
    const records=await prisma.order.findMany({where:reportWhere(query),include:{units:true,refunds:true},orderBy:{createdAt:'desc'}});
    return aggregateReport(records.map(row=>serializeOrder(row,{redactQr:true})));
  };
  router.get('/api/dashboard',report);
  router.get('/api/reports',report);
  
  router.get('/api/integrations', async () => Promise.all(INTEGRATIONS.map(async integration=>{
    const latest=await prisma.webhookEvent.findFirst({
      where:{source:integration.channel,type:'MOCK_SYNC'}, orderBy:{createdAt:'desc'}
    });
    return {...integration,status:latest?.status==='FAILED'?'ERROR':'CONNECTED',mode:'MOCK',
      lastSync:latest?.createdAt??null};
  })));

  router.post('/api/integrations/:channel/sync', async ({params})=>{
    const channel=normalizeChannel(params.channel);
    if (!INTEGRATIONS.some(row=>row.channel===channel)) throw error(404,'Unknown integration');
    let result;
    try {
      if (channel==='SHOPEE'||channel==='LAZADA') result=await importMockMarketplaceOrders(channel);
      else if (channel==='PROVIDER') {
        // Fixture sync is additive and intentionally never resets existing overrides.
        await seedCatalogue(prisma);
        result={channel,products:await prisma.providerProduct.count(),imported:0,description:'Provider catalogue fixture synced'};
      } else result={channel,imported:0,description:'Direct website orders received through API'};
      const payload={
        channel,mode:'MOCK',imported:result.imported??0,
        ...(result.products!==undefined?{products:result.products}:{}),
        ...(result.description?{description:result.description}:{}),
        orders:(result.orders||[]).map(o=>({id:o.id,externalId:o.externalId,status:o.status})),
      };
      await prisma.webhookEvent.create({data:{
        eventKey:'mock-sync-'+randomUUID(),source:channel,type:'MOCK_SYNC',
        reference:channel,status:'SUCCESS',payload
      }});
      return {...payload,status:'SUCCESS',lastSync:new Date().toISOString(),orders:payload.orders};
    } catch (cause) {
      // Record failed sync as diagnostic best effort; preserve original exception.
      try { await prisma.webhookEvent.create({data:{
        eventKey:'mock-sync-'+randomUUID(),source:channel,type:'MOCK_SYNC',
        reference:channel,status:'FAILED',payload:{message:'Mock integration sync failed'}
      }}); } catch {}
      throw cause;
    }
  });

  router.get('/api/webhooks',async ({query})=>{
    const where={};
    if (query.source && String(query.source).toUpperCase()!=='ALL') where.source=normalizeChannel(query.source);
    if (query.status && String(query.status).toUpperCase()!=='ALL') where.status=String(query.status).toUpperCase();
    if (query.q) where.OR=[{reference:{contains:String(query.q)}},{type:{contains:String(query.q)}}];
    const requestedLimit=Number(query.limit);
    const take=Number.isInteger(requestedLimit)&&requestedLimit>0?Math.min(requestedLimit,250):250;
    const requestedOffset=Number(query.offset);
    const skip=Number.isInteger(requestedOffset)&&requestedOffset>0?requestedOffset:0;
    const [rows,total]=await Promise.all([
      prisma.webhookEvent.findMany({where,orderBy:{createdAt:'desc'},take,skip}),
      prisma.webhookEvent.count({where})
    ]);
    return {events:rows.map(row=>({
      id:row.id,source:row.source,type:row.type,reference:row.reference,status:row.status,
      createdAt:row.createdAt,payload:redactPayload(row.payload)
    })),total};
  });
}
