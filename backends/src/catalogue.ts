import { randomUUID } from 'node:crypto';
import type { Prisma, ProviderProduct, Settings, PrismaClient } from '@prisma/client';
import type { Router } from './server.js';
import { prisma } from './db.js';
import {
  CHANNELS, COUNTRY_CODES, COUNTRY_NAMES, defaultPrice, groupCoverage, money,
  normalizeCountry, normalizeType, sortAllowance, validateCoverage, validateGroup, isChannel, isCountryCode
} from './grouping.js';

const SETTINGS_ID = 'global';
const bad = (message:string, status = 400) => Object.assign(new Error(message), {status});
type MoneyValue = number | string | Prisma.Decimal;
const number = (value:MoneyValue) => Number(value);
const optionalNumber = (v:MoneyValue|null|undefined) => v == null ? null : Number(v);
const txOptions = {isolationLevel:'Serializable',maxWait:10000,timeout:60000} as const;
const includeVariations = {variations:{include:{product:true}}} satisfies Prisma.ListingInclude;
type ListingWithVariations = Prisma.ListingGetPayload<{include:typeof includeVariations}>;
type VariationWithProduct = Prisma.VariationGetPayload<{include:{product:true}}> ;
type PricedVariation = Omit<VariationWithProduct,'priceMyr'> & {priceMyr:MoneyValue};
const errorMessage = (error:unknown):string => error instanceof Error ? error.message : String(error);

const settingsOf = async (db:Pick<Prisma.TransactionClient,'settings'>) => db.settings.findUniqueOrThrow({where:{id:SETTINGS_ID}});
const channelFilter = (value:unknown) => {
  if (!value) return undefined;
  const key=String(value).toUpperCase();
  if (!isChannel(key)) throw bad('Unsupported sales channel');
  return key;
};
const productSerializer = (product:ProviderProduct, settings:Settings) => ({
  id:product.id,code:product.code,name:product.name,country:product.country,countryCode:product.countryCode,
  type:product.type,allowance:product.allowance,days:product.days,validityDays:product.validityDays,
  costUsd:number(product.costUsd),priceMyr:defaultPrice(product.costUsd,settings.fxRate,settings.markup),rule:product.rule,activeType:product.activeType
});
const variationSerializer = (variation:Prisma.VariationGetPayload<{include:{product:true}}>, settings:Settings) => ({
  id:variation.id,listingId:variation.listingId,productId:variation.productId,code:variation.product.code,
  name:variation.product.name,country:variation.product.country,countryCode:variation.product.countryCode,type:variation.product.type,
  allowance:variation.product.allowance,days:variation.product.days,validityDays:variation.product.validityDays,
  rule:variation.product.rule,activeType:variation.product.activeType,channel:variation.channel,
  costUsd:number(variation.product.costUsd),defaultPrice:defaultPrice(variation.product.costUsd,settings.fxRate,settings.markup),
  priceMyr:number(variation.priceMyr),overridePrice:optionalNumber(variation.overridePrice),syncStatus:variation.syncStatus,
});
function listingSerializer(listing:ListingWithVariations, settings:Settings, include = false) {
  const priced = listing.variations.map(v => number(v.priceMyr));
  const min=priced.length ? Math.min(...priced) : 0;
  const max=priced.length ? Math.max(...priced) : 0;
  const {id,channel,country,countryCode,type,title,status}=listing;
  return {id,channel,country,countryCode,type,title,status,skuCount:priced.length,minPrice:min,maxPrice:max,ratio:min ? max/min : 0,
    ...(include ? {variations:listing.variations.map(v=>variationSerializer(v,settings)).sort((a,b)=>sortAllowance(a.allowance,b.allowance)||a.days-b.days)} : {})
  };
}

export async function groupingReport(db:PrismaClient = prisma) {
  const [products, groups, settings]=await Promise.all([db.providerProduct.findMany(),db.listing.findMany({include:includeVariations}),settingsOf(db)]);
  const violations: {listingId?:string;channel?:string;error:string}[]=[];
  for (const listing of groups) {
    try { validateGroup(listing.channel,listing.variations); }
    catch(error){violations.push({listingId:listing.id,channel:listing.channel,error:errorMessage(error)});}
  }
  try { validateCoverage(products,groups); } catch (error){violations.push({error:errorMessage(error)});}
  const result={
    totalProducts:products.length,
    counts:Object.fromEntries(CHANNELS.map(channel=>[channel,groups.filter(g=>g.channel===channel).length])),
    coverage:groupCoverage(products,groups),
    groups:groups.map(l=>listingSerializer(l,settings)),
    violations,
    valid:!violations.length,
  };
  return result;
}
function checkNumeric(value:unknown,label:string,positive=true):number {
  if (typeof value!=='number'||!Number.isFinite(value)||(positive?value<=0:value<0)||value>9999999) throw bad(label+' must be a valid '+(positive?'positive':'non-negative')+' number');
  return value;
}
function validateOrThrow(channel:string, variations:PricedVariation[]) {
  try {return validateGroup(channel,variations);}
  catch(err){throw bad(errorMessage(err));}
}
async function priceLock(tx:Prisma.TransactionClient) {
  // Serialize price mutations and grouping validation against each other.
  await tx.$queryRaw`SELECT id FROM Settings WHERE id = ${SETTINGS_ID} FOR UPDATE`;
}

export function registerCatalogue(router:Router) {

  router.get('/api/products',async({query})=>{
    const where:Prisma.ProviderProductWhereInput={};
    if(query.country)where.countryCode=normalizeCountry(query.country);
    if(query.type)where.type=normalizeType(query.type);
    const term=query.q?.trim();
    if(term)where.OR=[{code:{contains:term}},{name:{contains:term}},{allowance:{contains:term}}];
    const [products,settings]=await Promise.all([
      prisma.providerProduct.findMany({where,orderBy:[{countryCode:'asc'},{type:'asc'},{days:'asc'},{allowance:'asc'}]}),settingsOf(prisma)
    ]);
    return {products:products.map(p=>productSerializer(p,settings)),total:products.length};
  });

  router.get('/api/listings',async({query})=>{
    const where:Prisma.ListingWhereInput={};
    if(query.channel)where.channel=channelFilter(query.channel);
    if(query.country)where.countryCode=normalizeCountry(query.country);
    if(query.status)where.status=String(query.status).toUpperCase();
    const [groups,settings]=await Promise.all([prisma.listing.findMany({where,include:includeVariations,orderBy:[{countryCode:'asc'},{type:'asc'},{title:'asc'}]}),settingsOf(prisma)]);
    return {listings:groups.map(l=>listingSerializer(l,settings)), total:groups.length};
  });

  router.get('/api/listings/:id',async({params})=>{
    const [listing,settings]=await Promise.all([prisma.listing.findUnique({where:{id:params.id},include:includeVariations}),settingsOf(prisma)]);
    if(!listing)throw bad('Listing not found',404);
    return listingSerializer(listing,settings,true);
  });

  router.get('/api/grouping',()=>groupingReport(prisma));
  router.post('/api/listings/regroup',async()=>{
    // Grouping is already generated on seed. Revalidation is deliberately
    // non-destructive: past orders reference those stable variation IDs.
    const result=await groupingReport(prisma);
    if(!result.valid)throw bad('One or more existing listings violate current grouping constraints');
    return result;
  });

  router.patch('/api/listings/:id',async({params,body})=>{
    const status=String(body.status||'').toUpperCase();
    if(!['PUBLISHED','DRAFT'].includes(status))throw bad('Choose PUBLISHED or DRAFT');
    return prisma.$transaction(async tx=>{
      await priceLock(tx);
      const listing=await tx.listing.findUnique({where:{id:params.id},include:includeVariations});
      if(!listing)throw bad('Listing not found',404);
      validateOrThrow(listing.channel,listing.variations);
      const updated=await tx.listing.update({where:{id:listing.id},data:{status},include:includeVariations});
      return listingSerializer(updated,await settingsOf(tx),true);
    },txOptions);
  });

  router.get('/api/pricing',async({query})=>{
    const where:Prisma.VariationWhereInput={};
    if(query.channel)where.channel=channelFilter(query.channel);
    const product:Prisma.ProviderProductWhereInput={};
    if(query.country)product.countryCode=normalizeCountry(query.country);
    if(query.type)product.type=normalizeType(query.type);
    if(query.q?.trim())product.OR=[{code:{contains:query.q.trim()}},{name:{contains:query.q.trim()}}];
    if(Object.keys(product).length)where.product=product;
    const [settings,variations]=await Promise.all([settingsOf(prisma),prisma.variation.findMany({where,include:{product:true},orderBy:{id:'asc'}})]);
    return {fxRate:number(settings.fxRate),markup:number(settings.markup),variations:variations.map(v=>variationSerializer(v,settings))};
  });

  router.patch('/api/variations/:id',async({params,body})=>{
    if(!Object.hasOwn(body,'overridePrice'))throw bad('Provide overridePrice or null to clear it');
    const override=body.overridePrice===null?null:money(checkNumeric(body.overridePrice,'Override price'));
    if(override!==null&&override<=0)throw bad('Price must be at least RM 0.01');
    return prisma.$transaction(async tx=>{
      await priceLock(tx);
      const variation=await tx.variation.findUnique({where:{id:params.id},include:{product:true,listing:{include:includeVariations}}});
      if(!variation)throw bad('Variation not found',404);
      const settings=await settingsOf(tx);
      const priceMyr=override??defaultPrice(variation.product.costUsd,settings.fxRate,settings.markup);
      const siblings=variation.listing.variations.map(v=>v.id===variation.id?{...v,priceMyr}:v);
      validateOrThrow(variation.channel,siblings);
      const syncStatus=variation.channel==='WEB'?'SYNCED':'PENDING';
      const updated=await tx.variation.update({where:{id:variation.id},data:{overridePrice:override,priceMyr,syncStatus},include:{product:true}});
      return variationSerializer(updated,settings);
    },txOptions);
  });

  router.post('/api/pricing/push',async()=>{
    // Stub connector: a deterministic mock acknowledgement; production should
    // retain PENDING on connector failure and retry with rate limits/backoff.
    const result=await prisma.$transaction(async tx=>{
      await priceLock(tx);
      const pending=await tx.variation.findMany({where:{channel:{in:['SHOPEE','LAZADA']},syncStatus:'PENDING'},select:{id:true,channel:true,priceMyr:true}});
      for (const channel of ['SHOPEE','LAZADA']) {
        const changes=pending.filter(v=>v.channel===channel);
        if(changes.length) await tx.webhookEvent.create({data:{
          eventKey:'PRICE_PUSH:'+channel+':'+randomUUID(), source:channel, type:'PRICE_PUSH', reference:channel,
          status:'SUCCESS', payload:{mode:'MOCK',updated:changes.length,acknowledged:true,variationIds:changes.map(v=>v.id)}
        }});
      }
      if(pending.length)await tx.variation.updateMany({where:{id:{in:pending.map(v=>v.id)}},data:{syncStatus:'SYNCED'}});
      return pending.length;
    },txOptions);
    return {success:true,pushed:result,updated:result,mode:'MOCK'};
  });

  router.get('/api/settings',async()=>{const settings=await settingsOf(prisma);return {fxRate:number(settings.fxRate),markup:number(settings.markup),mode:'MOCK'};});
  router.patch('/api/settings',async({body})=>{
    const fxRate=body.fxRate===undefined?undefined:checkNumeric(body.fxRate,'Exchange rate');
    const markup=body.markup===undefined?undefined:checkNumeric(body.markup,'Markup');
    return prisma.$transaction(async tx=>{
      await priceLock(tx);
      const current=await settingsOf(tx);
      const nextFx=fxRate??number(current.fxRate);
      const nextMarkup=markup??number(current.markup);
      if(nextFx>999999||nextMarkup>999999||nextFx<0.0001||nextMarkup<0.0001)throw bad('FX and markup out of supported range');
      if(Number(nextFx.toFixed(4))!==nextFx||Number(nextMarkup.toFixed(4))!==nextMarkup)throw bad('FX and markup support at most four decimal places');
      const listings=await tx.listing.findMany({include:includeVariations});
      const updates=new Map<string, {priceMyr:number;syncStatus:string;ids:string[]}>();
      for(const listing of listings){
        const next=listing.variations.map(v=>({...v,priceMyr:v.overridePrice==null?defaultPrice(v.product.costUsd,nextFx,nextMarkup):number(v.overridePrice)}));
        if(next.some(v=>v.priceMyr>9999999999.99))throw bad('Calculated price exceeds supported range');
        validateOrThrow(listing.channel,next);
        for(const v of next){
          const previous=listing.variations.find(x=>x.id===v.id);
          if(!previous) throw new Error('Missing existing variation');
          if(number(previous.priceMyr)===v.priceMyr)continue;
          const syncStatus=listing.channel==='WEB'?'SYNCED':'PENDING';
          const key=v.priceMyr+'|'+syncStatus;
          const group: {priceMyr:number;syncStatus:string;ids:string[]} = updates.get(key) ?? {priceMyr:v.priceMyr,syncStatus,ids:[]};
          group.ids.push(v.id);
          updates.set(key,group);
        }
      }
      for(const {priceMyr,syncStatus,ids} of updates.values())await tx.variation.updateMany({where:{id:{in:ids}},data:{priceMyr,syncStatus}});
      await tx.settings.update({where:{id:SETTINGS_ID},data:{fxRate:nextFx,markup:nextMarkup}});
      return {fxRate:nextFx,markup:nextMarkup,updated:[...updates.values()].reduce((sum,row)=>sum+row.ids.length,0)};
    },txOptions);
  });

  router.get('/api/store/destinations',async()=>{
    const variations=await prisma.variation.findMany({where:{channel:'WEB',listing:{status:'PUBLISHED'}},include:{product:true}});
    return COUNTRY_CODES.map(countryCode=>{
      const rows=variations.filter(v=>v.product.countryCode===countryCode);
      if(!rows.length)return null;
      const from=(rows:VariationWithProduct[])=>rows.length?Math.min(...rows.map(v=>number(v.priceMyr))):null;
      return {country:COUNTRY_NAMES[countryCode],countryCode,fromPrice:from(rows),dailyFrom:from(rows.filter(v=>v.product.type==='DAILY_PACK')),totalFrom:from(rows.filter(v=>v.product.type==='DATA_PACK'))};
    }).filter(Boolean);
  });

  router.get('/api/store/plans/:countryCode',async({params})=>{
    const countryCode=normalizeCountry(params.countryCode);
    if(!isCountryCode(countryCode))throw bad('Unknown destination',404);
    const [variations,settings]=await Promise.all([
      prisma.variation.findMany({where:{channel:'WEB',listing:{status:'PUBLISHED'},product:{countryCode}},include:{product:true}}),settingsOf(prisma)
    ]);
    return {country:COUNTRY_NAMES[countryCode],countryCode,plans:variations.map(v=>variationSerializer(v,settings)).sort((a,b)=>sortAllowance(a.allowance,b.allowance)||a.days-b.days)};
  });
}
