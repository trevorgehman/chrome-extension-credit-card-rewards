void (async()=>{
  const runId=globalThis.__offerCompanionRunId,attemptId=globalThis.__offerCompanionAttemptId;
  if(window.chaseOfferRun?.running) return;
  const full=globalThis.__offerCompanionMode==='full';
  const run=window.chaseOfferRun={running:true,stop:false,results:[]};
  const $=id=>document.querySelector(`[data-testid="${id}"]`);
  const text=el=>(el?.textContent || '').replace(/\s+/g,' ').trim();
  const visible=el=>!!el?.getClientRects().length && getComputedStyle(el).visibility!=='hidden';
  const picker=()=>$('simple_switcher_combobox');
  const modal=()=>document.querySelector('[aria-modal="true"][aria-labelledby="detailsModal"]');
  const rows=()=>[...document.querySelectorAll('[data-testid="listViewContainer"] [class*="listViewRow"]')].filter(el=>visible(el) && el.querySelector('[data-testid="merchantOfferDetailsLink"]'));
  const listButton=()=>[...document.querySelectorAll('button[aria-label="list_view"]')].find(visible);
  const offerScope=()=>location.pathname==='/offers' ? $('recommendedOffersContainer') : document.getElementById('axp-offers-container');
  function emptyOffers() {
    // The separate Added to Card summary may be empty while new offers exist.
    const scope=offerScope();
    return !!scope && [...scope.querySelectorAll('[data-testid="noOffersComponent"],h2,[role="status"]')].filter(visible).some(el=>
      /\bno (?:new |available )?offers\b|\b(?:don.t|do not) have any (?:new |available )?offers\b/i.test(text(el)) ||
      (location.pathname==='/offers/enrolled' && /haven.t added any offers|\bno added offers\b/i.test(text(el))));
  }
  const loading=()=>[...(document.getElementById('axp-offers-container') || document).querySelectorAll('[role="progressbar"],[aria-busy="true"]')].some(visible);
  function pageLayout() {
    const scope=offerScope() || document.getElementById('axp-offers-container') || $('page_content_container');
    return {list:visible($('listViewContainer')),listButton:!!listButton(),empty:emptyOffers(),loading:loading(),
      headings:scope?[...scope.querySelectorAll('h1,h2,h3,[role="status"]')].filter(visible).slice(0,6).map(el=>text(el).slice(0,160)):[],
      notices:scope?[...scope.querySelectorAll('[data-testid="noOffersComponent"],[role="alert"]')].filter(visible).slice(0,4).map(el=>text(el).slice(0,240)):[],
      detailLinks:[...document.querySelectorAll('[data-testid="merchantOfferDetailsLink"]')].filter(visible).length};
  }
  const key=base=>JSON.stringify([base.merchant,base.headline,base.expirationDate]);
  const account=()=>{
    const link=document.querySelector('#added-view-more-header') || [...document.querySelectorAll('a[href]')].find(el=>el.getAttribute('href')?.startsWith('/offers?opaqueAccountId='));
    return link?new URL(link.getAttribute('href'),location.origin).searchParams.get('opaqueAccountId'):new URL(location.href).searchParams.get('opaqueAccountId');
  };
  const stopped=()=>{if(run.stop)throw new Error('Stopped.');};
  let message='Waiting for Amex Offers',lastBeat=0,lastEnrollment=null,unconfirmedCount=0;
  const listener=(msg,sender,respond)=>{
    if(msg.runId!==runId)return;
    if(msg.type==='STOP_RUN'){run.stop=true;respond?.({stopped:true});}
    if(msg.type==='PING_RUN')respond?.({runId,attemptId,running:run.running&&!run.stop});
  };
  chrome.runtime.onMessage.addListener(listener);
  async function send(type,extra={}) {
    const response=await chrome.runtime.sendMessage({type,runId,attemptId,...extra});
    if(!response?.ok || !response.value?.accepted){run.stop=true;stopped();}
    return response.value;
  }
  async function beat(force=false){stopped();if(force || Date.now()-lastBeat>1000){await send('HEARTBEAT',{message,snapshot:{issuer:'amex',route:location.pathname,loaded:rows().length,picker:visible(picker()),layout:pageLayout(),lastEnrollment}});lastBeat=Date.now();}}
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function waitFor(fn,label,timeout=30000){message=label;const start=Date.now();while(Date.now()-start<timeout){await beat();const value=await fn();if(value)return value;await sleep(250);}throw new Error('Timed out: '+label);}
  async function click(el,label){message=label;await beat(true);if(!visible(el) || el.matches(':disabled') || el.getAttribute('aria-disabled')==='true')throw new Error('Control unavailable: '+label);el.click();}
  let discoveredAccounts=[],collectionStage='activate';
  async function publish(){await send('PROGRESS',{message,stage:collectionStage,accounts:discoveredAccounts,results:run.results});}
  async function settled(){
    let signature='',stable=0,requestedList=false;
    await waitFor(async()=>{
      if(!visible(picker()) || loading()) {stable=Date.now();return false;}
      if(!visible($('listViewContainer')) && !emptyOffers() && !requestedList && listButton()) {
        requestedList=true;
        await click(listButton(),'Switch Amex offers to List view');
        message='Waiting for Amex offers to load';stable=Date.now();return false;
      }
      const current=rows(),empty=emptyOffers();
      const next=account()+':'+empty+':'+current.map(el=>key(AmexCatalog.row(el))).join('|');
      if(next!==signature){signature=next;stable=Date.now();return false;}
      return Date.now()-stable>=250 && ((visible($('listViewContainer')) && current.length>0) || empty);
    },'Waiting for Amex offers to load');
  }
  async function openPicker(){if(picker()?.getAttribute('aria-expanded')!=='true')await click(picker(),'Open Amex card selector');await waitFor(()=>visible(document.getElementById('simple-switcher-listbox')),'Amex card options');}
  async function home(checkpoint){if(location.pathname==='/offers/enrolled'){const back=[...document.querySelectorAll('a[href]')].find(el=>el.getAttribute('href')?.startsWith('/offers?opaqueAccountId='));await send('AMEX_NAV',{url:new URL(back.getAttribute('href'),location.origin).href,checkpoint});await click(back,'Return to available offers');await waitFor(()=>location.pathname==='/offers','Amex Offers home');await settled();await send('AMEX_NAV_DONE');}}
  async function inspect(el,card,row,seen,failed){
    const base=AmexCatalog.row(el),fingerprint=key(base);
    if(seen.has(fingerprint))return;
    await click(el.querySelector('[data-testid="merchantOfferDetailsLink"]'),'Read '+base.merchant);
    await waitFor(()=>visible(modal()) && text(modal().querySelector('header span'))===base.merchant,'Matching Amex offer details');
    if(account()!==card.account)throw new Error('Amex account changed during inspection.');

    const add=modal().querySelector('[data-testid="addToCardBtn"]');
    let added=false;
    if(add){
      if(failed.has(fingerprint))throw new Error('Amex enrollment state is inconsistent for '+base.merchant);
      await click(add,'Add '+base.merchant);
      try {
        await waitFor(()=>modal()?.querySelector('[data-testid="enrolledMsg"][data-status="success"]'),'Amex enrollment confirmation');added=true;
      } catch(error) {
        stopped();
        if(error.message!=='Timed out: Amex enrollment confirmation')throw error;
        if(account()!==card.account || !visible(modal()) || text(modal().querySelector('header span'))!==base.merchant)throw new Error('Amex page changed while confirming '+base.merchant);
        lastEnrollment={merchant:base.merchant,outcome:'unconfirmed',addButtonPresent:!!modal().querySelector('[data-testid="addToCardBtn"]'),notices:[...modal().querySelectorAll('[role="alert"],[data-status]')].map(el=>({status:el.getAttribute('data-status'),text:text(el).slice(0,400)})).slice(0,4)};
        failed.set(fingerprint,base.merchant);unconfirmedCount++;
        row.unconfirmed=[...failed.values()];message=`Unconfirmed: ${base.merchant}; skipping without another add attempt`;
        await beat(true);await publish();
        await click([...modal().querySelectorAll('header button')].find(el=>text(el)==='Close'),'Close unconfirmed offer');
        await waitFor(()=>!visible(modal()),'Unconfirmed offer closed');
        await sleep(1500);
        if(unconfirmedCount>=3)throw new Error('Three Amex enrollments were unconfirmed. Stopped to avoid repeated failed requests; copy the debug log.');
        return;
      }
    }
    if(!modal()?.querySelector('[data-testid="enrolledMsg"][data-status="success"]') && !el.querySelector('[data-testid="merchantOfferSuccessIcon"]'))throw new Error('Offer enrollment is unconfirmed.');
    const terms=modal().querySelector('[data-testid="viewTerms"]');
    if(full && terms?.getAttribute('aria-expanded')==='false')await click(terms,'Read offer terms');
    let record,previous='',since=Date.now();
    if(full)await waitFor(()=>{record=AmexCatalog.detail(base,modal());const signature=JSON.stringify([record.rawTerms,record.domains]);if(signature!==previous){previous=signature;since=Date.now();return false;}return Date.now()-since>=250;},'Amex detail content to settle');
    else record=AmexCatalog.detail(base,modal());
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fingerprint));
    record.offerId='AMEX:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    await send('CATALOG',{accountIdentity:card.account,accountLabel:card.name,records:[record]});
    seen.add(fingerprint);failed.delete(fingerprint);row.unconfirmed=[...failed.values()];row.added+=Number(added);row.active=seen.size;row.loaded=seen.size;row.detailsInspected=seen.size;
    message=`${base.merchant}: saved and confirmed added`;await publish();
    await click([...modal().querySelectorAll('header button')].find(el=>text(el)==='Close'),'Close Amex offer');
    await waitFor(()=>!visible(modal()),'Offer details closed');
  }
  let terminal='complete';
  try {
    if(location.origin!=='https://global.americanexpress.com' || !['/offers','/offers/enrolled'].includes(location.pathname))throw new Error('Open American Express Offers.');
    await settled();await send('READY');
    const resume=(await send('AMEX_RESUME')).checkpoint;
    let cards;
    if(resume){cards=resume.cards;run.results=resume.results;unconfirmedCount=resume.unconfirmedCount || 0;}
    else {
      await openPicker();
      cards=[...document.querySelectorAll('#simple-switcher-listbox [data-testid^="simple_switcher_product_option_CARD_PRODUCT_"]')].filter(el=>el.getAttribute('aria-disabled')!=='true').map(el=>({id:el.id,account:el.id.replace(/^combo-/,''),name:el.getAttribute('aria-label') || text(el)}));
      if(!cards.length || new Set(cards.map(c=>c.account)).size!==cards.length)throw new Error('Amex card selector could not be identified.');
      await click(picker(),'Close Amex card selector');
    }
    discoveredAccounts=cards.map(card=>({name:card.name}));
    for(const pass of (resume?.pass==='details'?['details']:full?['activate','details']:['activate'])) {
    collectionStage=pass;
    const passResume=resume && (resume.pass || 'activate')===pass?resume:null;
    for(let index=passResume?.index || 0;index<cards.length;index++){
      const card=cards[index],continuing=passResume?.index===index && resume.stage==='enrolled';
      const row=run.results[index] || {card:card.name,issuer:'amex',added:0,active:0,loaded:0,expected:null,phase:'running',status:'Running'};
      row.phase='running';run.results[index]=row;await publish();
      const seen=new Set(continuing?resume.seen:[]),failed=new Map(continuing?resume.failed:(row.failedEntries || []));
      const checkpoint=stage=>({cards,index,pass,stage,seen:[...seen],failed:[...failed],results:run.results,unconfirmedCount});
      if(continuing){
        if(location.pathname!=='/offers/enrolled' || account()!==card.account)throw new Error('Amex resume account does not match saved progress.');
        await send('AMEX_NAV_DONE');
      } else {
        await home(checkpoint('available'));await openPicker();const option=document.getElementById(card.id);if(!option)throw new Error('Amex card list changed.');
        await click(option,'Select '+card.name);await waitFor(()=>account()===card.account,'Selected Amex account');await settled();
      }
      const cache={records:[]};
      const cached=new Set([...(row.collectedFingerprints || []),...(cache.records || []).map(item=>JSON.stringify([item.merchant,item.headline,item.expirationDate || null]))]);
      const search=$('searchComponent');if(search?.value)throw new Error('Clear the Amex offer search before running.');
      if(modal())throw new Error('Close the open offer before running.');
      const needsInspection=el=>{const id=key(AmexCatalog.row(el));return (pass==='details' || AmexCatalog.row(el).canAdd) && !seen.has(id) && (!failed.has(id) || !!el.querySelector('[data-testid="merchantOfferSuccessIcon"]'));};
      for(const enrolled of (continuing?[true]:pass==='activate'?[false]:[true])){
        if(enrolled && !continuing){const link=document.querySelector('#added-view-more-header');await send('AMEX_NAV',{url:new URL(link.getAttribute('href'),location.origin).href,checkpoint:checkpoint('enrolled')});await click(link,'Read all added Amex offers');await waitFor(()=>location.pathname==='/offers/enrolled','Added offers page');await settled();await send('AMEX_NAV_DONE');}
        let quiet=0,passes=0;
        while(quiet<3){
          stopped();if(account()!==card.account)throw new Error('Selected Amex account changed.');
          if(++passes>1500)throw new Error('Amex scan limit reached; coverage unverified.');
          const candidates=rows().filter(needsInspection);
          const next=candidates.find(el=>AmexCatalog.row(el).canAdd) || candidates[0];
          if(next && next.querySelector('[data-testid="merchantOfferSuccessIcon"]') && cached.has(key(AmexCatalog.row(next)))) {
            seen.add(key(AmexCatalog.row(next)));row.active=seen.size;row.loaded=seen.size;row.detailsInspected=seen.size;row.detailsReused=(row.detailsReused || 0)+1;
            message='Reusing saved details for '+AmexCatalog.row(next).merchant;await publish();quiet=0;continue;
          }
          if(next){await inspect(next,card,row,seen,failed);quiet=0;continue;}
          rows().at(-1)?.scrollIntoView({block:'end'});await sleep(1500);await beat();
          if(rows().some(needsInspection))quiet=0;else quiet++;
        }
      }
      row.collectedFingerprints=[...seen];row.failedEntries=[...failed];row.expected=pass==='activate'?null:seen.size+failed.size;row.scope=full?'all':'new';row.phase=pass==='activate' && full?'added':'complete';row.status=failed.size?`${failed.size} offers unconfirmed — review required`:full?'All counted offers have added confirmations':'New offers added; existing offers skipped';if(failed.size)terminal='attention';message=`${card.name}: ${seen.size} offers saved`;await publish();
    }
    }
    if(run.results.some(row=>row.unconfirmed?.length))terminal='attention';
    message=terminal==='attention'?'Amex collection finished with unconfirmed offers. Review the card results.':'Amex collection complete.';
  } catch(error){terminal=run.stop?'stopped':'attention';message=error.message;for(const row of run.results)if(row.phase==='running'){row.phase='stopped';row.status=message;}}
  finally {run.running=false;await chrome.runtime.sendMessage({type:'FINISH',runId,attemptId,phase:terminal,message,results:run.results});chrome.runtime.onMessage.removeListener(listener);}
})();
