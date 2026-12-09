const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
async function simulate({deny=false,missingSuccess=false,resume=false,cached=false,mode='quick',gridView=false,stuckView=false,emptyAccounts=[],unloaded=false,busyUntil=0,denyView=false}={}){
 let tick=0,card=0,expanded=false,opened=false,added=[cached,cached],clicks=0,finish,listener,view=gridView?'grid':'list',viewClicks=0;
 const done=new Promise(r=>finish=r),messages=[];
 const location={origin:'https://global.americanexpress.com',pathname:'/offers',get href(){return this.origin+this.pathname+'?opaqueAccountId=card'+card;}};
 const el=(value='',click=()=>{})=>({textContent:value,getClientRects:()=>[{}],getAttribute:()=>null,matches:()=>false,querySelector:()=>null,querySelectorAll:()=>[],scrollIntoView(){},click});
 const picker=el('',()=>expanded=!expanded);picker.getAttribute=k=>k==='aria-expanded'?String(expanded):null;
 const add=el('Add to Card',()=>{clicks++;if(!(missingSuccess===true || missingSuccess==='first' && card===0))added[card]=true;});
 const terms=el('View Offer Terms');terms.getAttribute=()=> 'true';
 const close=el('Close',()=>opened=false);
 const modal=el();modal.querySelector=s=>s==='header span'?el('Merchant') : s.includes('viewTerms')?terms : s.includes('addToCardBtn')?(!added[card]?add:null):s.includes('enrolledMsg')?(added[card]?el('Added'):null):null;
 modal.querySelectorAll=s=>s==='header button'?[close]:[];
 const row=el('Merchant Earn $10 Expires 12/31/27');row.querySelector=s=>s==='h3'?el('Merchant'):s.includes('merchantOfferDetailsLink')?el('View Details',()=>opened=true):s.includes('merchantOfferSuccessIcon')?(added[card]?el():null):s.includes('merchantOfferListAddButton')?(!added[card]?add:null):null;
 row.querySelectorAll=()=>[el('Merchant'),el('Earn $10')];
 const link=el('',()=>location.pathname='/offers/enrolled');link.getAttribute=()=>'/offers/enrolled?opaqueAccountId=card'+card;
 const back=el('Back',()=>location.pathname='/offers');back.getAttribute=()=>'/offers?opaqueAccountId=card'+card;
 const options=[0,1].map(i=>{const option=el('Card '+i,()=>{card=i;expanded=false;if(gridView)view='grid';});option.id='combo-card'+i;option.getAttribute=k=>k==='aria-label'?'Card '+i:null;return option;});
 const noOffers=()=>emptyAccounts.includes(card) || (location.pathname==='/offers' && added[card]);
 const scope=el();scope.querySelectorAll=s=>s.includes('progressbar')?(tick<busyUntil?[el()]:[]):noOffers()?[el('No available offers')]:[];
 const list=el();list.getClientRects=()=>view==='list' && !unloaded && !emptyAccounts.includes(card)?[{}]:[];
 const toList=el('List view',()=>{viewClicks++;if(!stuckView)view='list';});
 row.getClientRects=()=>view==='list'?[{}]:[];
 const document={getElementById:id=>id==='axp-offers-container'?scope:id==='simple-switcher-listbox'?(expanded?el():null):options.find(o=>o.id===id),querySelector:s=>s.includes('recommendedOffersContainer')?scope:s.includes('simple_switcher_combobox')?picker:s.includes('detailsModal')?(opened?modal:null):s==='#added-view-more-header'?(location.pathname==='/offers'?link:null):s.includes('listViewContainer')?list:null,querySelectorAll:s=>s==='button[aria-label="list_view"]'?(gridView?[toList]:[]):s==='main h2'?[el("You haven't added any offers to your Card")]:s.includes('listViewContainer')?((!unloaded && !emptyAccounts.includes(card) && (location.pathname==='/offers'?!added[card]:added[card]))?[row]:[]):s==='a[href]'?[back]:s.includes('simple_switcher_product_option')?options:[]};
 if(resume){location.pathname='/offers/enrolled';added[0]=true;}
 const checkpoint={cards:options.map((o,i)=>({id:o.id,account:'card'+i,name:'Card '+i})),index:0,stage:'enrolled',seen:[JSON.stringify(['Merchant','Earn $10','2027-12-31'])],failed:[],results:[{card:'Card 0',added:1,active:1,loaded:1,phase:'running'}]};
 const chrome={runtime:{onMessage:{addListener(fn){listener=fn;},removeListener(){}},async sendMessage(msg){messages.push(msg);if(msg.type==='CATALOG_STATUS')return {ok:true,value:{accepted:true,records:cached && mode==='quick'?[{merchant:'Merchant',headline:'Earn $10',expirationDate:'2027-12-31'}]:[]}};if(msg.type==='FINISH')finish(msg);if(msg.type==='AMEX_RESUME' && resume)return {ok:true,value:{accepted:true,checkpoint}};return {ok:true,value:{accepted:!(deny && msg.type==='HEARTBEAT' && msg.message==='Add Merchant') && !(denyView && msg.message==='Switch Amex offers to List view')}};}}};
 const context={window:{},document,location,chrome,URL,TextEncoder,Uint8Array,crypto:require('node:crypto').webcrypto,getComputedStyle:()=>({visibility:'visible'}),setTimeout(fn,ms){tick+=ms;setImmediate(fn);},Date:class extends Date{static now(){return tick;}},__offerCompanionMode:mode,__offerCompanionRunId:'run',__offerCompanionAttemptId:'attempt',OfferCatalog:{domain:()=>null}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/amex-catalog.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/amex-runner.js','utf8'),context);
 return {result:await done,messages,clicks,viewClicks};
}
test('Amex runs every card, saves confirmed offers, and revisits enrolled list without double counting',async()=>{
 const {result,messages,clicks}=await simulate();assert.equal(result.phase,'complete',result.message);assert.equal(result.results.length,2);assert.equal(clicks,2);
 assert.equal(messages.find(m=>m.type==='PROGRESS').accounts.length,2);
 const records=messages.filter(m=>m.type==='CATALOG');assert.equal(records.length,2);assert.equal(records[0].records[0].issuer,'amex');assert.equal(records[0].records[0].activated,true);assert.notEqual(records[0].accountIdentity,records[1].accountIdentity);
});
test('Amex stop authorization prevents enrollment click',async()=>{const {result,clicks}=await simulate({deny:true});assert.equal(result.phase,'stopped',result.message);assert.equal(clicks,0);});
test('Amex never stores an enrollment that has no success confirmation',async()=>{const {result,messages}=await simulate({missingSuccess:true});assert.equal(result.phase,'attention');assert.equal(messages.filter(m=>m.type==='CATALOG').length,0);});

test('one unconfirmed Amex offer is skipped once and later cards still run',async()=>{
 const {result,messages,clicks}=await simulate({missingSuccess:'first'});
 assert.equal(result.phase,'attention');assert.equal(result.results.length,2);assert.equal(clicks,2);
 assert.equal(result.results[0].active,0);assert.equal(result.results[0].unconfirmed.length,1);
 assert.equal(result.results[1].active,1);assert.equal(result.results[1].added,1);
 assert.equal(messages.filter(m=>m.type==='CATALOG').length,1);
 assert.ok(messages.some(m=>m.snapshot?.lastEnrollment?.outcome==='unconfirmed'));
});

test('resumed Amex runner retains prior additions and proceeds to the next card',async()=>{
 const {result,clicks,messages}=await simulate({resume:true});assert.equal(result.phase,'complete',result.message);assert.equal(result.results[0].added,1);assert.equal(result.results[1].added,1);assert.equal(clicks,1);assert.equal(messages.filter(m=>m.type==='CATALOG').length,1);
});

test('quick update skips cached Amex details; full refresh rereads them without adding again',async()=>{
 const quick=await simulate({cached:true});assert.equal(quick.result.phase,'complete');assert.equal(quick.clicks,0);assert.equal(quick.messages.filter(m=>m.type==='CATALOG').length,0);assert.equal(quick.messages.some(m=>m.type==='CATALOG_STATUS'),false);assert.equal(quick.messages.some(m=>m.message==='Read all added Amex offers'),false);
 const full=await simulate({cached:true,mode:'full'});assert.equal(full.result.phase,'complete');assert.equal(full.clicks,0);assert.equal(full.messages.filter(m=>m.type==='CATALOG').length,2);
});
test('Amex finishes activation across cards before starting the details pass',async()=>{
 const {messages}=await simulate({mode:'full'});const firstDetail=messages.findIndex(m=>m.type==='PROGRESS' && m.stage==='details');
 assert.ok(firstDetail>0);assert.equal(messages.slice(0,firstDetail).filter(m=>m.type==='CATALOG').length,2);
});
test('Amex selects List view on startup and after card changes, ignoring hidden list rows',async()=>{
 const {result,clicks,viewClicks}=await simulate({gridView:true});
 assert.equal(result.phase,'complete',result.message);assert.equal(clicks,2);assert.equal(viewClicks,3);
});
test('a card with no available offers and no list still advances to the next card',async()=>{
 const {result,clicks}=await simulate({emptyAccounts:[0]});
 assert.equal(result.phase,'complete',result.message);assert.equal(clicks,1);
 assert.equal(result.results[0].added,0);assert.equal(result.results[1].added,1);
});
test('an empty Added to Card summary does not mark an unloaded available list ready',async()=>{
 const {result,messages,clicks}=await simulate({unloaded:true});
 assert.equal(result.phase,'attention');assert.match(result.message,/offers to load/);assert.equal(clicks,0);
 assert.equal(messages.some(m=>m.type==='READY'),false);assert.equal(result.results.length,0);
 assert.equal(messages.find(m=>m.snapshot)?.snapshot.layout.empty,false);
});
test('a broken List-view toggle is tried once, then reports layout diagnostics',async()=>{
 const {result,messages,clicks,viewClicks}=await simulate({gridView:true,stuckView:true});
 assert.equal(result.phase,'attention');assert.equal(clicks,0);assert.equal(viewClicks,1);
 const layout=messages.filter(m=>m.snapshot).at(-1).snapshot.layout;
 assert.equal(layout.list,false);assert.equal(layout.listButton,true);assert.equal(layout.empty,false);
});
test('Amex waits for the offers loading indicator to disappear',async()=>{
 const {result,messages}=await simulate({busyUntil:2500});
 assert.equal(result.phase,'complete',result.message);
 const snapshots=messages.filter(m=>m.snapshot).map(m=>m.snapshot);
 assert.equal(snapshots[0].layout.loading,true);assert.ok(snapshots.some(s=>!s.layout.loading));
});
test('Stop authorization also prevents a List-view click',async()=>{
 const {result,clicks,viewClicks}=await simulate({gridView:true,denyView:true});
 assert.equal(result.phase,'stopped');assert.equal(clicks,0);assert.equal(viewClicks,0);
});
