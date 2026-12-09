const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={URL,Intl,Date};vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/site-offers.js','utf8'),ctx);
const {match,expiration}=ctx.SiteOffers;
const now=new Date('2026-09-14T18:00:00Z');
const offer={activated:true,merchant:'Example',headline:'10% cash back',domains:['example.com'],rawTerms:'Offer expires 9/30/2026.'};
test('matches exact domain, www and subdomains but not lookalikes',()=>{
 for(const host of ['example.com','www.example.com','shop.example.com']) assert.equal(match('https://'+host,{offers:{a:offer}},now).offers.length,1);
 for(const url of ['https://notexample.com','https://example.com.evil.test','chrome://extensions','about:blank']) assert.equal(match(url,{offers:{a:offer}},now).offers.length,0);
});
test('known expired and inactive offers do not light the icon; same-day expiry remains eligible',()=>{
 const records={a:{...offer,rawTerms:'Offer expires 9/13/2026.'},b:{...offer,activated:false},c:{...offer,rawTerms:'Offer expires 9/14/2026.'}};
 assert.equal(match('https://example.com',{offers:records},now).offers.length,1);
 assert.equal(expiration({...offer,rawTerms:'Offer expires 2/30/2026.'}),null);
});
test('keeps per-card offers and does not broaden a specific subdomain',()=>{
 const records={a:{...offer,accountLabel:'Card A'},b:{...offer,accountLabel:'Card B'}};
 assert.equal(match('https://example.com',{offers:records},now).offers.length,2);
 assert.equal(match('https://example.com',{offers:{a:{...offer,domains:['shop.example.com']}}},now).offers.length,0);
});
test('user-confirmed Goop mapping matches an active offer without scraped domains',()=>{
 const catalog={offers:{a:{...offer,merchant:'Goop',domains:[]}},merchantDomains:{goop:{domains:['goop.com'],source:'user-confirmed'}}};
 assert.equal(match('https://www.goop.com/',catalog,now).offers.length,1);
 assert.equal(match('https://notgoop.com/',catalog,now).offers.length,0);
 assert.equal(match('https://goop.com/',{...catalog,offers:{a:{...catalog.offers.a,activated:false}}},now).offers.length,0);
});
test('site matches keep issuer identity for Chase and Amex offers',()=>{
 const result=match('https://example.com',{offers:{a:offer,b:{...offer,issuer:'amex'}}},now);
 assert.deepEqual(Array.from(result.offers,x=>x.issuer),['chase','amex']);
});
