const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx={URL,Intl,Date};for(const file of ['site-offers','rewards'])vm.runInNewContext(fs.readFileSync(__dirname+`/../extension/${file}.js`,'utf8'),ctx);
const R=ctx.Rewards;
const catalog={offers:{a:{issuer:'chase',accountKey:'card-a',accountLabel:'Sapphire Reserve (...1234)',merchant:'Goop',summary:'10% back',domains:['goop.com'],activated:true},b:{issuer:'amex',accountKey:'card-b',accountLabel:'Hilton Honors ending in 12345',merchant:'Goop',summary:'Spend $200 get $40',activated:true},c:{accountKey:'card-c',accountLabel:'Ink Preferred (...9876)',merchant:'eBay',summary:'5% back',activated:true,expirationDate:'2020-01-01'},d:{merchant:'Not enrolled',activated:false}}};
test('saved table retains offers on separate cards, expired offers are labeled, unconfirmed are excluded',()=>{
 const rows=R.records(catalog);assert.equal(rows.length,3);assert.equal(rows.find(r=>r.key==='c').status,'Expired');assert.equal(rows.find(r=>r.key==='a').number,'•••• 1234');assert.equal(rows.find(r=>r.key==='b').number,'•••• 12345');
 assert.equal(R.select(rows,{issuer:'chase'}).length,2);assert.equal(R.select(rows,{account:'card-b'}).length,1);
 assert.equal(R.select(rows,{query:'goop $40'}).length,1);assert.equal(R.select(rows,{query:'not here'}).length,0);
 assert.equal(R.select(rows,{column:'merchant'})[0].merchant,'eBay');assert.equal(R.select(rows,{column:'merchant',direction:-1})[0].merchant,'Goop');
});
test('inventory includes zero-offer accounts and avoids duplicating catalog cards',()=>{
 const rows=R.records(catalog),groups=R.accounts(rows,{a:{issuer:'chase',name:'Sapphire Reserve (...1234)'},b:{issuer:'chase',name:'Checking (...4444)'}});
 assert.equal(groups.length,4);assert.equal(groups.find(g=>g.label==='Checking (...4444)').count,0);assert.equal(groups.find(g=>g.key==='card-a').count,1);
});
test('progress counts checked accounts without treating active offers or unknown totals as inspected',()=>{
 let p=R.progress({accountsTotal:4,results:[{phase:'complete'},{phase:'running',active:100,detailsInspected:25,expected:100}]});assert.equal(p.value,.3125);assert.equal(p.inspected,25);
 p=R.progress({accountsTotal:2,results:[{phase:'running',detailsInspected:30,expected:null}]});assert.equal(p.value,0);assert.equal(p.expected,0);
 assert.equal(R.progress({}).value,null);
 assert.equal(R.progress({accountsTotal:2,results:[{phase:'complete'},{phase:'stopped'}]}).value,.5);
});
test('manual domain links are searchable; card palette defaults and number parsing do not guess',()=>{
 const rows=R.records({...catalog,merchantDomains:{goop:{domains:['goop.com']}}});assert.equal(R.select(rows,{query:'goop.com'}).length,2);
 assert.equal(R.cardDisplay('Business Card').number,'Number unavailable');assert.equal(R.palette('Unknown','chase')[0],'#0757a3');assert.equal(R.palette('Unknown','amex')[0],'#006fcf');
 assert.notEqual(R.palette('Delta SkyMiles Reserve','amex')[0],R.palette('Delta SkyMiles Gold','amex')[0]);
});

test('remaining time uses a compact approximation and updates even with incomplete data',()=>{
 const now=100000,run={issuer:'chase',processingStartedAt:40000,accounts:[{name:'A'},{name:'B'}],results:[{card:'A',phase:'running',detailsInspected:10,expected:20}]};
 assert.match(R.remaining(run,{},now),/^~\d+[smh]( \d+[sm])?$/);
 assert.match(R.remaining(run,{'chase:B':{expected:10}},now),/^~/);
 assert.notEqual(R.remaining({...run,progressAt:now},{},now),R.remaining({...run,progressAt:now},{},now+10000));
 assert.match(R.remaining({...run,results:[{card:'A',phase:'running',detailsInspected:1,expected:20}]},{},now),/^~/);
 assert.match(R.remaining({phase:'navigating',startedAt:now},{},now),/^~/);
 assert.equal(R.relativeTime(new Date(now-900000).toISOString(),now),'15 minutes ago');
 assert.equal(R.relativeTime(new Date(now-1000).toISOString(),now),'just now');
 assert.equal(R.siteIssuer('secure.chase.com'),'chase');assert.equal(R.siteIssuer('chase.com.fake.test'),null);assert.equal(R.siteIssuer('global.americanexpress.com'),'amex');
});

test('activation progress counts added accounts while details progress tracks its own pass',()=>{
 const results=[{phase:'added'},{phase:'added'},{phase:'running',expected:100,detailsInspected:0}];
 assert.equal(R.progress({stage:'activate',accountsTotal:5,results}).done,2);
 assert.equal(R.progress({stage:'details',accountsTotal:5,results}).done,0);
 results[0].phase='complete';assert.equal(R.progress({stage:'details',accountsTotal:5,results}).done,1);
});

test('current account ordinal starts at one and follows the active row in either pass',()=>{
 assert.equal(R.progress({accountsTotal:5,results:[]}).ordinal,1);
 assert.equal(R.progress({accountsTotal:5,results:[{phase:'running'}]}).ordinal,1);
 const results=[{card:'Duplicate label',phase:'added'},{card:'Duplicate label',phase:'added'},{phase:'running'}];
 assert.equal(R.progress({stage:'activate',accountsTotal:5,results}).ordinal,3);
 assert.equal(R.progress({stage:'details',accountsTotal:5,results}).ordinal,3);
 assert.equal(R.progress({accountsTotal:2,results:[{phase:'complete'},{phase:'complete'}]}).ordinal,2);
 assert.equal(R.progress({}).ordinal,null);
});
