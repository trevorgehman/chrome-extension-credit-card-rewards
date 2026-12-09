const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/../extension/chase-session.js','utf8');
const text=value=>({nodeType:3,textContent:value});
function element(tag,attrs={},children=[]) {
  return {
    tagName:tag.toUpperCase(),nodeType:1,attrs,childNodes:children,isConnected:true,shown:true,
    get textContent(){return this.childNodes.map(child=>child.textContent).join('');},
    getAttribute(key){return this.attrs[key] ?? null;},
    getClientRects(){return this.shown?[{}]:[];},
    matches(selector){return selector===':disabled' && this.attrs.disabled===true;},
    querySelectorAll(selector){
      const descendants=[];
      const visit=node=>{for(const child of node.childNodes || [])if(child.nodeType===1){descendants.push(child);visit(child);}};
      visit(this);
      return selector==='*'?descendants:descendants.filter(node=>['BUTTON','INPUT'].includes(node.tagName) || node.attrs.role==='button');
    }
  };
}
function setup({shadow=false,close=true}={}) {
  let now=0,active=true,authorized=true,clicked=0,signouts=0,confirmed=0,authorizations=0,onAuthorize,onSleep;
  const stay=element('button',{},[text('Stay signed in')]),signout=element('button',{},[text('Sign out')]);
  const dialog=element('mds-dialog',{open:'true','header-text':'Your session is about to end','primary-button-text':'Stay signed in'},[stay,signout]);
  if(shadow) {
    const slot=element('slot');slot.assignedNodes=()=>[text('Stay signed in')];stay.childNodes=[slot];
    const host=element('mds-button',{},[text('Stay signed in')]);host.shadowRoot=element('root',{},[stay]);
    dialog.childNodes=[];dialog.shadowRoot=element('root',{},[host,signout]);
  }
  stay.click=()=>{clicked++;if(close)dialog.attrs.open='false';};signout.click=()=>signouts++;
  const location={origin:'https://secure.chase.com',pathname:'/web/auth/dashboard'};
  const ctx={location,document:{querySelector:selector=>selector==='#octagonSessionTimeoutDialogue'?dialog:null},getComputedStyle:()=>({visibility:'visible'}),Date:class extends Date{static now(){return now;}}};
  vm.runInNewContext(source,ctx);
  const guard=ctx.ChaseSession.create({isActive:()=>active,authorize:async()=>{authorizations++;await onAuthorize?.();return authorized;},onSuccess:async()=>confirmed++,sleep:async ms=>{now+=ms;await onSleep?.();}});
  return {guard,dialog,stay,signout,location,counts:()=>({clicked,signouts,confirmed,authorizations}),active:value=>active=value,authorized:value=>authorized=value,advance:ms=>now+=ms,onAuthorize:fn=>onAuthorize=fn,onSleep:fn=>onSleep=fn};
}
test('only the exact Stay signed in button is clicked, and closure is confirmed',async()=>{
  const s=setup();await s.guard.ensure();await s.guard.ensure();
  assert.deepEqual(s.counts(),{clicked:1,signouts:0,confirmed:1,authorizations:1});
  assert.equal(s.guard.snapshot().confirmed,1);
});
test('nested open shadow roots and slotted button labels are supported',async()=>{
  const s=setup({shadow:true});await s.guard.ensure();assert.equal(s.counts().clicked,1);assert.equal(s.counts().signouts,0);
});
test('closed prompts, inactive runs and unrelated origins do not prolong a session',async()=>{
  const s=setup();s.dialog.attrs.open='false';await s.guard.ensure();
  s.dialog.attrs.open='true';s.active(false);await s.guard.ensure();
  s.active(true);s.location.origin='https://example.test';await s.guard.ensure();
  assert.equal(s.counts().clicked,0);assert.equal(s.counts().authorizations,0);
});
test('Stop and authorization revocation during the authorization check prevent the click',async()=>{
  const stopped=setup();stopped.onAuthorize(()=>stopped.active(false));await stopped.guard.ensure();assert.equal(stopped.counts().clicked,0);
  const denied=setup();denied.authorized(false);await denied.guard.ensure();assert.equal(denied.counts().clicked,0);
});
test('a replaced or closed prompt after authorization is not clicked',async()=>{
  const s=setup();s.onAuthorize(()=>s.dialog.attrs.open='false');await s.guard.ensure();assert.equal(s.counts().clicked,0);
});
test('overlapping checks share one attempt, while later genuine warnings can be handled again',async()=>{
  const s=setup();await Promise.all([s.guard.ensure(),s.guard.ensure()]);assert.equal(s.counts().clicked,1);
  s.advance(60000);s.dialog.attrs.open='true';await s.guard.ensure();assert.equal(s.counts().clicked,2);assert.equal(s.counts().confirmed,2);
});
test('a prompt that stays open is not repeatedly clicked or falsely reported as continued',async()=>{
  const s=setup({close:false});await assert.rejects(s.guard.ensure(),/did not close/);
  assert.equal(s.counts().clicked,1);assert.equal(s.counts().confirmed,0);assert.equal(s.guard.snapshot().status,'unconfirmed');
});
test('an immediately recurring warning stops instead of repeatedly extending the session',async()=>{
  const s=setup();await s.guard.ensure();s.dialog.attrs.open='true';await assert.rejects(s.guard.ensure(),/returned immediately/);assert.equal(s.counts().clicked,1);
});
test('unknown, missing, disabled and ambiguous buttons produce an actionable error without clicks',async()=>{
  const missing=setup();missing.stay.childNodes=[text('Other action')];await assert.rejects(missing.guard.ensure(),/could not be identified/);assert.equal(missing.counts().clicked,0);
  const disabled=setup();disabled.stay.attrs.disabled=true;await assert.rejects(disabled.guard.ensure(),/could not be identified/);assert.equal(disabled.counts().clicked,0);
  const ambiguous=setup();ambiguous.dialog.childNodes.push(element('button',{},[text('Stay signed in')]));await assert.rejects(ambiguous.guard.ensure(),/could not be identified/);assert.equal(ambiguous.counts().clicked,0);
  const expired=setup();expired.dialog.attrs['header-text']='Your session has ended';await assert.rejects(expired.guard.ensure(),/session ended/);assert.equal(expired.counts().clicked,0);
});
test('Stop while waiting for dismissal leaves no background retry or success report',async()=>{
  const s=setup({close:false});s.onSleep(()=>s.active(false));await s.guard.ensure();await s.guard.ensure();
  assert.equal(s.counts().clicked,1);assert.equal(s.counts().confirmed,0);
});
