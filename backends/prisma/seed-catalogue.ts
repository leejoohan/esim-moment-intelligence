import type { Prisma, PrismaClient } from '@prisma/client';
import { CHANNELS, defaultPrice, generateGroups, sourceProducts, validateCoverage, validateGroup } from '../src/grouping.js';

// A few illustrative overrides from the approved admin mockups. They are only
// applied when the initial rows are created, so rerunning seed never clobbers edits.
const EXAMPLE_OVERRIDES = new Map([
  ['SHOPEE:CN:DAILY_PACK:2GB:7',49.9],
  ['WEB:CN:DAILY_PACK:1GB:4',17.9],
  ['LAZADA:CN:DATA_PACK:10GB:7',57.9],
  ['SHOPEE:SG:DAILY_PACK:1GB:5',18.9],
  ['LAZADA:HK|MO:DAILY_PACK:2GB:10',84.9],
]);

export async function seedCatalogue(prisma:PrismaClient) {
  const products = sourceProducts();
  // Group membership is independent of any later FX/price override. Price edits
  // must pass the existing grouping rather than moving an already-listed SKU.
  const groups = generateGroups(products);
  return prisma.$transaction(async db => {
    const settings = await db.settings.upsert({where:{id:'global'},create:{id:'global',fxRate:4,markup:1.5},update:{}});
    await db.providerProduct.createMany({data: products, skipDuplicates:true});
    const persisted = await db.providerProduct.findMany();
    const byCode = new Map(persisted.map(p => [p.code,p]));
    const listingData = groups.map(g => ({
      groupKey:g.groupKey,channel:g.channel,country:g.country,countryCode:g.countryCode,type:g.type,title:g.title,
      status:g.channel==='SHOPEE'&&g.countryCode==='CN'&&g.type==='DAILY_PACK'&&g.products.length===24&&g.days.includes(7) ? 'DRAFT' : 'PUBLISHED'
    }));
    await db.listing.createMany({data:listingData, skipDuplicates:true});
    const listings = await db.listing.findMany();
    const byGroup = new Map(listings.map(l => [l.groupKey,l]));
    const current = new Set((await db.variation.findMany({select:{channel:true,productId:true}})).map(v=>v.channel+':'+v.productId));
    const variations:Prisma.VariationCreateManyInput[] = [];
    for (const group of groups) {
      const listing=byGroup.get(group.groupKey);
      if (!listing) throw new Error('Missing seeded listing: '+group.groupKey);
      for (const p of group.products) {
        const product=byCode.get(p.code);
        if (!product) throw new Error('Missing seeded product: '+ p.code);
        if (current.has(group.channel+':'+product.id)) continue;
        const overridePrice=EXAMPLE_OVERRIDES.get([group.channel,p.countryCode,p.type,p.allowance,p.days].join(':')) ?? null;
        variations.push({
          channel:group.channel,listingId:listing.id,productId:product.id,overridePrice,
          priceMyr:overridePrice ?? defaultPrice(p.costUsd,settings.fxRate,settings.markup),
          syncStatus:overridePrice!=null&&group.channel==='SHOPEE'&&p.countryCode==='CN'?'PENDING':'SYNCED'
        });
      }
    }
    if (variations.length) await db.variation.createMany({data:variations,skipDuplicates:true});
    const allListings=await db.listing.findMany({include:{variations:{include:{product:true}}}});
    for (const listing of allListings) validateGroup(listing.channel,listing.variations);
    validateCoverage(products, allListings);
    const counts=Object.fromEntries(CHANNELS.map(channel=>[channel,allListings.filter(l=>l.channel===channel).length]));
    console.log('Catalogue seeded:',products.length,'provider products;',counts);
    return {products:products.length,counts};
  }, {timeout:60000,maxWait:10000,isolationLevel:'Serializable'});
}
