const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){
 const el=()=>({textContent:'',hidden:false,disabled:false,children:[],addEventListener(){},replaceChildren(){this.children=[];},append(...nodes){this.children.push(...nodes);}});
 const html=fs.readFileSync(__dirname+'/../extension/popup.html','utf8');
 const nodes=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],el()]));
 const ctx=vm.createContext({renderDashboard(){},document:{getElementById:id=>nodes[id],createElement:el},chrome:{runtime:{async sendMessage(){return {ok:true,value:{phase:'idle',message:'Ready',results:[]}};}},storage:{onChanged:{addListener(){}}}},setInterval(){},navigator:{}});
 vm.runInContext(fs.readFileSync(__dirname+'/../extension/rewards.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync(__dirname+'/../extension/popup.js','utf8'),ctx);
 return {nodes,renderSite:result=>{ctx.testSite=result;vm.runInContext('renderSite(testSite)',ctx);},render:run=>{ctx.testRun=run;vm.runInContext('render(testRun)',ctx);}};
}
test('running and stopped states show mutually exclusive action buttons',()=>{
 const s=setup();s.render({phase:'running',message:'Working',results:[]});
 assert.equal(s.nodes.start.hidden,false);assert.equal(s.nodes.start.disabled,true);assert.equal(s.nodes.stop.hidden,false);
 s.render({phase:'attention',message:'Stopped',results:[{card:'Example',added:0,phase:'running',status:'Running'}]});
 assert.equal(s.nodes.start.hidden,false);assert.equal(s.nodes.stop.hidden,true);
 assert.equal(s.nodes['status-debug-actions'].hidden,false);
});

test('idle hides status, Start is concise, and totals include already active offers',()=>{
 const s=setup();s.render({phase:'idle',results:[]});
 assert.equal(s.nodes['status-panel'].hidden,true);assert.equal(s.nodes.start.textContent,'Open Chase');
 s.render({phase:'complete',results:[{card:'Example',added:0,active:112,expected:112,status:'All counted offers have added confirmations'}]});
 assert.equal(s.nodes.message.textContent,'0 offers added over 1 accounts');
 s.render({phase:'complete',mode:'full',results:[{active:112,added:0}]});assert.equal(s.nodes.message.textContent,'112 offers active over 1 accounts');
});

test('debug copy needs a log and Clear All Data remains available while running',()=>{
 const s=setup();s.render({phase:'running',hasCache:true,hasDebug:true,results:[]});
 assert.equal(s.nodes['clear-all'].disabled,false);assert.equal(s.nodes.copy.disabled,false);
 s.render({phase:'idle',hasCache:false,hasDebug:false,results:[]});assert.equal(s.nodes.copy.disabled,true);
});

test('site section shows discount, card, expiry and saved terms as text',()=>{
 const s=setup();s.renderSite({host:'example.com',offers:[{merchant:'Example',summary:'10% cash back · max $20',accountLabel:'Card A',expirationDate:'2026-09-30',rawTerms:'Online only.'}]});
 assert.equal(s.nodes['site-title'].textContent,'Offers for example.com');
 const row=s.nodes['site-matches'].children[0];assert.equal(row.children[1].textContent,'10% cash back · max $20');assert.equal(row.children[2].textContent,'Chase · Card A');
 assert.equal(row.children[4].children[1].textContent,'Online only.');
 s.renderSite({host:'unrelated.test',offers:[]});assert.equal(s.nodes['site-matches'].children.length,0);
});

test('active phases show the run reminder only while hiding site offers',()=>{
 const s=setup();
 for(const phase of ['navigating','running','stopping']) {
  s.render({phase,results:[]});
  s.renderSite({host:'example.com',offers:[]});
  assert.equal(s.nodes['site-offers'].hidden,true);
  assert.equal(s.nodes['account-hint'].hidden,false);
 }
 for(const phase of ['idle','complete','attention','error','stopped']) {
  s.render({phase,results:[]});
  assert.equal(s.nodes['site-offers'].hidden,false);
  assert.equal(s.nodes['account-hint'].hidden,true);
 }
});

test('completed coverage reviews are labeled finished while interrupted runs remain stopped',()=>{
 const s=setup();s.render({phase:'attention',accountsTotal:2,hasDebug:true,results:[{phase:'complete'},{phase:'complete'}]});
 assert.equal(s.nodes.phase.textContent,'Finished · needs review');assert.equal(s.nodes['status-debug-actions'].hidden,false);
 s.render({phase:'attention',accountsTotal:2,hasDebug:true,results:[{phase:'complete'},{phase:'stopped'}]});
 assert.equal(s.nodes.phase.textContent,'Stopped · needs review');
 s.render({phase:'attention',accountsTotal:2,results:[{phase:'complete'}]});assert.equal(s.nodes.phase.textContent,'Stopped · needs review');
});

test('Tools contains only reset, debug copy and version; Offers has a removable filter and accessible search',()=>{
 const html=fs.readFileSync(__dirname+'/../extension/popup.html','utf8');
 const tools=html.slice(html.indexOf('<section id="panel-tools"'),html.indexOf('<script src='));
 assert.deepEqual([...tools.matchAll(/<button id="([^"]+)"/g)].map(m=>m[1]),['copy','clear-all']);
 assert.match(tools,/<footer>.*Local/);assert.equal((html.match(/<footer>/g)||[]).length,1);
 for(const old of ['view-all','offer-scope','results','catalog-copy','catalog-clear','amex-inspect','extraction-copy','extraction-clear','link-site-panel'])assert.ok(!html.includes('id="'+old+'"'));
 assert.match(html,/id="offer-search"[^>]+placeholder="Search"[^>]+aria-label="Search offers"/);
 assert.match(html,/Filter text:/);assert.ok(!html.includes('home-intro'));
});
