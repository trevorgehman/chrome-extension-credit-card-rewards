const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{})});
 const page=await browser.newPage({viewport:{width:420,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const listeners=[];const offers={};
  for(let i=0;i<123;i++){const amex=i%3===0;offers['offer-'+i]={issuer:amex?'amex':'chase',accountKey:amex?'b':i%2?'a':'c',accountLabel:amex?'Hilton Honors (...10001)':i%2?'Sapphire Reserve (...5084)':'Ink Preferred (...9878)',merchant:['Goop','eBay','Delta','Vitamix','Hilton'][i%5]+' '+i,summary:i%2?'10% cash back · max $30':'Spend $100, get $20 back',expirationDate:'2027-12-31',domains:['example.com'],activated:true,rawTerms:'Spend at least $100. Maximum reward $20. Online purchases only.'};}
  window.mockStored={offerCatalog:{offers},accountInventory:{zero:{issuer:'chase',name:'Business Checking (...7208)'}}};
  window.mockRun={phase:'idle',results:[]};window.mockHost='example.test';window.mockDebug=JSON.stringify({phase:'attention',message:'Synthetic coverage check'});
  Object.defineProperty(navigator,'clipboard',{value:{async writeText(text){if(window.clipboardFails)throw new Error('Clipboard unavailable');window.copiedDebug=text;}}});
  window.chrome={sidePanel:{async close(options){window.closedPanel=options;}},runtime:{async sendMessage(msg){return {ok:true,value:msg.type==='DEBUG'?window.mockDebug:msg.type==='SITE_OFFERS'?{host:window.mockHost,offers:[],merchants:[]}:window.mockRun};}},storage:{local:{async get(){return structuredClone(window.mockStored);}},onChanged:{addListener(fn){listeners.push(fn);}}}};
  window.notifyStorage=(area,changes)=>listeners.forEach(fn=>fn(changes,area));
 });
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../extension/popup.html')).href+'?tabId=7');
 await page.waitForFunction(()=>document.querySelector('#offer-count').textContent==='123 saved offers');
 assert.equal(await page.locator('#panel-home').isVisible(),true);assert.equal(await page.locator('#panel-cards').isVisible(),false);
 assert.equal(await page.locator('#panel-offers').isVisible(),false);
 assert.equal(await page.locator('#account-hint').isVisible(),false);
 await page.locator('#tab-tools').click();assert.equal(await page.locator('#clear-all').isVisible(),true);assert.equal(await page.locator('#copy').isVisible(),true);assert.equal(await page.locator('#panel-tools button').count(),2);
 assert.equal(await page.locator('details').count(),0);
 await page.locator('#tab-cards').click();
 assert.equal(await page.locator('#offer-rows tr').count(),40);
 assert.equal(await page.locator('.account-card').count(),4);
 assert.equal(await page.locator('#run-mode').inputValue(),'quick');
 assert.equal(await page.locator('#start').textContent(),'Open Chase');
 await page.evaluate(()=>{window.mockHost='secure.chase.com';});
 await page.waitForFunction(()=>document.querySelector('#start').textContent==='Start Chase');
 assert.equal(await page.locator('#start-amex').textContent(),'Open Amex');
 await page.evaluate(()=>{window.mockHost='global.americanexpress.com';});
 await page.waitForFunction(()=>document.querySelector('#start-amex').textContent==='Start Amex');
 assert.equal(await page.locator('#chase-cards .network-mark').first().textContent(),'VISA');
 assert.equal(await page.locator('#amex-cards .network-mark').first().textContent(),'AMEX');
 await page.locator('#chase-cards .account-card').first().hover();
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('#chase-cards .view-offers')).opacity==='1');
 await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'rewards-idle.png'),fullPage:true});
 await page.getByRole('button',{name:'Amex 41 saved offers'}).click();assert.match(await page.locator('#offer-count').textContent(),/^41 saved/);
 await page.locator('#offer-search').fill('Vitamix');assert.equal(await page.locator('#offer-rows tr').count(),8);
 await page.locator('.merchant-button').first().click();assert.equal(await page.locator('#offer-detail').isVisible(),true);
 await page.locator('#offer-search').fill('');await page.locator('#clear-offer-filter').click();
 for(const column of ['discount','issuer','cardName','number','expiry','status','domainsText','merchant']) {
  await page.locator('#column-'+column+' button').click();assert.equal(await page.locator('#column-'+column).getAttribute('aria-sort'),'ascending');
  await page.locator('#column-'+column+' button').click();assert.equal(await page.locator('#column-'+column).getAttribute('aria-sort'),'descending');
 }
 await page.locator('#offers-next').click();assert.equal(await page.locator('#offer-page').textContent(),'Page 2 of 4');
 await page.locator('#tab-cards').click();
 await page.locator('#chase-cards .account-card').filter({hasText:'Business Checking'}).click();assert.equal(await page.locator('#offer-count').textContent(),'0 saved offers');
 await page.evaluate(()=>{mockStored.accountInventory['chase:Sapphire Reserve (...5084)']={issuer:'chase',name:'Sapphire Reserve (...5084)',lastCheckedAt:new Date(Date.now()-900000).toISOString()};notifyStorage('local',{accountInventory:true});window.mockRun={issuer:'chase',phase:'running',message:'Reading Goop',accountsTotal:3,accounts:[{name:'Sapphire Reserve (...5084)'},{name:'Ink Preferred (...9878)'},{name:'Business Checking (...7208)'}],results:[{card:'Sapphire Reserve (...5084)',phase:'complete',status:'All counted offers have added confirmations',active:53,expected:53,added:4},{card:'Ink Preferred (...9878)',phase:'running',status:'Running',detailsInspected:20,expected:80,added:5}]};notifyStorage('session',{run:true});});
 await page.waitForFunction(()=>document.querySelector('#progress-label').textContent==='Checking account 2 of 3');
 assert.equal(await page.locator('#run-progress').isVisible(),false);await page.locator('#tab-home').click();
 assert.equal(await page.locator('#status-panel').isVisible(),false);assert.equal(await page.locator('#run-heading').textContent(),'Adding Offers');assert.match(await page.locator('#offer-progress-label').textContent(),/20\/80 offers inspected/);assert.equal(await page.locator('#site-offers').isVisible(),false);assert.equal(await page.locator('#account-hint').isVisible(),true);
 assert.match(await page.locator('#time-remaining').textContent(),/^Time remaining: ~\d+[smh]( \d+[sm])?$/);

 assert.equal(await page.locator('#start').isDisabled(),true);assert.equal(await page.locator('#stop').isVisible(),true);
 assert.equal(await page.locator('#account-progress').getAttribute('aria-valuenow'),'0.4166666666666667');
 await page.locator('#tab-offers').click();await page.locator('#clear-offer-filter').click();await page.evaluate(()=>window.scrollTo(0,0));
 assert.match(await page.locator('#chase-cards .account-card').first().textContent(),/Last checked 15 minutes ago/);
 await page.locator('#tab-cards').click();
 assert.equal(await page.locator('#run-progress').isVisible(),false);await page.locator('#tab-tools').click();assert.equal(await page.locator('#run-progress').isVisible(),false);await page.locator('#tab-home').click();
 await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'rewards-running.png'),fullPage:true});
 const bars=await page.locator('.progress-track').evaluateAll(bars=>bars.map(bar=>({height:bar.getBoundingClientRect().height,animation:getComputedStyle(bar.firstElementChild).animationName,transition:getComputedStyle(bar.firstElementChild).transitionProperty})));
 assert.ok(Math.abs(bars[0].height-9.6)<.1);assert.equal(bars[1].height,6);
 for(const bar of bars){assert.equal(bar.animation,'progress-stripes');assert.equal(bar.transition,'width');}
 const widthBefore=await page.locator('#offer-progress .progress-fill').evaluate(el=>el.getBoundingClientRect().width);
 await page.evaluate(()=>{mockRun.results[1].detailsInspected=60;notifyStorage('session',{run:true});});
 await page.waitForFunction(()=>document.querySelector('#offer-progress').getAttribute('aria-valuenow')==='0.75');
 const during=await page.locator('#offer-progress .progress-fill').evaluate(el=>({width:el.getBoundingClientRect().width,target:el.parentElement.getBoundingClientRect().width*.75}));
 assert.ok(during.width>=widthBefore && during.width<during.target,'Progress advances through intermediate widths');
 await page.waitForFunction(()=>{const el=document.querySelector('#offer-progress .progress-fill');return Math.abs(el.getBoundingClientRect().width-el.parentElement.getBoundingClientRect().width*.75)<.2;});
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.locator('#offer-progress .progress-fill').evaluate(el=>getComputedStyle(el).animationName),'none');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.evaluate(()=>{mockRun.results[1].expected=null;notifyStorage('session',{run:true});});
 await page.waitForFunction(()=>!document.querySelector('#offer-progress').hasAttribute('aria-valuenow'));
 assert.equal(await page.locator('#offer-progress').getAttribute('data-indeterminate'),'true');
 for(const width of [300,420]) {
  await page.setViewportSize({width,height:900});
  const layout=await page.locator('#time-remaining').evaluate(el=>{const box=el.getBoundingClientRect(),stop=document.querySelector('#stop').getBoundingClientRect();return {height:box.height,lineHeight:parseFloat(getComputedStyle(el).lineHeight)||parseFloat(getComputedStyle(el).fontSize)*1.3,overlaps:box.right>stop.left,overflow:document.documentElement.scrollWidth>innerWidth};});
  assert.ok(layout.height<=layout.lineHeight+1,'Timer stays on one line');assert.equal(layout.overlaps,false);assert.equal(layout.overflow,false);
 }

 await page.evaluate(()=>{mockStored.offerCatalog.offers.new={...mockStored.offerCatalog.offers['offer-1'],merchant:'Fresh store'};notifyStorage('local',{offerCatalog:true});});
 await page.waitForFunction(()=>document.querySelector('#offer-count').textContent==='124 saved offers');
 await page.locator('#close-panel').click();assert.equal(await page.evaluate(()=>window.closedPanel.tabId),7);assert.equal(await page.evaluate(()=>window.mockRun.phase),'running');
 for(const phase of ['attention','error']) {
  await page.evaluate(phase=>{mockRun={phase,message:'Synthetic offer check could not be completed.',results:[],hasDebug:true};notifyStorage('session',{run:true});},phase);
  await page.waitForFunction(()=>!document.querySelector('#status-debug-actions').hidden);
  assert.equal(await page.locator('#status-copy').isVisible(),true);
  assert.equal(await page.locator('#status-copy').isDisabled(),false);
  await page.locator('#status-copy').click();
  await page.waitForFunction(()=>document.querySelector('#status-copy-feedback').textContent==='Debug log copied. Paste it into chat.');
  assert.equal(await page.evaluate(()=>copiedDebug===mockDebug),true);
  assert.equal(await page.locator('#panel-home').isVisible(),true);
 }
 await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'rewards-error.png'),fullPage:true});
 await page.evaluate(()=>{window.clipboardFails=true;});await page.locator('#status-copy').click();
 assert.equal(await page.locator('#status-debug-text').isVisible(),true);
 assert.equal(await page.locator('#status-debug-text').inputValue(),await page.evaluate(()=>mockDebug));
 assert.match(await page.locator('#status-copy-feedback').textContent(),/Command\+C/);
 await page.locator('#tab-tools').click();await page.locator('#copy').click();
 assert.equal(await page.locator('#debug-text').isVisible(),true);
 assert.equal(await page.locator('#debug-text').inputValue(),await page.evaluate(()=>mockDebug));
 await page.locator('#tab-home').click();
 await page.evaluate(()=>{mockRun.hasDebug=false;notifyStorage('session',{run:true});});
 await page.waitForFunction(()=>document.querySelector('#status-copy').disabled);
 for(const phase of ['idle','complete','stopped','running']) {
  await page.evaluate(phase=>{mockRun.phase=phase;notifyStorage('session',{run:true});},phase);
  await page.waitForFunction(()=>document.querySelector('#status-debug-actions').hidden);
  assert.equal(await page.locator('#status-copy').isVisible(),false);
 }
 assert.deepEqual(errors,[]);console.log('Popup browser checks passed: search, sort, paging, scopes, details, zero offers, progress, live catalog updates.');
 await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1;});
