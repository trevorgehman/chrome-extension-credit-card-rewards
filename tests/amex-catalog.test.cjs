const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={Date};vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/amex-catalog.js','utf8'),ctx);
const make=(hasAdd,expiry='1/15/27')=>({textContent:'Example Spend $99 or more, earn $25 Expires '+expiry,querySelector:s=>s==='h3'?{textContent:'Example'}:hasAdd?{matches:()=>false,getAttribute:()=>null}:null,querySelectorAll:()=>[{textContent:'Example'},{textContent:'Spend $99 or more, earn $25'}]});
test('Amex list parser recognizes observed blank plus controls and two-digit expiry',()=>{
 const result=ctx.AmexCatalog.row(make(true));assert.equal(result.canAdd,true);assert.equal(result.merchant,'Example');assert.equal(result.headline,'Spend $99 or more, earn $25');assert.equal(result.expirationDate,'2027-01-15');
});
test('missing Amex plus button does not imply successful enrollment',()=>{
 assert.equal(ctx.AmexCatalog.row(make(false)).activationStatus,'unknown');assert.equal(ctx.AmexCatalog.row(make(false,'2/30/26')).expirationDate,null);
});
test('Amex detail captures its explicit HTTP merchant link and keeps full terms',()=>{
 ctx.OfferCatalog={domain:value=>({domain:new URL(value).hostname,url:value})};
 const modal={querySelector:()=>({getAttribute:()=> 'http://example.com'}),querySelectorAll:()=>[{textContent:'Spend $99, earn $25.'},{textContent:'Annual subscription only.'}]};
 const record=ctx.AmexCatalog.detail({merchant:'Example',headline:'Spend $99, earn $25'},modal);
 assert.equal(record.domains[0],'example.com');assert.equal(record.activated,true);assert.match(record.rawTerms,/Annual subscription only/);
});
