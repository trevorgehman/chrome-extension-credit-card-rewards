// Handles only Chase's observed session warning during an authorized offer run.
(() => {
  const norm=value=>String(value || '').replace(/\s+/g,' ').trim();
  const visible=el=>!!el?.isConnected && !!el.getClientRects().length && getComputedStyle(el).visibility!=='hidden';
  function rootsWithin(host) {
    const roots=[host],seen=new Set(roots);
    const add=root=>{if(root && !seen.has(root)){seen.add(root);roots.push(root);}};
    for(let i=0;i<roots.length;i++) {
      add(roots[i].shadowRoot);
      for(const el of roots[i].querySelectorAll('*'))add(el.shadowRoot);
    }
    return roots;
  }
  function controls(host) {
    return [...new Set(rootsWithin(host).flatMap(root=>[...root.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"]')]))];
  }
  function composedText(node,depth=0) {
    if(depth>12 || !node)return '';
    if(node.nodeType===3)return node.textContent || '';
    if(node.tagName==='SLOT')return [...node.assignedNodes({flatten:true})].map(child=>composedText(child,depth+1)).join(' ');
    return node.childNodes?.length?[...node.childNodes].map(child=>composedText(child,depth+1)).join(' '):node.textContent || '';
  }
  const label=el=>norm(el.getAttribute('aria-label') || (el.tagName==='INPUT'?el.value:composedText(el)));
  function openDialog() {
    const dialog=document.querySelector('#octagonSessionTimeoutDialogue');
    if(!dialog || dialog.getAttribute('open')!=='true')return null;
    return visible(dialog) || controls(dialog).some(visible)?dialog:null;
  }
  function create({isActive,authorize,onSuccess,sleep}) {
    let inFlight=null,lastAttempt=null;
    const stats={attempts:0,confirmed:0,status:'idle'};
    const samePage=()=>location.origin==='https://secure.chase.com' && location.pathname==='/web/auth/dashboard';
    async function handle() {
      if(!isActive() || !samePage())return;
      const dialog=openDialog();
      if(!dialog)return;
      stats.status='prompt';
      if(norm(dialog.getAttribute('header-text'))!=='Your session is about to end' || norm(dialog.getAttribute('primary-button-text'))!=='Stay signed in') {
        stats.status='unrecognized';
        throw new Error('Chase’s session prompt changed or the session ended. Check the Chase tab, sign in if needed, then press Start.');
      }
      if(lastAttempt!==null && Date.now()-lastAttempt<15000) {
        stats.status='repeated';
        throw new Error('Chase’s sign-in warning returned immediately. Choose Stay signed in on the Chase tab, then press Start.');
      }
      // Get fresh authorization from the worker immediately before touching the
      // session control; Stop or a newer run revokes this attempt as well.
      if(!await authorize() || !isActive() || !samePage() || openDialog()!==dialog)return;
      const candidates=controls(dialog).filter(el=>visible(el) && !el.matches(':disabled') && el.getAttribute('aria-disabled')!=='true' && label(el)==='Stay signed in');
      const native=candidates.filter(el=>el.tagName==='BUTTON' || el.tagName==='INPUT');
      const matches=native.length?native:candidates;
      if(matches.length!==1) {
        stats.status='button-unavailable';
        throw new Error('Chase is asking you to stay signed in, but its confirmation button could not be identified. Choose Stay signed in on the Chase tab, then press Start.');
      }
      if(!isActive())return;
      lastAttempt=Date.now();stats.attempts++;stats.status='confirming';
      matches[0].click();
      const end=Date.now()+10000;
      while(openDialog()) {
        if(!isActive() || !samePage())return;
        if(Date.now()>=end) {
          stats.status='unconfirmed';
          throw new Error('Chase’s sign-in warning did not close after Stay signed in. Check the Chase tab, then press Start.');
        }
        await sleep(250);
      }
      if(!isActive() || !samePage())return;
      stats.confirmed++;stats.status='continued';
      await onSuccess();
    }
    return {
      snapshot:()=>({...stats}),
      async ensure() {
        if(inFlight)return inFlight;
        inFlight=handle();
        try {await inFlight;}finally {inFlight=null;}
      }
    };
  }
  globalThis.ChaseSession={create};
})();
