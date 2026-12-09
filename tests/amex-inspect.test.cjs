const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../extension/amex-inspect.js','utf8');
function setup(host='global.americanexpress.com'){
 let clicks=0;
 const node={tagName:'BUTTON',id:'offer-12345678',className:'offer-cta',textContent:'Add to Card',getClientRects:()=>[{}],getAttribute:()=>null,matches:()=>false,closest:()=>null,click(){clicks++;}};
 const ctx={location:{protocol:'https:',hostname:host},document:{querySelector:()=>null,getElementById:()=>null,querySelectorAll:sel=>sel==='[role="dialog"]'?[]:sel.startsWith('button')?[node]:[{...node,textContent:'Offers for card ending in 1234'}]},getComputedStyle:()=>({visibility:'visible'})};
 vm.runInNewContext(source,ctx);return {inspect:ctx.inspectAmexPage,clicks:()=>clicks};
}
test('Amex inspection is read-only and redacts account digits',()=>{
 const s=setup(),result=s.inspect();assert.equal(result.readOnly,true);assert.equal(s.clicks(),0);assert.equal(result.samples.length,1);
 assert.ok(!JSON.stringify(result).includes('1234'));
});
test('Amex inspection rejects unrelated sites',()=>{assert.throws(()=>setup('americanexpress.com.evil.test').inspect(),/Offers page/);});
