importScripts('catalog.js','site-offers.js','amex-inspect.js');
const OFFERS_URL = 'https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub';
function isOffersHome(value, issuer='chase') {
  try {
    const url = new URL(value);
    if(issuer==='amex') return url.origin==='https://global.americanexpress.com' && ['/offers','/offers/enrolled'].includes(url.pathname);
    return url.origin === 'https://secure.chase.com' && url.pathname === '/web/auth/dashboard' &&
      url.hash.split('?')[0] === '#/dashboard/merchantOffers/offer-hub';
  } catch { return false; }
}
const ACTIVE = new Set(['navigating', 'running', 'stopping']);
let queue = Promise.resolve();
let dataGeneration = 0;
const serial = task => {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
};
const read = async () => {
  const stored = await chrome.storage.session.get(['run','lastDebug']);
  const run = stored.run || {phase:'idle', results:[], message:'Ready when you are.'};
  return {...run, hasCache:!!stored.run, hasDebug:!!(stored.run || stored.lastDebug)?.logs?.length};
};
async function save(run) {
  if(run.issuer==='amex' && run.message) run.message=run.message.replace(/\bChase\b/g,'Amex');
  const previous = await read();
  run.logs = run.logs || previous.logs || [];
  if (run.phase !== previous.phase || run.message !== previous.message) {
    run.logs = [...run.logs, {at:new Date().toISOString(), event:'state', phase:run.phase, message:run.message}].slice(-300);
  }
  if (!ACTIVE.has(run.phase)) {
    run.results = (run.results || []).map(row => row.phase === 'running' || row.status === 'Running' ?
      {...row, phase:'stopped', status:'Stopped — ' + run.message} : row);
  }
  run.updatedAt = Date.now();
  const completed=(run.results || []).filter(row=>row.phase==='complete' && ['All counted offers have added confirmations','No offers available','New offers added; existing offers skipped'].includes(row.status) && !(previous.results || []).some(old=>old.card===row.card && old.phase==='complete' && previous.id===run.id));
  if(completed.length) {
    const {accountInventory={}}=await chrome.storage.local.get('accountInventory');
    for(const row of completed) {
      const key=`${run.issuer || 'chase'}:${row.card}`;
      accountInventory[key]={...accountInventory[key],issuer:run.issuer || 'chase',name:row.card,lastCheckedAt:new Date(run.updatedAt).toISOString(),expected:row.scope==='new'?accountInventory[key]?.expected:row.expected};
    }
    await chrome.storage.local.set({accountInventory});
  }
  await chrome.storage.session.set({run});
  await chrome.action.setBadgeText({text: run.phase === 'complete' ? '✓' : ''});
  await syncActivityIcon(run);
  return run;
}
async function dispatch() {
  const run = await read();
  if (run.phase !== 'navigating') return;
  const tab = await chrome.tabs.get(run.tabId);
  if (tab.status !== 'complete' || !isOffersHome(tab.url,run.issuer) || run.attemptId) return;
  if (Date.now() - run.startedAt > 120000 || (run.attempts || 0) >= 6) {
    await save({...run, phase:'attention', message:'Chase did not settle after startup redirects. Finish signing in, then press Start.'});
    return;
  }
  const attemptId = crypto.randomUUID();
  await save({...run, attemptId, attempts:(run.attempts || 0) + 1, message:'Waiting for Chase to finish loading…'});
  try {
    await chrome.scripting.executeScript({target:{tabId:run.tabId}, func:(id, attemptId, mode) => { globalThis.__offerCompanionMode = mode; globalThis.__offerCompanionRunId = id; globalThis.__offerCompanionAttemptId = attemptId; }, args:[run.id, attemptId, run.mode || 'quick']});
    await chrome.scripting.executeScript({target:{tabId:run.tabId}, files:run.issuer==='amex'?['catalog.js','amex-catalog.js','amex-runner.js']:['catalog.js','chase-session.js','runner.js']});
  } catch (error) {
    await save({...await read(), attemptId:null, message:'Page changed during startup; waiting for Chase to finish loading.'});
  }
}
async function start(issuer='chase',mode='quick',tabId) {
  const startURL=issuer==='amex'?'https://global.americanexpress.com/offers':OFFERS_URL;
  const previous = await read();
  if (ACTIVE.has(previous.phase)) return previous;
  const tab = tabId===undefined?(await chrome.tabs.query({active:true,currentWindow:true}))[0]:await chrome.tabs.get(tabId);
  if(!Number.isInteger(tab?.id))throw new Error('Open a browser tab before starting.');
  const run = await save({issuer,mode:mode==='full'?'full':'quick',id:crypto.randomUUID(), tabId:tab.id, phase:'navigating', results:[], logs:[], message:`Opening ${issuer==='amex'?'Amex':'Chase'} Offers. Sign in if prompted.`, startedAt:Date.now()});
  try {
    if (!isOffersHome(tab.url,run.issuer)) await chrome.tabs.update(tab.id, {url:startURL});
    await dispatch();
  } catch (error) { await save({...run, phase:'error', message:error.message}); }
  return read();
}
async function siteOffers(tabId) {
  const tab=tabId===undefined?(await chrome.tabs.query({active:true,currentWindow:true}))[0]:await chrome.tabs.get(tabId);
  const {offerCatalog}=await chrome.storage.local.get('offerCatalog');
  const result=SiteOffers.match(tab?.url,offerCatalog);
  const merchants=[...new Set(Object.values(offerCatalog?.offers || {}).filter(item=>item.activated && !item.domains?.length && !offerCatalog?.merchantDomains?.[(item.merchant || '').trim().toLowerCase()]?.domains?.length).map(item=>item.merchant).filter(Boolean))].sort();
  return {tabId:tab?.id,...result,merchants};
}
// Toolbar icons use PNG frames because extension action icons cannot animate CSS.
let activityTimer = null, activityActive = false, activityFrame = 0;
let iconQueue = Promise.resolve(), framePending = false;
function updateSiteIcon(tabId) {
  const paint = async () => {
    try {
      let target = tabId;
      if (target === undefined) target = (await chrome.tabs.query({active:true,currentWindow:true}))[0]?.id;
      if (target === undefined) return;
      const tab = await chrome.tabs.get(target);
      const host = (()=>{try{return new URL(tab.url).hostname;}catch{return '';}})();
      const brand = /(^|\.)chase\.com$/.test(host) ? 'chase' : /(^|\.)americanexpress\.com$/.test(host) ? 'amex' : null;
      const result = activityActive ? null : await siteOffers(target);
      // Read current activity after asynchronous lookups so late site updates cannot overwrite it.
      const name = activityActive ? `${brand || 'generic'}-activity-${activityFrame}` : brand || (result?.offers.length ? 'green' : 'gray');
      await chrome.action.setIcon({tabId:target,path:{16:`icons/${name}-16.png`,32:`icons/${name}-32.png`}});
      await chrome.action.setTitle({tabId:target,title:activityActive ? 'Offer Companion: processing offers' : result?.offers.length ? `Offer Companion: ${result.offers.length} matching card offers` : 'Offer Companion: no saved offers for this site'});
    } catch(error) {console.debug('Site indicator unavailable',error.message);}
  };
  iconQueue = iconQueue.then(paint, paint);
  return iconQueue;
}
async function refreshSiteIcons() {
  const tabs=await chrome.tabs.query({});
  await Promise.all(tabs.map(tab=>updateSiteIcon(tab.id)));
}
async function syncActivityIcon(run) {
  const active = ACTIVE.has(run.phase);
  if (active === activityActive) return;
  activityActive = active;
  if (activityTimer !== null) {clearInterval(activityTimer);activityTimer = null;}
  if (active) {
    activityFrame = 0;
    activityTimer = setInterval(async () => {
      if (framePending || !activityActive) return;
      framePending = true;
      activityFrame = (activityFrame + 1) % 10;
      try {await refreshSiteIcons();} catch(error) {console.debug('Activity icon unavailable',error.message);}
      finally {framePending = false;}
    }, 150);
  }
  await refreshSiteIcons();
}
async function handle(msg, sender) {
  // Content scripts can report progress, but cannot issue popup commands.
  if (['READY','PROGRESS','FINISH','HEARTBEAT','CATALOG','CATALOG_STATUS','AMEX_NAV','AMEX_NAV_DONE','AMEX_RESUME'].includes(msg.type)) {
    const run = await read();
    if (sender.tab?.id !== run.tabId || sender.frameId !== 0 || msg.runId !== run.id || msg.attemptId !== run.attemptId || !['navigating','running','stopping'].includes(run.phase)) return {accepted:false};
    if(['AMEX_NAV','AMEX_NAV_DONE','AMEX_RESUME'].includes(msg.type)) {
      if(run.issuer!=='amex' || run.phase!=='running') return {accepted:false};
      if(msg.type==='AMEX_RESUME') return {accepted:true,checkpoint:run.amexCheckpoint || null};
      if(msg.type==='AMEX_NAV_DONE') {await save({...run,amexCheckpoint:null});return {accepted:true};}
      let target;try {target=new URL(msg.url);} catch {return {accepted:false};}
      if(target.origin!=='https://global.americanexpress.com' || !['/offers','/offers/enrolled'].includes(target.pathname) || !target.searchParams.get('opaqueAccountId') || !Array.isArray(msg.checkpoint?.cards)) return {accepted:false};
      await save({...run,amexCheckpoint:{...msg.checkpoint,url:target.href,createdAt:Date.now()},message:'Saving Amex progress before page navigation'});
      return {accepted:true};
    }
    if (msg.type === 'CATALOG' || msg.type === 'CATALOG_STATUS') {
      if (run.phase !== 'running') return {accepted:false};
      if (!msg.accountIdentity) return {accepted:true, stored:false};
      const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(run.issuer==='amex'?'amex:'+msg.accountIdentity:msg.accountIdentity));
      const accountKey = [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
      const {offerCatalog={schemaVersion:1,offers:{}}} = await chrome.storage.local.get('offerCatalog');
      if (msg.type === 'CATALOG_STATUS') {
        const reusable=run.mode==='full'?[]:Object.values(offerCatalog.offers).filter(item=>item.accountKey===accountKey && item.detailCheckedAt && item.rawTerms && (!item.expirationDate || item.expirationDate>=new Date().toISOString().slice(0,10)));
        return {accepted:true,inspected:reusable.map(item=>item.offerId),records:reusable.map(({offerId,merchant,headline,expirationDate})=>({offerId,merchant,headline,expirationDate}))};
      }
      let changed=false;
      for (const item of (msg.records || []).slice(0,1000)) {
        if (!item.offerId || !item.merchant) continue;
        const key=accountKey+':'+item.offerId;
        const old=offerCatalog.offers[key] || {};
        const merged={...old,...item,issuer:run.issuer || 'chase',accountKey,accountLabel:msg.accountLabel};
        if (old.detailCheckedAt && !item.detailCheckedAt) {
          for(const field of ['summary','domains','domainStatus','domainEvidence','extractorVersion','domainParserVersion','domainProbeVersion','rawTerms','constraintSentences','merchantUrls','expirationDate','detailStatus','summaryComplete']) if(old[field]!==undefined) merged[field]=old[field];
        }
        if(!item.detailCheckedAt && old.detailCheckedAt && ((item.headline && item.headline!==old.headline) || (item.expirationDate && item.expirationDate!==old.expirationDate))) {delete merged.detailCheckedAt;merged.detailStatus='needs-inspection';}
        // Keep richer saved fields when a later scan provides less information.
        for(const field of ['rawTerms','domains','domainEvidence','merchantUrls','expirationDate','summary']) {
          if((merged[field]==null || merged[field]==='' || (Array.isArray(merged[field]) && !merged[field].length)) && old[field])merged[field]=old[field];
        }
        if(item.expirationDate)merged.expirationDate=item.expirationDate;
        if(old.activated===true)merged.activated=true;
        const expires=SiteOffers.expiration(merged);
        if(expires && expires<catalogToday()){if(offerCatalog.offers[key]){delete offerCatalog.offers[key];changed=true;}continue;}
        if(catalogContent(old)!==catalogContent(merged)){offerCatalog.offers[key]=merged;changed=true;}
      }
      if(changed){offerCatalog.updatedAt=new Date().toISOString();await chrome.storage.local.set({offerCatalog});}
      if (msg.diagnostic) {
        const {extractionDiagnostics=[]}=await chrome.storage.local.get('extractionDiagnostics');
        await chrome.storage.local.set({extractionDiagnostics:[...extractionDiagnostics,{at:new Date().toISOString(),...msg.diagnostic}].slice(-1000)});
      }
      return {accepted:true,stored:true};
    }
    if (msg.type === 'HEARTBEAT') {
      await save({...run, lastHeartbeat:Date.now(), snapshot:msg.snapshot, message:run.phase === 'stopping' ? 'Stopping…' : msg.message || run.message});
      return {accepted:run.phase !== 'stopping'};
    }
    if (msg.type === 'READY') {
      const tab = await chrome.tabs.get(run.tabId);
      if (run.phase !== 'navigating' || tab.status !== 'complete' || !isOffersHome(tab.url,run.issuer)) return {accepted:false};
      await save({...run, phase:'running', processingStartedAt:run.processingStartedAt || Date.now(), lastHeartbeat:Date.now(), message:'Offers home is ready. Processing cards…'});
      return {accepted:true};
    }
    if (msg.type === 'PROGRESS') {
      if (run.phase === 'navigating') return {accepted:false};
      const accounts = Array.isArray(msg.accounts) ? msg.accounts.slice(0,100).map(item=>({name:String(item.name || '').slice(0,200)})) : run.accounts || [];
      if (accounts.length && JSON.stringify(accounts)!==JSON.stringify(run.accounts)) {
        const {accountInventory={}}=await chrome.storage.local.get('accountInventory');
        for (const account of accounts) accountInventory[`${run.issuer || 'chase'}:${account.name}`]={...accountInventory[`${run.issuer || 'chase'}:${account.name}`],issuer:run.issuer || 'chase',name:account.name,lastSeenAt:new Date().toISOString()};
        await chrome.storage.local.set({accountInventory});
      }
      await save({...run, stage:msg.stage || run.stage, accounts, accountsTotal:accounts.length || run.accountsTotal, results:msg.results, progressAt:Date.now(), lastHeartbeat:Date.now(), message:run.phase === 'stopping' ? 'Stopping…' : msg.message});
      return {accepted:run.phase === 'running'};
    }
    const phase = run.phase === 'stopping' ? 'stopped' : ['complete','attention','error','stopped'].includes(msg.phase) ? msg.phase : 'error';
    await save({...run, results:msg.results, snapshot:msg.session?{...run.snapshot,session:msg.session}:run.snapshot, phase, message:phase === 'stopped' ? 'Stopped. Previously added offers stay added.' : msg.message});
    return {accepted:true};
  }
  let uiURL;try {uiURL=new URL(sender.url);}catch{}
  if (sender.tab || !uiURL || uiURL.href.split('?')[0]!==chrome.runtime.getURL('popup.html')) throw new Error('Command not allowed.');
  const panelTab=uiURL.searchParams.get('tabId');
  const panelTabId=panelTab!==null && /^\d+$/.test(panelTab)?Number(panelTab):undefined;
  if(['STATUS','START','START_AMEX','SITE_OFFERS','CATALOG_EXPORT'].includes(msg.type))await pruneExpiredOffers();
  if (msg.type === 'AMEX_INSPECT') {
    const run=await read();
    if(ACTIVE.has(run.phase)) throw new Error('Stop the current collection before inspecting Amex.');
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    let url;try {url=new URL(tab?.url);} catch {}
    if(url?.protocol!=='https:' || !['global.americanexpress.com','www.americanexpress.com'].includes(url.hostname)) throw new Error('Open your signed-in American Express Offers page, then copy its inspection.');
    const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:inspectAmexPage});
    if(!result?.[0]?.result) throw new Error('Amex inspection returned no data.');
    return JSON.stringify({version:'0.9.2',copiedAt:new Date().toISOString(),...result[0].result},null,2);
  }
  if (msg.type === 'OPEN_CHASE' || msg.type === 'OPEN_AMEX') {
    if(ACTIVE.has((await read()).phase)) throw new Error('Stop the current run before opening another account.');
    const tab=panelTabId===undefined?(await chrome.tabs.query({active:true,currentWindow:true}))[0]:await chrome.tabs.get(panelTabId);
    if(!Number.isInteger(tab?.id))throw new Error('Open a browser tab first.');
    await chrome.tabs.update(tab.id,{url:msg.type==='OPEN_AMEX'?'https://global.americanexpress.com/offers':OFFERS_URL});
    return read();
  }
  if (msg.type === 'SITE_OFFERS') return siteOffers(Number.isInteger(msg.tabId)?msg.tabId:undefined);
  if (msg.type === 'LINK_SITE') {
    const current=await siteOffers();
    if(!current.host || current.host!==msg.host || !current.merchants.includes(msg.merchant)) throw new Error('The site or selected merchant changed. Reopen the popup.');
    const {offerCatalog}=await chrome.storage.local.get('offerCatalog');
    const key=msg.merchant.trim().toLowerCase();
    offerCatalog.merchantDomains ||= {};
    offerCatalog.merchantDomains[key]={domains:[current.host],source:'user-linked',linkedAt:new Date().toISOString()};
    await chrome.storage.local.set({offerCatalog});
    await updateSiteIcon(current.tabId);
    return siteOffers();
  }
  if (msg.type === 'STATUS') {
    const run = await read();
    if (run.phase === 'navigating' && Date.now() - run.startedAt > 120000) {
      return save({...run, phase:'attention', message:'Chase startup timed out. Finish signing in, then press Start.'});
    }
    if (['running','stopping'].includes(run.phase) && Date.now() - (run.lastHeartbeat || run.updatedAt) > 45000) {
      try { await chrome.tabs.sendMessage(run.tabId, {type:'STOP_RUN',runId:run.id}); } catch {}
      return save({...run, phase:'attention', message:'Stopped: the page stopped reporting progress. Copy the debug log before restarting.'});
    }
    return run;
  }
  if (msg.type === 'DEBUG') {
    const redact = value => {
      if (typeof value === 'string') return value.replace(/opaqueAccountId=[^&\s]+/gi,'opaqueAccountId=[redacted]').replace(/ending in \d+/gi,'ending in [redacted]').replace(/accountId=[^&\s]+/gi,'accountId=[redacted]').replace(/\(\.\.\.\d+\)/g,'(…redacted)').replace(/\b\d{6,}\b/g,'[redacted]');
      if (Array.isArray(value)) return value.map(redact);
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,redact(v)]));
      return value;
    };
    const stored = await chrome.storage.session.get(['run','lastDebug']);
    const run = stored.run || stored.lastDebug || await read();
    return JSON.stringify(redact({version:'0.9.2',copiedAt:new Date().toISOString(),phase:run.phase,message:run.message,results:run.results,snapshot:run.snapshot,logs:run.logs || [],panelDiagnostics:(await chrome.storage.local.get('panelDiagnostics')).panelDiagnostics || []}),null,2);
  }
  if (msg.type === 'CATALOG_EXPORT') return JSON.stringify((await chrome.storage.local.get('offerCatalog')).offerCatalog || {schemaVersion:1,offers:{}},null,2);
  if (msg.type === 'EXTRACTION_EXPORT') return JSON.stringify((await chrome.storage.local.get('extractionDiagnostics')).extractionDiagnostics || [],null,2);
  if (msg.type === 'EXTRACTION_CLEAR') {await chrome.storage.local.remove('extractionDiagnostics');return read();}
  if (msg.type === 'CATALOG_CLEAR') {
    if(ACTIVE.has((await read()).phase)) throw new Error('Stop before deleting saved offers.');
    await chrome.storage.local.remove('offerCatalog');return read();
  }
  if (msg.type === 'START_AMEX') return start('amex',msg.mode,panelTabId);
  if (msg.type === 'START') return start('chase',msg.mode,panelTabId);
  if (msg.type === 'CLEAR_ALL') {
    const run=await read();
    dataGeneration++;
    // Revoke the current run first. Queued or late runner messages cannot
    // recreate cards, logs or offers after the reset.
    await chrome.storage.session.clear();
    if(ACTIVE.has(run.phase)) {
      try {await chrome.tabs.sendMessage(run.tabId,{type:'STOP_RUN',runId:run.id});} catch {}
    }
    await chrome.storage.local.clear();
    lastExpirySweep='';
    await syncActivityIcon({phase:'idle'});
    await chrome.action.setBadgeText({text:''});
    await refreshSiteIcons();
    return read();
  }
  if (msg.type === 'STOP') {
    const run = await read();
    if (!ACTIVE.has(run.phase)) return run;
    await save({...run, phase:'stopped', message:'Stopped by you. Previously added offers stay added.'});
    try { await chrome.tabs.sendMessage(run.tabId, {type:'STOP_RUN', runId:run.id}); } catch {}
    return read();
  }
  if (msg.type === 'CLEAR') {
    const run = await read();
    if (ACTIVE.has(run.phase)) throw new Error('Stop the run before clearing results.');
    if (run.id) await chrome.storage.session.set({lastDebug:run});
    await chrome.storage.session.remove('run');
    await chrome.action.setBadgeText({text:''});
    return read();
  }
  throw new Error('Unknown command.');
}
chrome.runtime.onInstalled.addListener(() => serial(async () => {
  await chrome.storage.local.remove('extractionDiagnostics');
  await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  const {offerCatalog}=await chrome.storage.local.get('offerCatalog');
  if (!offerCatalog) return;
  // User supplied this association while reporting the missing Goop match.
  if(Object.values(offerCatalog.offers || {}).some(item=>item.merchant?.trim().toLowerCase()==='goop')) {
    offerCatalog.merchantDomains ||= {};
    offerCatalog.merchantDomains.goop ||= {domains:['goop.com'],source:'user-confirmed',linkedAt:new Date().toISOString()};
  }
  const intermediary=host=>/(^|\.)cardlytics\.com$/i.test(host);
  for (const offer of Object.values(offerCatalog.offers || {})) {
    offer.issuer ||= 'chase';
    const previous=offer.domains || [];
    offer.domains=previous.filter(host=>!intermediary(host));
    offer.domainEvidence=(offer.domainEvidence || []).filter(item=>!intermediary(item.domain));
    offer.merchantUrls=(offer.merchantUrls || []).filter(value=>{
      try {return !intermediary(new URL(value).hostname);} catch {return false;}
    });
    if(previous.length!==offer.domains.length) offer.domainStatus=offer.domains.length?'found':'unresolved';
    if(offer.detailCheckedAt) Object.assign(offer,OfferCatalog.reprocess(offer));
  }
  await chrome.storage.local.set({offerCatalog});
}));
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  serial(() => handle(msg, sender)).then(value => respond({ok:true, value}), error => respond({ok:false, error:error.message}));
  return true;
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if(change.url || change.status==='complete')void configurePanel(tabId).catch(panelFailure);
  if(change.url || change.status==='complete') void updateSiteIcon(tabId);
  serial(async () => {
    const run = await read();
    if (run.tabId !== tabId) return;
    if (change.status === 'loading' && run.phase === 'navigating') {
      const redirects = (run.redirects || 0) + 1;
      await save({...run, attemptId:null, redirects,
        phase:redirects > 6 ? 'attention' : 'navigating',
        message:redirects > 6 ? 'Chase kept reloading during startup. Finish signing in, then press Start.' : 'Chase is redirecting; waiting for Offers home…'});
    } else if (['running','stopping'].includes(run.phase)) {
      // Chrome can report loading for app navigation without replacing the document.
      if (change.status === 'loading') {
        await save({...run, logs:[...(run.logs || []),{at:new Date().toISOString(),event:'tab-loading',phase:run.phase}].slice(-300)});
      }
      if (change.status === 'complete') {
        let pong;
        try { pong = await chrome.tabs.sendMessage(tabId,{type:'PING_RUN',runId:run.id},{frameId:0}); } catch {}
        if (!pong?.running || pong.runId !== run.id || pong.attemptId !== run.attemptId) {
          await save({...run,logs:[...(run.logs || []),{at:new Date().toISOString(),event:'runner-check-retry',phase:run.phase}].slice(-300)});
          // Delay outside the serial queue so heartbeats and Stop remain responsive.
          setTimeout(()=>serial(async()=>{
            const current=await read();
            if(current.id!==run.id || current.attemptId!==run.attemptId || !['running','stopping'].includes(current.phase)) return;
            if((current.lastHeartbeat || 0)>(run.lastHeartbeat || 0)) return;
            let retry;
            try {retry=await chrome.tabs.sendMessage(tabId,{type:'PING_RUN',runId:run.id},{frameId:0});} catch {}
            if(retry?.running && retry.runId===run.id && retry.attemptId===run.attemptId) return;
            if(current.issuer==='amex' && current.phase==='running' && current.amexCheckpoint && Date.now()-current.amexCheckpoint.createdAt<120000) {
              const tab=await chrome.tabs.get(tabId),expected=new URL(current.amexCheckpoint.url);
              let actual;try {actual=new URL(tab.url);} catch {}
              if(actual?.origin===expected.origin && actual.pathname===expected.pathname && actual.searchParams.get('opaqueAccountId')===expected.searchParams.get('opaqueAccountId')) {
                await save({...current,phase:'navigating',attemptId:null,attempts:0,redirects:0,startedAt:Date.now(),message:'Resuming Amex collection after navigation'});
                await dispatch();return;
              }
            }
            try {await chrome.tabs.sendMessage(tabId,{type:'STOP_RUN',runId:run.id},{frameId:0});} catch {}
            await save({...current,phase:'attention',message:'Stopped: the runner could not be reached after a second check. Press Start to resume using saved inspections.'});
          }).catch(console.error),3000);
        }
      }
    } else if (change.status === 'complete' || change.url) await dispatch();
  }).catch(console.error);
});
chrome.tabs.onRemoved.addListener(tabId => {
  serial(async () => {
    const run = await read();
    if (run.tabId === tabId && ACTIVE.has(run.phase)) await save({...run, phase:'stopped', message:'Chase tab closed.'});
  }).catch(console.error);
});

chrome.tabs.onActivated.addListener(({tabId})=>{void updateSiteIcon(tabId);void configurePanel(tabId).catch(panelFailure);});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && changes.offerCatalog) void refreshSiteIcons();
});
chrome.runtime.onStartup.addListener(()=>void refreshSiteIcons());
void serial(async () => {await syncActivityIcon(await read());await refreshSiteIcons();}).catch(console.error);

async function panelFailure(error) {
  const generation=dataGeneration;
  const entry={at:new Date().toISOString(),message:String(error?.message || error)};
  console.error('Offer Companion panel:',entry.message);
  try {const {panelDiagnostics=[]}=await chrome.storage.local.get('panelDiagnostics');if(generation!==dataGeneration)return;await chrome.storage.local.set({panelDiagnostics:[...panelDiagnostics,entry].slice(-20)});}catch{}
}
async function configurePanel(tabId) {
  if(!chrome.sidePanel || !Number.isInteger(tabId))return;
  await chrome.sidePanel.setOptions({tabId,path:`popup.html?tabId=${tabId}`,enabled:true});
}
async function initializePanels() {
  if(!chrome.sidePanel)return;
  // Native toolbar behavior retains the user gesture; no async click handler.
  // A global fallback follows the user across tabs. Only tab-specific panels
  // may open; prepare each before its toolbar click, including newly created tabs.
  await chrome.sidePanel.setOptions({path:'popup.html',enabled:false});
  await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true});
  const tabs=await chrome.tabs.query({});
  await Promise.all(tabs.map(tab=>configurePanel(tab.id).catch(panelFailure)));
}
chrome.tabs.onCreated?.addListener(tab=>void configurePanel(tab.id).catch(panelFailure));
void initializePanels().catch(panelFailure);

function catalogToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function catalogContent(record){
  const stable=value=>Array.isArray(value)?value.map(stable):value && typeof value==='object'?Object.fromEntries(Object.keys(value).filter(key=>key!=='lastSeenAt').sort().map(key=>[key,stable(value[key])])):value;
  return JSON.stringify(stable(record));
}
let lastExpirySweep='';
async function pruneExpiredOffers(){
  const today=catalogToday();if(lastExpirySweep===today)return;
  const {offerCatalog}=await chrome.storage.local.get('offerCatalog');
  let changed=false;
  for(const [key,offer] of Object.entries(offerCatalog?.offers || {})){
    const expires=SiteOffers.expiration(offer);if(expires && expires<today){delete offerCatalog.offers[key];changed=true;}
  }
  if(changed){offerCatalog.updatedAt=new Date().toISOString();await chrome.storage.local.set({offerCatalog});}
  lastExpirySweep=today;
}

void serial(pruneExpiredOffers).catch(console.error);
