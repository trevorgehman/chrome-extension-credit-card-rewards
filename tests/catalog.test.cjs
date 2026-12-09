const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({URL});vm.runInContext(fs.readFileSync(__dirname+'/../extension/catalog.js','utf8'),ctx);
const extract=ctx.OfferCatalog;
test('reward extractor distinguishes percentages from fixed cash rewards',()=>{
 assert.equal(extract.reward('25% cash back').value,25);assert.equal(extract.reward('$15 cash back').kind,'cash');assert.equal(extract.reward('Special offer'),null);
});
test('constraint extraction preserves qualifiers instead of rewriting spend rules',()=>{
 const terms='Get cash back. Spend at least $1,200. Maximum $30 per statement. New customers only.';
 const result=extract.constraints(terms);assert.ok(result.includes('Maximum $30 per statement.'));assert.ok(result.includes('Spend at least $1,200.'));
});
test('domains come from explicit destinations and omit tracking query data',()=>{
 assert.equal(extract.domain('https://www.example.com/shop?token=secret').domain,'example.com');
 assert.equal(extract.domain('https://www.example.com/shop?token=secret').url,'https://www.example.com/shop');
 assert.equal(extract.domain('https://secure.chase.com/out?to=example.com'),null);assert.equal(extract.domain('Example Shop'),null);
});
test('terms domains require website context and preserve subdomains',()=>{
 const found=extract.domainsFromTerms('Offer valid online only at US website bloomsybox.com. Shop online at shop.example.co.uk. Visit https://www.irobot.com/shop.');
 assert.deepEqual(Array.from(found,x=>x.domain),['bloomsybox.com','shop.example.co.uk','irobot.com']);
 assert.equal(extract.domainsFromTerms('Example.com is excluded. Call Chase.').length,0);
 assert.equal(extract.domainsFromTerms('Offer not valid at https://excluded.example.com.').length,0);
 assert.equal(extract.domainsFromTerms('Website secure.chase.com. Website tracking.example.com.').length,0);
});

test('Cardlytics intermediary is not a merchant destination',()=>{
 assert.equal(extract.domain('https://l.cardlytics.com/?target=hidden'),null);
 assert.equal(extract.domainsFromTerms('Visit https://l.cardlytics.com/').length,0);
});
test('additional terms wording captures domains without inferring merchant names',()=>{
 const terms='Learn more at dutch.com. Services only when you schedule on safelite.com; not valid on insurance claims. Check Jiffylubespecials.com for your nearest location!';
 assert.deepEqual(Array.from(extract.domainsFromTerms(terms),x=>x.domain),['dutch.com','safelite.com','jiffylubespecials.com']);
 assert.equal(extract.domainsFromTerms('Not valid when you schedule on excluded.com.').length,0);
});
test('embedded redirect target is decoded without retaining query tokens',()=>{
 assert.equal(extract.destination('https://l.cardlytics.com/?url=https%3A%2F%2Fwww.example.com%2Fshop%3Ftoken%3Dsecret').domain,'example.com');
 assert.equal(extract.destination('https://l.cardlytics.com/?url=https%3A%2F%2Fwww.example.com%2Fshop%3Ftoken%3Dsecret').url,'https://www.example.com/shop');
 assert.equal(extract.destination('https://l.cardlytics.com/?id=opaque'),null);
 assert.equal(extract.destination('https://l.cardlytics.com/?url=javascript:alert(1)'),null);
});
test('saved terms can be reprocessed without changing inspection time or offer terms',()=>{
 const result=extract.reprocess({rawTerms:'Learn more at dutch.com.',detailCheckedAt:'2026-09-14',domainEvidence:[],domains:[]});
 assert.equal(result.domains[0],'dutch.com');assert.equal(result.detailCheckedAt,'2026-09-14');assert.equal(result.rawTerms,'Learn more at dutch.com.');
});
test('new recommendation and local tiles share canonical IDs with classic grid tiles',()=>{
 for(const local of [false,true]){
   const fields=local?{'.inStoreOfferTileName':'Example Shop','[data-testid="in-store-offer-tile-headline"]':'5% cash back'}:{'.offerMerchantName':'Example Shop','[data-testid="offer-headline"]':'5% cash back'};
   const el={id:(local?'in-store-offer-':'offer-')+'FIGG:123',getAttribute:()=> '1 of 20 Example Shop 5% cash back Success Added',querySelector:s=>fields[s]?{textContent:fields[s]}:null};
   const record=extract.tile(el);assert.equal(record.offerId,'FIGG:123');assert.equal(record.merchant,'Example Shop');assert.equal(record.headline,'5% cash back');assert.equal(record.activated,true);
 }
});
