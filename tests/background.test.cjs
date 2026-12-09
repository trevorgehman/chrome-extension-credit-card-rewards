const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(__dirname + '/../extension/background.js','utf8');
function setup(accountURL) {
  let installed, archive, state, listener, updated, injected = 0, navigations = 0, sequence = 0, pingAlive = false, created = 0;
  const tab = {id:7, status:'complete',url:'https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub'};
  if (accountURL) tab.url = accountURL;
  const local = {};let catalogWrites=0;const sent=[],updates=[],requested=[];
  const timers=[];
  const icons=[],panels=[];let actionClick,activated,createdTab;
  const intervals=new Map();let intervalId=0;
  const chrome = {
    storage:{onChanged:{addListener(){}},local:{async setAccessLevel(){},async get(){return structuredClone(local);},async set(obj){if('offerCatalog' in obj)catalogWrites++;Object.assign(local,structuredClone(obj));},async remove(key){delete local[key];},async clear(){for(const key of Object.keys(local))delete local[key];}},session:{async get(){return {run:state,lastDebug:archive};},async set(obj){if ('run' in obj) state=structuredClone(obj.run);if ('lastDebug' in obj) archive=structuredClone(obj.lastDebug);},async remove(){state=undefined;},async clear(){state=undefined;archive=undefined;}}},
    sidePanel:{async setPanelBehavior(value){panels.push({behavior:value});},async setOptions(value){panels.push({options:value});},async open(value){panels.push({open:value});}},
    action:{onClicked:{addListener(fn){actionClick=fn;}},async setIcon(value){icons.push(value);},async setTitle(){},async setBadgeText(){}},
    runtime:{onStartup:{addListener(){}},getURL:p => 'chrome-extension://test/'+p,onInstalled:{addListener(fn){installed=fn;}},onMessage:{addListener(fn){listener=fn;}}},
    tabs:{onActivated:{addListener(fn){activated=fn;}},onCreated:{addListener(fn){createdTab=fn;}},async create(options){created++;tab.url=options.url;return tab;},async query(){return [tab];},async get(id){requested.push(id);return {...tab,id};},async update(id,options){updates.push({id,...options});navigations++;tab.url=options.url;return {...tab,id};},async sendMessage(id,msg){sent.push(msg);return msg.type === 'PING_RUN' && pingAlive ? {running:true,runId:state.id,attemptId:state.attemptId} : undefined;},onUpdated:{addListener(fn){updated=fn;}},onRemoved:{addListener(){}}},
    scripting:{async executeScript(){injected++;}}
  };
  const catalogContext={URL};vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/catalog.js','utf8'),catalogContext);
  vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/site-offers.js','utf8'),catalogContext);
  vm.runInNewContext(source,{importScripts(){},inspectAmexPage(){},SiteOffers:catalogContext.SiteOffers,OfferCatalog:catalogContext.OfferCatalog,setInterval:fn=>{intervals.set(++intervalId,fn);return intervalId;},clearInterval:id=>intervals.delete(id),setTimeout:fn=>timers.push(fn),chrome,console,URL,TextEncoder,Uint8Array,crypto:{subtle:require('node:crypto').webcrypto.subtle,randomUUID:()=>`id-${++sequence}`}});
  const popup={url:'chrome-extension://test/popup.html'};
  const send=(type,extra={},sender=popup)=>new Promise(resolve=>listener({type,...extra},sender,resolve));
  const report = (type, extra={}) => send(type,{runId:state.id,attemptId:state.attemptId,...extra},{tab:{id:7},frameId:0});
  return {sent,updates,requested,activate:id=>activated({tabId:id}),createTab:id=>createdTab({id}),catalogWrites:()=>catalogWrites,panels,actionClick:()=>actionClick(tab),icons,intervals,timers,local,installed:()=>installed(),send,report,tab,created:()=>created,setPingAlive:value=>pingAlive=value,navigations:()=>navigations,getState:()=>state,injected:()=>injected,updated:(change)=>updated(7,change)};
}
test('duplicate Start injects only one runner; stale progress is rejected',async()=>{
  const s=setup(); await Promise.all([s.send('START'),s.send('START')]);
  assert.equal(s.injected(),2); assert.equal(s.getState().phase,'navigating');
  await s.report('READY');assert.equal(s.getState().phase,'running');
  const reply=await s.send('PROGRESS',{runId:'wrong',results:[]},{tab:{id:7},frameId:0});
  assert.equal(reply.value.accepted,false);
});
test('Stop gates further progress and coerces completion to stopped',async()=>{
  const s=setup();await s.send('START');await s.report('READY');await s.send('STOP');
  const sender={tab:{id:7},frameId:0};
  const reply=await s.report('PROGRESS',{results:[],message:'late'});
  assert.equal(reply.value.accepted,false);
  await s.report('FINISH',{results:[],phase:'complete'});
  assert.equal(s.getState().phase,'stopped');
});
test('full reload pauses and does not reinject automatically',async()=>{
  const s=setup();await s.send('START');await s.report('READY');s.updated({status:'loading'});await s.send('STATUS');
  assert.equal(s.getState().phase,'running');
  s.updated({status:'complete'});await s.send('STATUS');await s.timers.shift()();assert.equal(s.injected(),2);assert.equal(s.getState().phase,'attention');
});
test('page scripts cannot trigger Start using a content-script sender',async()=>{
  const s=setup();const reply=await s.send('START',{}, {tab:{id:7},frameId:0});
  assert.equal(reply.ok,false);assert.equal(s.injected(),0);
});

test('account-specific Offers URL is preserved without another navigation',async()=>{
  const s=setup('https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub?accountId=123');
  await s.send('START');assert.equal(s.navigations(),0);assert.equal(s.getState().phase,'navigating');
  await s.report('READY');assert.equal(s.getState().phase,'running');
});
test('startup redirect reinjects and rejects the previous document handshake',async()=>{
  const s=setup();await s.send('START');const old={runId:s.getState().id,attemptId:s.getState().attemptId};
  s.updated({status:'loading'});await s.send('STATUS');assert.equal(s.getState().phase,'navigating');
  s.tab.url+='?accountId=123';s.updated({status:'complete'});await s.send('STATUS');
  assert.equal(s.injected(),4);assert.equal(s.navigations(),0);
  const stale=await s.send('READY',old,{tab:{id:7},frameId:0});assert.equal(stale.value.accepted,false);
  await s.report('READY');assert.equal(s.getState().phase,'running');
});
test('Stop during startup rejects late readiness and limits repeated redirects',async()=>{
  const s=setup();await s.send('START');await s.send('STOP');
  assert.equal((await s.report('READY')).value.accepted,false);
  const r=setup();await r.send('START');
  for(let i=0;i<7;i++){r.updated({status:'loading'});await r.send('STATUS');}
  assert.equal(r.getState().phase,'attention');
});

test('same-document loading keeps runner active; real replacement closes card status',async()=>{
  const s=setup();await s.send('START');await s.report('READY');
  await s.report('PROGRESS',{message:'Processing card',results:[{card:'Example (...0001)',added:0,status:'Running',phase:'running'}]});
  s.setPingAlive(true);s.updated({status:'loading'});s.updated({status:'complete'});await s.send('STATUS');
  assert.equal(s.getState().phase,'running');
  s.setPingAlive(false);s.updated({status:'complete'});await s.send('STATUS');
  assert.equal(s.getState().phase,'running');
  await s.timers.shift()();
  assert.equal(s.getState().phase,'attention');assert.equal(s.getState().results[0].phase,'stopped');
  assert.match(s.getState().results[0].status,/Stopped/);
});
test('debug log is redacted and Clear preserves latest debug report but resets UI',async()=>{
  const s=setup();await s.send('START');await s.report('READY');
  await s.report('PROGRESS',{message:'Sapphire (...0001) accountId=123456789',results:[]});
  const debug=(await s.send('DEBUG')).value;
  assert.ok(debug.includes('0.9.2'));assert.ok(!debug.includes('123456789'));assert.ok(!debug.includes('0001'));
  await s.send('STOP');await s.send('CLEAR');
  const cleared=JSON.parse((await s.send('DEBUG')).value);assert.ok(cleared.logs.length>0);assert.equal((await s.send('STATUS')).value.phase,'idle');
  await s.send('CLEAR');assert.equal(JSON.parse((await s.send('DEBUG')).value).logs.length,cleared.logs.length);
  await s.send('START');assert.ok(!((await s.send('DEBUG')).value).includes('accountId='));
});

test('Start from a blank tab navigates that tab without creating another',async()=>{
 const s=setup('about:blank');await s.send('START');assert.equal(s.created(),0);assert.equal(s.updates[0].id,7);assert.match(s.tab.url,/merchantOffers/);
});
test('active Chase dashboard is reused and cache flags preserve debug after Clear',async()=>{
 const s=setup();assert.equal((await s.send('STATUS')).value.hasCache,false);
 assert.equal((await s.send('STATUS')).value.hasDebug,false);
 await s.send('START');assert.equal(s.created(),0);await s.send('STOP');
 assert.equal((await s.send('STATUS')).value.hasCache,true);
 await s.send('CLEAR');const state=(await s.send('STATUS')).value;
 assert.equal(state.hasCache,false);assert.equal(state.hasDebug,true);
});

test('catalog preserves enriched terms across tile refresh and clears diagnostics separately',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 const data={accountIdentity:'synthetic-id',accountLabel:'Example',records:[{offerId:'demo',merchant:'Example shop',domains:['example.com'],rawTerms:'Spend $50.',detailCheckedAt:'2026-01-01',detailStatus:'partial'}],diagnostic:{merchant:'Example shop'}};
 assert.equal((await s.report('CATALOG',data)).ok,true);
 await s.report('CATALOG',{...data,diagnostic:null,records:[{offerId:'demo',merchant:'Example shop',domains:[],detailStatus:'not-inspected'}]});
 const catalog=JSON.parse((await s.send('CATALOG_EXPORT')).value);const record=Object.values(catalog.offers)[0];
 assert.equal(record.domains[0],'example.com');assert.equal(record.rawTerms,'Spend $50.');assert.ok(!JSON.stringify(catalog).includes('synthetic-id'));
 await s.send('EXTRACTION_CLEAR');assert.equal(JSON.parse((await s.send('EXTRACTION_EXPORT')).value).length,0);
 assert.equal(Object.keys(JSON.parse((await s.send('CATALOG_EXPORT')).value).offers).length,1);
 await s.send('STOP');await s.send('CLEAR');assert.equal(Object.keys(JSON.parse((await s.send('CATALOG_EXPORT')).value).offers).length,1);
 await s.send('CATALOG_CLEAR');assert.equal(Object.keys(JSON.parse((await s.send('CATALOG_EXPORT')).value).offers).length,0);
});

test('update removes intermediary domains while retaining merchant evidence and terms',async()=>{
 const s=setup();s.local.offerCatalog={offers:{a:{domains:['l.cardlytics.com','example.com'],domainEvidence:[{domain:'l.cardlytics.com'},{domain:'example.com'}],merchantUrls:['https://l.cardlytics.com/','https://example.com/'],rawTerms:'retained'},b:{domains:['l.cardlytics.com']}}};
 await s.installed();
 assert.deepEqual(s.local.offerCatalog.offers.a.domains,['example.com']);
 assert.equal(s.local.offerCatalog.offers.a.rawTerms,'retained');
 assert.equal(s.local.offerCatalog.offers.b.domainStatus,'unresolved');
});

test('transient ping failure recovers without stopping a healthy runner',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 s.updated({status:'complete'});await s.send('STATUS');
 s.setPingAlive(true);await s.timers.shift()();
 assert.equal(s.getState().phase,'running');
});

test('inspection cache is scoped to account and excludes stale details',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 await s.report('CATALOG',{accountIdentity:'first',accountLabel:'Example',records:[{offerId:'fresh',merchant:'Example',domains:['example.com'],rawTerms:'Shop online',extractorVersion:2,detailCheckedAt:new Date().toISOString()},{offerId:'old',merchant:'Example',extractorVersion:2,detailCheckedAt:'2020-01-01'}]});
 assert.deepEqual(Array.from((await s.report('CATALOG_STATUS',{accountIdentity:'first'})).value.inspected),['fresh']);
 assert.deepEqual(Array.from((await s.report('CATALOG_STATUS',{accountIdentity:'second'})).value.inspected),[]);
});

test('site popup matches local offers and navigation resets icon color',async()=>{
 const s=setup('https://shop.example.com/');
 s.local.offerCatalog={offers:{a:{merchant:'Example',accountLabel:'Card A',headline:'10% cash back',activated:true,domains:['example.com']}}};
 const reply=await s.send('SITE_OFFERS');assert.equal(reply.value.offers.length,1);
 s.updated({status:'complete'});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(s.icons.at(-1).path[16],'icons/green-16.png');
 s.tab.url='https://unrelated.test/';s.updated({status:'complete'});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(s.icons.at(-1).path[16],'icons/gray-16.png');
});
test('update seeds the supplied Goop association without changing extracted domains',async()=>{
 const s=setup('https://goop.com/');s.local.offerCatalog={offers:{a:{merchant:'Goop',activated:true,domains:[]}}};
 await s.installed();
 assert.equal(s.local.offerCatalog.merchantDomains.goop.source,'user-confirmed');
 assert.equal((await s.send('SITE_OFFERS')).value.offers.length,1);
 assert.equal(s.local.offerCatalog.offers.a.domains.length,0);
});
test('manual site link is local, merchant-scoped, and rejects changed tabs',async()=>{
 const s=setup('https://example.com/');s.local.offerCatalog={offers:{a:{merchant:'Example Store',activated:true,domains:[]}}};
 assert.equal((await s.send('LINK_SITE',{host:'other.com',merchant:'Example Store'})).ok,false);
 assert.equal((await s.send('LINK_SITE',{host:'example.com',merchant:'Unknown'})).ok,false);
 const result=await s.send('LINK_SITE',{host:'example.com',merchant:'Example Store'});
 assert.equal(result.value.offers.length,1);
 assert.equal(s.local.offerCatalog.merchantDomains['example store'].domains[0],'example.com');
});
test('Amex inspection rejects unrelated tabs and content-script requests',async()=>{
 const s=setup('https://example.com/');assert.equal((await s.send('AMEX_INSPECT')).ok,false);
 assert.equal((await s.send('AMEX_INSPECT',{}, {tab:{id:7},frameId:0})).ok,false);
});
test('Amex startup is routed independently and catalog identity cannot collide with Chase',async()=>{
 const s=setup('https://global.americanexpress.com/offers');await s.send('START_AMEX');assert.equal(s.getState().issuer,'amex');await s.report('READY');assert.equal(s.getState().phase,'running');
 await s.report('CATALOG',{accountIdentity:'same-id',accountLabel:'Example Amex',records:[{offerId:'same-offer',merchant:'Example',activated:true}]});
 await s.send('STOP');await s.report('FINISH',{phase:'stopped',results:[]});
 s.tab.url='https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub';await s.send('START');await s.report('READY');
 await s.report('CATALOG',{accountIdentity:'same-id',accountLabel:'Example Chase',records:[{offerId:'same-offer',merchant:'Example',activated:true}]});
 const records=Object.values(s.local.offerCatalog.offers);assert.equal(records.length,2);assert.notEqual(records[0].accountKey,records[1].accountKey);assert.deepEqual(records.map(x=>x.issuer),['amex','chase']);
});
test('intentional Amex page replacement resumes only its checkpoint destination',async()=>{
 const s=setup('https://global.americanexpress.com/offers');await s.send('START_AMEX');await s.report('READY');
 const before=s.getState().attemptId;
 const url='https://global.americanexpress.com/offers/enrolled?opaqueAccountId=example';
 await s.report('AMEX_NAV',{url,checkpoint:{cards:[],index:0,stage:'enrolled',results:[],seen:[],failed:[]}});
 s.tab.url=url;s.updated({status:'complete'});await s.send('STATUS');await s.timers.shift()();
 assert.equal(s.getState().phase,'navigating');assert.notEqual(s.getState().attemptId,before);assert.equal(s.injected(),4);
 await s.report('READY');assert.equal((await s.report('AMEX_RESUME')).value.checkpoint.stage,'enrolled');
});
test('Amex checkpoint never resumes on a different account or after Stop',async()=>{
 for(const stop of [false,true]){
  const s=setup('https://global.americanexpress.com/offers');await s.send('START_AMEX');await s.report('READY');
  await s.report('AMEX_NAV',{url:'https://global.americanexpress.com/offers/enrolled?opaqueAccountId=expected',checkpoint:{cards:[]}});
  s.tab.url='https://global.americanexpress.com/offers/enrolled?opaqueAccountId=other';s.updated({status:'complete'});await s.send('STATUS');
  if(stop)await s.send('STOP');await s.timers.shift()();assert.equal(s.injected(),2);
 }
});

test('activity icon advances frames and restores site indicator after completion',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 assert.equal(s.intervals.size,1);
 const tick=[...s.intervals.values()][0];
 await tick();const first=s.icons.at(-1).path[16];
 await tick();const second=s.icons.at(-1).path[16];
 assert.match(first,/activity-/);assert.notEqual(first,second);
 await s.report('HEARTBEAT');assert.equal(s.intervals.size,1);
 await s.report('FINISH',{phase:'complete',results:[],message:'Done'});
 assert.equal(s.intervals.size,0);
 assert.equal(s.icons.at(-1).path[16],'icons/chase-16.png');
 await tick();assert.equal(s.icons.at(-1).path[16],'icons/chase-16.png');
});

test('progress persists account discovery including accounts with no saved offers',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 await s.report('PROGRESS',{accounts:[{name:'Checking (...1234)'},{name:'Card (...9876)'}],results:[],message:'Discovered accounts'});
 assert.equal(s.getState().accountsTotal,2);assert.equal(Object.keys(s.local.accountInventory).length,2);
 await s.send('STOP');await s.send('CLEAR');assert.equal(Object.keys(s.local.accountInventory).length,2);
});
test('issuer icons and every animation frame exist and match the current tab',async()=>{
 const s=setup('https://global.americanexpress.com/offers');await s.send('START_AMEX');await s.report('READY');
 const tick=[...s.intervals.values()][0];
 for(let i=0;i<12;i++) {
  await tick();const paths=s.icons.at(-1).path;assert.match(paths[16],/amex-activity/);
  for(const path of Object.values(paths))assert.equal(fs.existsSync(__dirname+'/../extension/'+path),true);
 }
 s.tab.url='https://unrelated.example';await tick();assert.match(s.icons.at(-1).path[16],/generic-activity/);
 await s.send('STOP');assert.equal(s.icons.at(-1).path[16],'icons/gray-16.png');
 s.tab.url='https://global.americanexpress.com/offers';s.updated({url:s.tab.url});await s.send('STATUS');await new Promise(r=>setImmediate(r));assert.equal(s.icons.at(-1).path[16],'icons/amex-16.png');
 s.tab.url='https://chase.com.evil.example';s.updated({url:s.tab.url});await s.send('STATUS');await new Promise(r=>setImmediate(r));assert.equal(s.icons.at(-1).path[16],'icons/gray-16.png');
});

test('Open issuer navigates the current tab without starting collection or opening a panel',async()=>{
 for(const command of ['OPEN_CHASE','OPEN_AMEX']){const s=setup('https://example.com');await s.send(command);assert.equal(s.created(),0);assert.equal(s.updates[0].id,7);assert.match(s.tab.url,command==='OPEN_AMEX'?/americanexpress.com\/offers/:/merchantOffers/);assert.equal(s.injected(),0);assert.equal(s.getState(),undefined);assert.equal(s.panels.some(p=>p.open),false);}
});
test('successful card checks persist once and discovery preserves the timestamp',async()=>{
 const s=setup();await s.send('START');await s.report('READY');const accounts=[{name:'Card A'}];
 const row={card:'Card A',phase:'complete',expected:10,detailsInspected:10,status:'All counted offers have added confirmations'};
 await s.report('PROGRESS',{accounts,results:[row]});const stamp=s.local.accountInventory['chase:Card A'].lastCheckedAt;assert.ok(stamp);assert.equal(s.local.accountInventory['chase:Card A'].expected,10);
 await s.report('HEARTBEAT');assert.equal(s.local.accountInventory['chase:Card A'].lastCheckedAt,stamp);
 await s.send('STOP');await s.send('CLEAR');await s.send('START');await s.report('READY');await s.report('PROGRESS',{accounts,results:[]});assert.equal(s.local.accountInventory['chase:Card A'].lastCheckedAt,stamp);
});

test('default Quick and explicit Full modes are respected and changed headlines invalidate cached details',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 const record={offerId:'same',merchant:'Shop',headline:'10% back',rawTerms:'Online only',domains:['example.com'],detailCheckedAt:'2026-01-01T00:00:00Z'};
 await s.report('CATALOG',{accountIdentity:'first',records:[record]});assert.equal((await s.report('CATALOG_STATUS',{accountIdentity:'first'})).value.records.length,1);
 await s.report('CATALOG',{accountIdentity:'first',records:[{offerId:'same',merchant:'Shop',headline:'20% back'}]});assert.equal((await s.report('CATALOG_STATUS',{accountIdentity:'first'})).value.records.length,0);
 await s.report('CATALOG',{accountIdentity:'first',records:[record]});await s.send('STOP');await s.send('START',{mode:'full'});await s.report('READY');assert.equal(s.getState().mode,'full');assert.equal((await s.report('CATALOG_STATUS',{accountIdentity:'first'})).value.records.length,0);
});

test('native toolbar uses tab-specific panels with no enabled global fallback',async()=>{
 const s=setup();await new Promise(r=>setImmediate(r));
 assert.equal(s.panels.find(p=>p.behavior)?.behavior.openPanelOnActionClick,true);
 assert.equal(s.panels.find(p=>p.options?.tabId===7)?.options.path,'popup.html?tabId=7');
 assert.equal(s.panels.find(p=>p.options && p.options.tabId===undefined).options.enabled,false);
 assert.equal(s.panels.some(p=>p.options?.enabled && p.options.tabId===undefined),false);
 const manifest=JSON.parse(fs.readFileSync(__dirname+'/../extension/manifest.json','utf8'));
 assert.equal(manifest.side_panel,undefined);
 s.activate(8);s.createTab(9);s.updated({status:'complete'});await new Promise(r=>setImmediate(r));
 for(const id of [7,8,9])assert.equal(s.panels.find(p=>p.options?.tabId===id)?.options.path,`popup.html?tabId=${id}`);
 assert.equal(s.panels.some(p=>p.open),false);
 assert.equal((await s.send('STATUS',{}, {url:'chrome-extension://test/popup.html?tabId=7'})).ok,true);
 assert.equal((await s.send('STATUS',{}, {url:'chrome-extension://other/popup.html?tabId=7'})).ok,false);
});

test('catalog retains unseen offers, deduplicates updates, and skips unchanged writes',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 const one={offerId:'one',merchant:'One',headline:'10%',rawTerms:'Terms',domains:['one.test'],detailCheckedAt:'2026-01-01',expirationDate:'2099-01-01',activated:true,lastSeenAt:'2026-01-01'};
 const send=records=>s.report('CATALOG',{accountIdentity:'a',accountLabel:'A',records});
 await send([one,{offerId:'two',merchant:'Two',activated:true}]);const writes=s.catalogWrites();
 await send([{...one,lastSeenAt:'2026-10-01'}]);assert.equal(s.catalogWrites(),writes);assert.equal(Object.keys(s.local.offerCatalog.offers).length,2);
 await send([{offerId:'one',merchant:'One',headline:'10%',activated:false}]);const saved=Object.values(s.local.offerCatalog.offers).find(r=>r.offerId==='one');assert.equal(saved.rawTerms,'Terms');assert.equal(saved.activated,true);assert.equal(saved.expirationDate,'2099-01-01');assert.equal(Object.keys(s.local.offerCatalog.offers).length,2);
 await send([{offerId:'one',merchant:'One',expirationDate:'2000-01-01'}]);assert.equal(Object.keys(s.local.offerCatalog.offers).length,1);assert.equal(Object.values(s.local.offerCatalog.offers)[0].offerId,'two');
});
test('expiry cleanup removes only known past dates and keeps unknown, invalid and future dates',async()=>{
 const s=setup();s.local.offerCatalog={offers:{old:{expirationDate:'2000-01-01'},unknown:{merchant:'Unknown'},invalid:{expirationDate:'2000-99-99'},future:{expirationDate:'2099-12-31'}}};
 await s.send('STATUS');assert.deepEqual(Object.keys(s.local.offerCatalog.offers).sort(),['future','invalid','unknown']);
});
test('completed inspection without a domain is reused on future quick runs',async()=>{
 const s=setup();await s.send('START');await s.report('READY');await s.report('CATALOG',{accountIdentity:'a',records:[{offerId:'offline',merchant:'Offline',rawTerms:'Terms without a website',detailCheckedAt:'2026-01-01',domains:[]}]});
 assert.equal((await s.report('CATALOG_STATUS',{accountIdentity:'a'})).value.records.length,1);
});

test('final session diagnostics retain an unconfirmed renewal in the debug export',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 await s.report('FINISH',{phase:'error',message:'Chase sign-in warning did not close.',results:[],session:{attempts:1,confirmed:0,status:'unconfirmed'}});
 const debug=JSON.parse((await s.send('DEBUG')).value);
 assert.deepEqual(debug.snapshot.session,{attempts:1,confirmed:0,status:'unconfirmed'});
});


test('issuer actions use the tab owning the panel, even if the active tab changed',async()=>{
 for(const command of ['OPEN_CHASE','OPEN_AMEX','START','START_AMEX']) {
  const s=setup('https://example.test/');const reply=await s.send(command,{}, {url:'chrome-extension://test/popup.html?tabId=42'});
  assert.equal(reply.ok,true);assert.equal(s.created(),0);assert.equal(s.updates[0].id,42);assert.equal(s.updates[0].active,undefined);
  if(command.startsWith('START'))assert.equal(s.getState().tabId,42);
 }
});
test('Clear All Data erases all local and session records and revokes active runner writes',async()=>{
 const s=setup();await s.send('START');await s.report('READY');
 const ids={runId:s.getState().id,attemptId:s.getState().attemptId};
 await s.report('PROGRESS',{accounts:[{name:'Card A'}],results:[],message:'Test log'});
 await s.report('CATALOG',{accountIdentity:'a',accountLabel:'Card A',records:[{offerId:'one',merchant:'One',activated:true}],diagnostic:{merchant:'One'}});
 Object.assign(s.local,{panelDiagnostics:[{message:'Old panel error'}],futureSetting:'also erased'});
 const reply=await s.send('CLEAR_ALL');assert.equal(reply.ok,true);assert.equal(reply.value.phase,'idle');assert.equal(reply.value.hasCache,false);assert.equal(reply.value.hasDebug,false);
 assert.deepEqual(s.local,{});assert.equal(s.getState(),undefined);assert.equal(s.intervals.size,0);assert.ok(s.sent.some(m=>m.type==='STOP_RUN' && m.runId===ids.runId));
 for(const type of ['HEARTBEAT','PROGRESS','CATALOG','FINISH'])assert.equal((await s.send(type,{...ids,phase:'complete',message:'late',results:[],records:[{offerId:'late',merchant:'Late'}],accountIdentity:'a'}, {tab:{id:7},frameId:0})).value.accepted,false);
 const debug=JSON.parse((await s.send('DEBUG')).value);assert.deepEqual(debug.logs,[]);assert.deepEqual(debug.panelDiagnostics,[]);assert.deepEqual(debug.results,[]);assert.deepEqual(s.local,{});
 await s.send('START');assert.notEqual(s.getState().id,ids.runId);assert.equal(s.getState().phase,'navigating');
});
test('Clear All Data removes retained debug after a run was already cleared',async()=>{
 const s=setup();await s.send('START');await s.send('STOP');await s.send('CLEAR');assert.equal((await s.send('STATUS')).value.hasDebug,true);
 await s.send('CLEAR_ALL');assert.equal((await s.send('STATUS')).value.hasDebug,false);assert.deepEqual(JSON.parse((await s.send('DEBUG')).value).logs,[]);
 assert.equal((await s.send('CLEAR_ALL',{}, {tab:{id:7},frameId:0})).ok,false);
});
