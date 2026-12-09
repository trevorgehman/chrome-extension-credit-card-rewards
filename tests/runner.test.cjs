const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../extension/runner.js','utf8');
async function simulate({mode='quick',counts=[3,2],preAdded=1,emptyAccounts=[],disabledAccounts=[],sameNames=false,sheetLayout=false,
  resetFilters=false,initialFilters=[],staleAdded=false,staleAvailable=false,missingSuccess=false,wrongDetailId=false,wrongSelection=false,
  changeAccountOnClick=false,changeFiltersOnClick=false,stopAfterFirst=false,revokeClick=false,revokeFilter=false,missingZero=false,
  missingCount=false,visibleError=false,hiddenError=false,lazy=false,stuckScroll=false,missingCategory=false,sessionWarning=false,returnPickerRace=false,ignorePickerClicks=0,brokenPicker=false,optionsDelay=0,revokePickerRetry=false,stopDuringPicker=false,leaveHomeOnPicker=false}={}) {
 let tick=0,index=0,expanded=false,detail=null,hash='#/dashboard/merchantOffers/offer-hub?accountId=acct0',finish,listener;
 let activations=0,reads=0,scrolls=0,offerScrolls=0,stale=new Set(),renderLimit=lazy?2:Infinity,sessionOpen=false,sessionClicks=0;
 let pendingReturn=false,dismissAt=null,optionsAt=0,pickerClicks=0,closedWhileLoading=0,lostPickerClicks=0;
 const messages=[],navigation=[],actions=[],filters=new Set(initialFilters),done=new Promise(resolve=>finish=resolve);
 const names=counts.map((_,i)=>sameNames?'Identical card':`Example card ${i+1}`);
 const cards=counts.map((n,i)=>Array.from({length:n},(_,j)=>({id:`FIGG:${i}-${j}`,merchant:`Shop ${j}`,added:j<preAdded})));
 const path=()=>hash.split('?')[0],isCategory=()=>path().endsWith('/offerCategoriesPage'),isHome=()=>path().endsWith('/offer-hub');
 const setHash=value=>{if(returnPickerRace && isCategory() && value.split('?')[0].endsWith('/offer-hub'))pendingReturn=true;hash=value;detail=null;renderLimit=lazy?2:Infinity;navigation.push(value);};
 const location={protocol:'https:',hostname:'secure.chase.com',origin:'https://secure.chase.com',pathname:'/web/auth/dashboard',get hash(){return hash;},set hash(v){setHash(v);},get href(){return this.origin+this.pathname+hash;}};
 const el=(label='',attrs={})=>({textContent:label,attrs,isConnected:true,tagName:'DIV',getAttribute(k){return this.attrs[k] ?? null;},getClientRects(){return this.hidden?[]:[{}];},matches(){return false;},querySelector(){return null;},querySelectorAll(){return [];},scrollIntoView(){},click(){}});
 const allFiltered=()=>cards[index].filter(o=>!filters.has('Online') && (!filters.has('Not added') || !o.added || stale.has(o.id)) && (!filters.has('Added to card') || o.added));
 const rendered=()=>isCategory()?allFiltered().slice(0,renderLimit):isHome() && !emptyAccounts.includes(index)?cards[index]:[];
 const tile=o=>{
  const node=el(o.merchant,{'data-testid':'commerce-tile'});node.id=o.id;
  node.getAttribute=k=>k==='aria-label'?`${rendered().indexOf(o)+1} of ${allFiltered().length} ${o.merchant} 5% cash back ${o.added && !(staleAvailable && stale.has(o.id))?'Success Added':'Add offer'}`:node.attrs[k] ?? null;
  node.querySelector=s=>s==='.titleTagVariant2Container'?el(o.merchant):s.includes('offer-tile-alert-container-success') && o.added && !(staleAvailable && stale.has(o.id))?el():s.includes('commerce-tile-button') && !o.added?el():null;
  node.closest=()=>null;node.scrollIntoView=()=>offerScrolls++;
  node.click=()=>{actions.push({action:o.added?'read':'add',card:index,id:o.id});reads++;if(!o.added){activations++;if(!missingSuccess)o.added=true;if(staleAdded || staleAvailable)stale.add(o.id);if(sessionWarning && sessionClicks===0)sessionOpen=true;}
    detail=o;hash=`#/dashboard/merchantOffers/offer-activated/${wrongDetailId?'WRONG':o.id}?accountId=acct${index}&offerCategoryName=ALL`;};
  return node;
 };
 const grid=el();grid.querySelectorAll=s=>s.includes('commerce-tile')?rendered().map(tile):[];grid.getBoundingClientRect=()=>({top:-scrollPosition,bottom:Math.max(1600,counts[index]*400)-scrollPosition});
 const checkboxIds=['Added to card','Not added','Online','In-store','merchantname-A-F'];
 const inputs=checkboxIds.map(id=>{const node=el(id,{'data-testid':id});node.tagName='INPUT';Object.defineProperty(node,'checked',{get:()=>filters.has(id)});
  node.click=()=>{actions.push({action:'filter',id,card:index});if(filters.has(id))filters.delete(id);else filters.add(id);if(id==='Not added' && !filters.has(id) && !staleAvailable)stale.clear();renderLimit=lazy?2:Infinity;};return node;});
 const filterRoot=el();filterRoot.querySelectorAll=()=>inputs;
 const picker=el('',{'data-testid':sheetLayout?'account-selector-trigger':'select-credit-card-account'});
 Object.defineProperty(picker,'textContent',{get:()=>names[index]});picker.getAttribute=k=>k==='aria-controls'?'menu':k==='aria-expanded'?String(expanded):picker.attrs[k] ?? null;
 picker.click=()=>{
  if(expanded){if(tick<optionsAt)closedWhileLoading++;expanded=false;return;}
  pickerClicks++;
  if(brokenPicker || pickerClicks<=ignorePickerClicks){if(stopDuringPicker)listener({type:'STOP_RUN',runId:'test'});return;}
  expanded=true;optionsAt=tick+optionsDelay;
  if(pendingReturn){pendingReturn=false;optionsAt=tick+1000;dismissAt=tick+250;lostPickerClicks++;}
  if(leaveHomeOnPicker)hash='#/dashboard';
 };
 const options=names.map((name,i)=>{const node=el(name,{'data-testid':`${sheetLayout?'account-option':'user-account-option'}-${i}`,'aria-disabled':String(disabledAccounts.includes(i))});
  node.getAttribute=k=>k==='aria-selected'?String(index===i && !wrongSelection):node.attrs[k] ?? null;
  node.click=()=>{index=i;expanded=false;setHash(`#/dashboard/merchantOffers/offer-hub?accountId=acct${i}`);};return node;});
 const menu=el('',{'aria-labelledby':'select-credit-card-account-label'});menu.querySelectorAll=()=>tick>=optionsAt?options:[];
 const close=el();close.click=()=>expanded=false;
 const sheet=el();sheet.querySelector=s=>s.includes('listbox')?menu:s.includes('close')?close:null;
 const homeScope=el();homeScope.querySelectorAll=()=>emptyAccounts.includes(index)?[el('No offers available for this account')]:[];
 const stay=el('Stay signed in');stay.tagName='BUTTON';stay.click=()=>{sessionClicks++;sessionOpen=false;};
 const timeout=el('',{'header-text':'Your session is about to end','primary-button-text':'Stay signed in'});timeout.getAttribute=k=>k==='open'?String(sessionOpen):timeout.attrs[k] ?? null;timeout.querySelectorAll=()=>[stay];
 let scrollPosition=0;
 const root={tagName:'HTML',clientHeight:800,get scrollTop(){return scrollPosition;},get scrollHeight(){return Math.max(1600,counts[index]*400);}};
 const document={documentElement:root,scrollingElement:root,visibilityState:'visible',getElementById:()=>isHome() && expanded?menu:null,
  querySelector(s){
    if(s==='#octagonSessionTimeoutDialogue')return timeout;
    if(s.includes('error-banner')){const banner=visibleError || hiddenError?el('Chase error'):null;if(banner)banner.hidden=hiddenError;return banner;}
    if(isHome()){
      if(s.includes('account-selector-sheet'))return sheetLayout && expanded?sheet:null;
      if(s.includes(sheetLayout?'account-selector-trigger':'select-credit-card-account'))return picker;
      if(s.includes('grid-items-container'))return emptyAccounts.includes(index)?null:grid;
      if(s==='.offerHubPageTemplateContainer')return homeScope;
    }
    if(isCategory() && !missingCategory){
      if(s.includes('categoryOffersSectionContainer'))return grid;
      if(s.includes('filter-checkbox'))return filterRoot;
      if(s.includes('no-offers-title-text'))return !allFiltered().length && !missingZero?el("We couldn't find a match"):null;
      return inputs.find(n=>s===`[data-testid="${n.attrs['data-testid']}"]`) || null;
    }
    return null;
  },
  querySelectorAll(s){
    if(s==='.filterCountAndSortContainer [role="heading"]')return isCategory() && !missingCount?[el(`${allFiltered().length} results`)]:[];
    if(s.includes('commerce-tile'))return rendered().map(tile);
    if(s==='h1,h2,[role="heading"]' && detail)return [detail.merchant,...(!missingSuccess?['Success','Added to card']:[])].map(x=>el(x));
    return [];
  }
 };
 const chrome={runtime:{onMessage:{addListener(fn){listener=fn;},removeListener(){}},async sendMessage(msg){
  messages.push(JSON.parse(JSON.stringify(msg)));
  if(msg.type==='FINISH')finish(JSON.parse(JSON.stringify(msg)));
  if(stopAfterFirst && msg.type==='PROGRESS' && msg.results.some(r=>r.added))listener({type:'STOP_RUN',runId:'test'});
  if(msg.message?.startsWith('activate ')){
    if(changeAccountOnClick)hash=hash.replace('acct'+index,'WRONG');
    if(changeFiltersOnClick)filters.add('Online');
  }
  return {ok:true,value:{accepted:!(revokePickerRetry && msg.message==='Retry opening Chase account selector') && !(revokeClick && msg.message?.startsWith('activate ')) && !(revokeFilter && msg.message?.startsWith('Select Chase filter:'))}};
 }}};
 const OfferCatalog={tile(node){return {offerId:node.id,merchant:node.textContent,headline:'5% cash back',activated:/Success Added/.test(node.getAttribute('aria-label'))};},detail(base){return {record:{...base,activated:true,rawTerms:'Synthetic terms',domains:['example.com']},diagnostic:{offerId:base.offerId}};}};
 const context={window:{innerHeight:800,scrollTo({top}){scrolls++;if(!stuckScroll){scrollPosition=top;renderLimit+=2;}}},document,location,chrome,URL,URLSearchParams,OfferCatalog,
  history:{back(){detail=null;hash=`${categoryPath()}?accountId=acct${index}&offerCategoryName=ALL`;if(resetFilters){filters.clear();filters.add('Online');}renderLimit=lazy?2:Infinity;}},
  __offerCompanionMode:mode,__offerCompanionRunId:'test',__offerCompanionAttemptId:'attempt',Date:class extends Date{static now(){return tick;}},setTimeout(fn,ms){tick+=ms;setImmediate(()=>{if(dismissAt!==null && tick>=dismissAt){expanded=false;hash+='&settled=true';dismissAt=null;}fn();});},getComputedStyle:()=>({visibility:'visible',overflowY:'visible'}),console:{log(){},warn(){}}};
 function categoryPath(){return '#/dashboard/merchantOffers/offerCategoriesPage';}
 vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/chase-session.js','utf8'),context);vm.runInNewContext(source,context);
 return {result:await done,activations,reads,scrolls,offerScrolls,messages,navigation,actions,sessionClicks,pickerClicks,closedWhileLoading,lostPickerClicks,tick};
}
test('Quick selects each account, filters Not added, saves only new offers and confirms zero',async()=>{
 const s=await simulate();assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.activations,3);assert.equal(s.reads,3);assert.equal(s.scrolls,0);assert.equal(s.offerScrolls,0);
 assert.deepEqual(s.result.results.map(r=>[r.added,r.remaining,r.scope,r.expected]),[[2,0,'new',2],[1,0,'new',1]]);
 const records=s.messages.filter(m=>m.type==='CATALOG');assert.equal(records.length,3);assert.ok(records.every(m=>m.records[0].activated));assert.equal(new Set(records.map(m=>m.accountIdentity)).size,2);
 assert.ok(s.navigation.some(url=>url.includes('offerCategoryName=ALL') && url.includes('accountId=acct1')));
});
test('all-added accounts finish with zero details and zero scrolling',async()=>{const s=await simulate({preAdded:99});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.reads,0);assert.equal(s.scrolls,0);assert.ok(s.result.results.every(r=>r.remaining===0));});
test('checking account without offers proceeds to the next account',async()=>{const s=await simulate({emptyAccounts:[0]});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.result.results[0].status,'No offers available');assert.equal(s.result.results[1].added,1);});
test('empty category is accepted only with an explicit zero result and empty message',async()=>{const s=await simulate({counts:[0],preAdded:0});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.reads,0);const bad=await simulate({counts:[0],missingZero:true});assert.equal(bad.result.phase,'error');});
test('old dropdown and new sheet identify identical card names by option, not name',async()=>{for(const sheetLayout of [false,true]){const s=await simulate({sameNames:true,sheetLayout});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.result.results.length,2);assert.equal(new Set(s.messages.filter(m=>m.type==='CATALOG').map(m=>m.accountIdentity)).size,2);}});
test('disabled account options are skipped',async()=>{const s=await simulate({disabledAccounts:[0]});assert.equal(s.result.phase,'complete');assert.equal(s.result.results.length,1);assert.equal(s.activations,1);});
test('unverified account selection prevents all offer actions',async()=>{const s=await simulate({wrongSelection:true});assert.equal(s.result.phase,'error');assert.equal(s.activations,0);});
test('Quick clears unrelated filters and reapplies Not added after every details return',async()=>{const s=await simulate({initialFilters:['Added to card','Online'],resetFilters:true});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.activations,3);assert.ok(s.actions.filter(a=>a.action==='filter' && a.id==='Online').length>=3);});
test('stale Added tiles are refreshed without duplicate activations',async()=>{const s=await simulate({staleAdded:true});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.activations,3);assert.ok(s.messages.some(m=>m.message==='Refresh Not added results'));});
test('stale unadded state after confirmed success never triggers a second activation',async()=>{const s=await simulate({counts:[2],staleAvailable:true});assert.equal(s.result.phase,'error');assert.equal(s.activations,1);assert.match(s.result.message,/coverage incomplete/);});
test('missing success or wrong offer identity never saves or counts an activation',async()=>{for(const flags of [{missingSuccess:true},{wrongDetailId:true}]){const s=await simulate(flags);assert.equal(s.result.phase,'error');assert.equal(s.result.results[0].added,0);assert.equal(s.messages.filter(m=>m.type==='CATALOG').length,0);}});
test('account or filter changes during click authorization prevent the activation',async()=>{for(const flags of [{changeAccountOnClick:true},{changeFiltersOnClick:true}]){const s=await simulate(flags);assert.equal(s.result.phase,'error');assert.equal(s.activations,0);}});
test('Stop after confirmation prevents another offer or account navigation',async()=>{const s=await simulate({stopAfterFirst:true});assert.equal(s.result.phase,'stopped');assert.equal(s.activations,1);assert.equal(s.result.results.length,1);});
test('revoked activation and filter authorization stop before clicking',async()=>{for(const flags of [{revokeClick:true},{revokeFilter:true}]){const s=await simulate(flags);assert.equal(s.result.phase,'stopped');assert.equal(s.activations,0);}});
test('visible Chase error blocks processing but a hidden banner does not',async()=>{const failed=await simulate({visibleError:true});assert.equal(failed.result.phase,'error');assert.equal(failed.activations,0);const hidden=await simulate({hiddenError:true});assert.equal(hidden.result.phase,'complete',hidden.result.message);});
test('missing category markup or count cannot become a successful empty result',async()=>{for(const flags of [{missingCategory:true},{missingCount:true}]){const s=await simulate(flags);assert.equal(s.result.phase,'error');assert.equal(s.activations,0);}});
test('Full adds across all cards first, then stores every offer once from the All page',async()=>{
 const s=await simulate({mode:'full',resetFilters:true});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.activations,3);assert.equal(s.reads,5);assert.equal(s.scrolls,0);
 const firstRead=s.actions.findIndex(a=>a.action==='read');assert.equal(s.actions.slice(0,firstRead).filter(a=>a.action==='add').length,3);
 const detailed=s.messages.filter(m=>m.type==='CATALOG' && m.diagnostic);assert.equal(detailed.length,5);assert.equal(new Set(detailed.map(m=>m.accountIdentity+':'+m.records[0].offerId)).size,5);
 assert.deepEqual(s.result.results.map(r=>[r.active,r.expected,r.detailsPending]),[[3,3,0],[2,2,0]]);
});
test('Full rebuilds all already-added details without activating them again',async()=>{const s=await simulate({mode:'full',preAdded:99});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.activations,0);assert.equal(s.reads,5);});
test('partially loaded Full results use bounded scrolling and retain observations',async()=>{const s=await simulate({mode:'full',counts:[8],preAdded:99,lazy:true});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.reads,8);assert.ok(s.scrolls>0);assert.equal(s.result.results[0].loaded,8);});
test('a stuck partial list stays unverified and exits without looping',async()=>{const s=await simulate({mode:'full',counts:[8],preAdded:99,lazy:true,stuckScroll:true});assert.equal(s.result.phase,'error');assert.match(s.result.message,/coverage incomplete/);assert.equal(s.reads,2);assert.equal(s.scrolls,3);});
test('active Chase session warnings still work on offer detail/category routes',async()=>{const s=await simulate({sessionWarning:true});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.sessionClicks,1);});


test('return-to-home redirect can close the picker; retry selects the next account without repeating offers',async()=>{
 for(const sheetLayout of [true,false]){
  const s=await simulate({counts:[2,2,2,2,2],sheetLayout,returnPickerRace:true});
  assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.result.results.length,5);assert.equal(s.activations,5);assert.equal(s.lostPickerClicks,4);
  assert.equal(new Set(s.actions.filter(a=>a.action==='add').map(a=>a.card+':'+a.id)).size,5);
  assert.ok(s.messages.some(m=>m.message==='Retry opening Chase account selector'));
  assert.ok(s.navigation.filter(url=>url.split('?')[0].endsWith('/offer-hub')).every(url=>url.includes('accountId=')));
 }
});
test('an ignored picker click is retried after settling',async()=>{
 const s=await simulate({ignorePickerClicks:1,sheetLayout:true});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.activations,3);
 assert.ok(s.messages.some(m=>m.message==='Retry opening Chase account selector'));
});
test('a sheet still loading its options is never toggled closed',async()=>{
 for(const sheetLayout of [false,true]){const s=await simulate({optionsDelay:2500,sheetLayout});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.closedWhileLoading,0);assert.equal(s.messages.filter(m=>m.message==='Retry opening Chase account selector').length,0);}
});
test('unresponsive picker fails after three opening attempts with actionable diagnostics',async()=>{
 const s=await simulate({brokenPicker:true,sheetLayout:true});assert.equal(s.result.phase,'error');assert.match(s.result.message,/3 attempts/);assert.equal(s.pickerClicks,3);assert.equal(s.activations,0);assert.ok(s.tick<15000);
 const snapshot=s.messages.filter(m=>m.snapshot).at(-1).snapshot;
 assert.deepEqual(snapshot.pickerState,{attempts:3,state:'unavailable',expanded:'false',visibleOptions:0});
});
test('picker retry honors Stop and fresh worker authorization',async()=>{
 for(const flags of [{stopDuringPicker:true},{revokePickerRetry:true}]){const s=await simulate({ignorePickerClicks:1,sheetLayout:true,...flags});assert.equal(s.result.phase,'stopped');assert.equal(s.pickerClicks,1);assert.equal(s.activations,0);}
});
test('leaving Offers home during picker opening stops without another click',async()=>{
 const s=await simulate({leaveHomeOnPicker:true,sheetLayout:true});assert.equal(s.result.phase,'error');assert.match(s.result.message,/left Offers home/);assert.equal(s.pickerClicks,1);assert.equal(s.activations,0);
});
test('Full mode also recovers picker dismissal between activation and detail passes',async()=>{
 const s=await simulate({mode:'full',returnPickerRace:true,sheetLayout:true});assert.equal(s.result.phase,'complete',s.result.message);assert.equal(s.reads,5);assert.equal(s.activations,3);
});
