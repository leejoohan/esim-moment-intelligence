import test from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS, sourceProducts, generateGroups, groupCoverage, validateCoverage, validateGroup, defaultPrice, normalizeCountry, normalizeType} from '../src/grouping.js';

const products=sourceProducts();
const groups=generateGroups(products);

test('actual complete 570-product provider catalogue is imported, no duplicate product code or dropped country',()=>{
  assert.equal(products.length,570);
  assert.equal(new Set(products.map(p=>p.code)).size,570);
  assert.equal(products.filter(p=>p.type==='DAILY_PACK').length,360);
  assert.equal(products.filter(p=>p.type==='DATA_PACK').length,210);
  assert.equal(products.filter(p=>p.countryCode==='HK|MO').length,162);
  assert.ok(products.some(p=>p.allowance==='Unlimited'));
  assert.ok(products.some(p=>p.allowance==='100GB'));
  const thProduct = products.find(p=>p.countryCode==='TH'&&p.type==='DAILY_PACK'&&p.days===7&&p.allowance==='1GB');
  assert.ok(thProduct);
  assert.equal(defaultPrice(thProduct.costUsd),23.40);
});

test('selected mockup grouping: 10 website, 41 Shopee, 11 Lazada; all 570 products each',()=>{
  assert.deepEqual(Object.fromEntries(CHANNELS.map(channel=>[channel,groups.filter(g=>g.channel===channel).length])),{WEB:10,SHOPEE:41,LAZADA:11});
  for(const channel of CHANNELS){
    const selected=groups.filter(g=>g.channel===channel);
    assert.equal(selected.reduce((sum,g)=>sum+g.skuCount,0),570);
    const productCodes=selected.flatMap(g=>g.products.map(p=>p.code));
    assert.equal(new Set(productCodes).size,570);
    for(const g of selected)assert.doesNotThrow(()=>validateGroup(channel,g.products,p=>defaultPrice(p.costUsd)));
  }
  assert.equal(validateCoverage(products,groups),true);
  assert.equal(groupCoverage(products,groups).reduce((n,p)=>n+p.products,0),570);
});

test('readme China day pass 1–3GB, 4–12 days example exactly 24 variations and RM17.28–113.88',()=>{
  const listing=groups.find(g=>g.channel==='SHOPEE'&&g.countryCode==='CN'&&g.type==='DAILY_PACK'&&g.skuCount===24);
  assert.ok(listing);
  assert.deepEqual(listing.days,[4,5,6,7,8,9,10,12]);
  assert.equal(listing.minPrice,17.28);assert.equal(listing.maxPrice,113.88);
  assert.ok(listing.ratio<7);
  // Approved example price override must pass; an outlier override must fail.
  assert.doesNotThrow(()=>validateGroup('SHOPEE',listing.products,p=>p.days===7&&p.allowance==='2GB'?49.90:defaultPrice(p.costUsd)));
  assert.throws(()=>validateGroup('SHOPEE',listing.products,p=>p.days===7&&p.allowance==='2GB'?1000:defaultPrice(p.costUsd)),/price ratio/);
});

test('reject group variant duplicates/holes/country mismatches or zero prices',()=>{
  const group=groups.find(g=>g.channel==='WEB'&&g.countryCode==='CN'&&g.type==='DATA_PACK');
  assert.ok(group);
  assert.throws(()=>validateGroup('WEB',[...group.products,group.products[0]],()=>1),/Duplicate/);
  assert.throws(()=>validateGroup('WEB',group.products.slice(1),()=>1),/missing variation/);
  assert.throws(()=>validateGroup('WEB',[...group.products,{...group.products[0],countryCode:'TH'}],()=>1),/mix destinations/);
  assert.throws(()=>validateGroup('WEB',group.products,()=>0),/positive/);
  assert.throws(()=>validateCoverage(products,groups.slice(1)),/coverage mismatch/);
});

test('Shopee cap, Lazada cap and exact inclusive 7x price ratio are enforced',()=>{
  const rows=Array.from({length:61},(_,i)=>({code:'P'+i,countryCode:'CN',type:'DATA_PACK',allowance:'1GB',days:i+1}));
  assert.doesNotThrow(()=>validateGroup('SHOPEE',rows.slice(0,50),r=>r.days===2?70:10));
  assert.throws(()=>validateGroup('SHOPEE',rows.slice(0,50),r=>r.days===2?70.01:10),/ratio/);
  assert.throws(()=>validateGroup('SHOPEE',rows.slice(0,51),()=>10),/SKU cap/);
  assert.doesNotThrow(()=>validateGroup('LAZADA',rows.slice(0,60),r=>r.days===2?1000:1));
  assert.throws(()=>validateGroup('LAZADA',rows,()=>10),/SKU cap/);
  assert.doesNotThrow(()=>validateGroup('WEB',rows,r=>r.days===2?1000:1));
});

test('pricing exact half-up and country aliases',()=>{
  assert.equal(defaultPrice(1.01,1.5,1),1.52);
  assert.equal(defaultPrice(8.04,4,1.5),48.24);
  assert.equal(defaultPrice(2.84,4,1.5),17.04);
  assert.equal(normalizeCountry('Hong Kong & Macau'),'HK|MO');
  assert.equal(normalizeCountry('HK-MO'),'HK|MO');
  assert.equal(normalizeCountry('thailand'),'TH');
  assert.equal(normalizeType('Day pass'),'DAILY_PACK');
});

test('deterministic group membership survives source ordering',()=>{
  assert.deepEqual(groups.map(g=>g.groupKey),generateGroups([...products].reverse()).map(g=>g.groupKey));
});
