// Runs in Chrome's isolated extension world. Bundled locally; no remote code.
void (async () => {
  if (window.chaseOfferRun?.running) window.chaseOfferRun.stop = true;
  const run = window.chaseOfferRun = { running: true, stop: false, results: [] };
  const runId = globalThis.__offerCompanionRunId;
  const attemptId = globalThis.__offerCompanionAttemptId;
  let terminal = 'complete';
  let message = 'Preparing Chase Offers';
  let discovery = [];
  let sessionGuard;
  let pickerRecovery={attempts:0,state:'idle'};
  let collectionStage='activate';
  const full=globalThis.__offerCompanionMode==='full';
  const publish = async () => {
    const response = await chrome.runtime.sendMessage({type:'PROGRESS', runId, attemptId, message, stage:collectionStage, accounts:discovery.filter(item=>item.enabled).map(item=>({name:item.name})), results:run.results});
    if (!response?.ok || !response.value?.accepted) run.stop = true;
  };
  const stopListener = (msg, sender, respond) => {
    if (msg.type === 'STOP_RUN' && msg.runId === runId) { run.stop = true; respond?.({stopped:true}); }
    if (msg.type === 'PING_RUN' && msg.runId === runId) respond?.({runId,attemptId,running:run.running && !run.stop});
  };
  chrome.runtime.onMessage.addListener(stopListener);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = value => (value || '').replace(/\s+/g, ' ').trim();
  const visible = el => !!el?.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  const byTest = id => document.querySelector(`[data-testid="${id}"]`);
  const picker = () => [byTest('account-selector-trigger'),byTest('select-credit-card-account')].find(visible);
  const accountSheet = () => byTest('account-selector-sheet');
  const pickerOpen = () => visible(accountSheet()) || picker()?.getAttribute('aria-expanded') === 'true';
  const selected = () => norm(picker()?.textContent);
  const accountRoute = () => new URLSearchParams(location.hash.split('?')[1] || '').get('accountId');
  const optionKey = el => el.getAttribute('data-testid') || el.id;
  const category = () => byTest('categoryOffersSectionContainer');
  const grid = () => category() || byTest('grid-items-container');
  const categoryPath = '#/dashboard/merchantOffers/offerCategoriesPage';
  const filterInputs = () => [...(byTest('filter-checkbox')?.querySelectorAll('input[type="checkbox"]') || [])];
  const resultCount = () => {
    const counts=[...document.querySelectorAll('.filterCountAndSortContainer [role="heading"]')].filter(visible)
      .map(el=>norm(el.textContent).match(/^([\d,]+) results?$/i)).filter(Boolean).map(m=>Number(m[1].replaceAll(',','')));
    return counts.length===1?counts[0]:null;
  };
  function gridScroll(root = grid()) {
    const page = document.scrollingElement || document.documentElement;
    let scroller = null;
    for (let el = root?.parentElement; el && el !== page; el = el.parentElement) {
      // Chrome propagates BODY overflow to the viewport when HTML overflow is
      // visible. BODY then looks scrollable but its scrollTop never changes.
      if (el === document.body && getComputedStyle(document.documentElement).overflowY === 'visible') continue;
      if (el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) { scroller = el; break; }
    }
    const rect = scroller?.getBoundingClientRect();
    const top = scroller ? Math.max(0, rect.top + scroller.clientTop) : 0;
    const bottom = scroller ? Math.min(window.innerHeight, rect.top + scroller.clientTop + scroller.clientHeight) : window.innerHeight;
    const position = scroller ? scroller.scrollTop : (page?.scrollTop ?? window.scrollY ?? 0);
    const maximum = Math.max(0, scroller ? scroller.scrollHeight - scroller.clientHeight : (page?.scrollHeight || 0) - window.innerHeight);
    return {target:scroller || window, position, maximum, top, bottom,
      diagnostic:{target:scroller ? `element:${scroller.tagName}` : `document:${page?.tagName || 'viewport'}`,
        scrollTop:Math.round(position),maxScroll:Math.round(maximum),viewportTop:Math.round(top),viewportBottom:Math.round(bottom),
        gridTop:Math.round(root?.getBoundingClientRect().top ?? 0),gridBottom:Math.round(root?.getBoundingClientRect().bottom ?? 0),
        visibility:document.visibilityState}};
  }
  const tileSelector='[data-testid="commerce-tile"], [data-testid="offer"], [data-testid="in-store-offer-tile"]';
  const tiles = () => [...(grid()?.querySelectorAll(tileSelector) || [])].filter(visible);
  const allTiles = () => [...document.querySelectorAll(tileSelector)].filter(visible);
  const offerId = el => (el.id || '').replace(/^carousel_\d+_|^(?:in-store-)?offer-/, '');
  const merchantName = el => norm((el.querySelector('.titleTagVariant2Container') || el.querySelector('.offerMerchantName') || el.querySelector('.inStoreOfferTileName'))?.textContent);
  const headings = () => [...document.querySelectorAll('h1,h2,[role="heading"]')].filter(visible).map(el => norm(el.textContent));
  const isAdded = el => /\bSuccess\s+Added\b|\bAdded to card\b/i.test(el.getAttribute('aria-label') || '') || !!el.querySelector('[data-testid="offer-tile-alert-container-success"], [data-testid="offer-accent-checkmark"], [data-testid="in-store-offer-tile-accent-checkmark"]');
  const available = el => visible(el) && !isAdded(el) && (/\bAdd offer\b/i.test(el.getAttribute('aria-label') || '') || !!el.querySelector('[data-testid="commerce-tile-button"]')) && el.getAttribute('aria-disabled') !== 'true';
  const signature = () => tiles().map(el => el.id + ':' + el.getAttribute('aria-label')).join('|');
  function emptyOffers() {
    if (allTiles().length) return false;
    const noOffers = document.querySelector('.offerHubCarouselGridSection .no-offers-section');
    if (visible(noOffers) &&
        norm(noOffers.querySelector('.no-offers-section__title h2')?.textContent) === 'Your offers are on the way' &&
        noOffers.querySelector('[data-testid="no-offers-content-heading"]')) return true;
    const scope = document.querySelector('.offerHubPageTemplateContainer') || document.querySelector('main');
    if (!scope || scope.querySelector('[aria-busy="true"], [role="progressbar"]')) return false;
    return [...scope.querySelectorAll('h1,h2,h3,p,[role="heading"],[role="status"],[data-testid*="empty"],[class*="empty"],[class*="Empty"]')]
      .filter(visible).some(el => /\bno (?:available |new )?offers(?:\b)|\b(?:don['’]t|do not) have any (?:available )?offers\b/i.test(norm(el.textContent)));
  }
  // Account selection stays usable even when this account has no offers grid.
  const homeReady = () => visible(picker()) && location.hash.split('?')[0] === '#/dashboard/merchantOffers/offer-hub';
  const stopped = () => { if (run.stop) throw new Error('Stopped by you.'); };
  let lastBeat = 0;
  async function beat(description, force = false, skipSession = false) {
    stopped();
    if(!skipSession)await sessionGuard?.ensure();
    stopped();
    if (!force && Date.now() - lastBeat < 1500) return;
    stopped();
    lastBeat = Date.now();
    const rendered=allTiles();
    const snapshot = {route:location.hash.split('?')[0], picker:visible(picker()), pickerLayout:picker()?.getAttribute('data-testid') || null, accountSheet:visible(accountSheet()),
      pickerState:{...pickerRecovery,expanded:picker()?.getAttribute('aria-expanded') || null,visibleOptions:options().filter(visible).length},
      grid:visible(grid()), loaded:tiles().length, pending:rendered.filter(available).length, renderedTiles:rendered.length, expected:expectedCount(), empty:emptyOffers(), accounts:discovery, session:sessionGuard?.snapshot(),
      layout:{view:category()?'all-category':'home',resultCount:resultCount(),filters:filterInputs().filter(el=>el.checked).map(el=>el.getAttribute('data-testid')),
        virtual:!!grid()?.querySelector('.carouselExploreMoreVirtualSpacer'),
        scroll:grid()?.querySelector('.carouselExploreMoreVirtualSpacer')?gridScroll().diagnostic:null,
        tileTypes:Object.fromEntries(['commerce-tile','offer','in-store-offer-tile'].map(type=>[type,rendered.filter(el=>el.getAttribute('data-testid')===type).length])),
        renderedRows:[...(grid()?.querySelectorAll('.carouselExploreMoreVirtualRow[data-index]') || [])].map(el=>el.getAttribute('data-index'))}
    };
    const reply = await chrome.runtime.sendMessage({type:'HEARTBEAT',runId,attemptId,message:description,snapshot});
    if (!reply?.ok || !reply.value?.accepted) {run.stop=true;stopped();}
  }
  async function waitFor(test, description, timeout = 25000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      stopped();
      await beat(`Waiting for ${description}`);
      if (test()) return;
      await sleep(250);
    }
    throw new Error(`Timed out waiting for ${description}.`);
  }
  async function click(el, description, scroll = true, validate = null) {
    stopped();
    if (!visible(el) || el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true') throw new Error(`Control unavailable: ${description || 'unnamed control'}.`);
    if(scroll)el.scrollIntoView({ block: 'center' });
    stopped();
    if (!el.isConnected) throw new Error(`Control changed before clicking: ${description || 'unnamed control'}.`);
    await beat(description, true);
    stopped();
    if(!el.isConnected || !visible(el))throw new Error(`Control changed before clicking: ${description || 'unnamed control'}.`);
    validate?.();
    el.click();
  }
  function options() {
    const sheet=accountSheet();
    if(visible(sheet)) {
      const list=sheet.querySelector('[role="listbox"][aria-label="account-list"]');
      return list?[...list.querySelectorAll('[role="option"]')]:[];
    }
    const list = document.getElementById(picker()?.getAttribute('aria-controls'));
    if (!list || list.getAttribute('aria-labelledby') !== 'select-credit-card-account-label') return [];
    return [...list.querySelectorAll('[role="option"]')];
  }
  async function openPicker() {
    // The home button can mount before Chase finishes its route transition.
    // That transition may discard a click or close the newly opened sheet.
    const end=Date.now()+25000;
    let previous='',previousButton=null,stableSince=Date.now(),lastClick=0;
    pickerRecovery={attempts:0,state:'settling'};
    while(Date.now()<end) {
      stopped();await beat('Waiting for card options');
      if(location.hash.split('?')[0]!=='#/dashboard/merchantOffers/offer-hub')throw new Error('Chase left Offers home while opening the account selector.');
      const button=picker(),items=options().filter(visible),opened=pickerOpen();
      const disabled=!button || button.matches(':disabled') || button.getAttribute('aria-disabled')==='true';
      const state=location.hash+'|'+selected()+'|'+opened+'|'+disabled+'|'+items.map(el=>optionKey(el)+':'+el.getAttribute('aria-selected')).join(',');
      if(state!==previous || button!==previousButton){previous=state;previousButton=button;stableSince=Date.now();}
      if(homeReady() && opened && items.length && Date.now()-stableSince>=500) {
        pickerRecovery.state='ready';return;
      }
      if(!opened && !items.length && pickerRecovery.attempts>=3 && Date.now()-lastClick>=3000 && Date.now()-stableSince>=750)break;
      // Never toggle a sheet which is already opening or has visible options.
      // Retry only a closed, stable, enabled picker, with fresh authorization.
      if(homeReady() && !opened && !items.length && !disabled && Date.now()-stableSince>=750 && Date.now()-lastClick>=1500 && pickerRecovery.attempts<3) {
        button.scrollIntoView({block:'center'});
        const route=location.hash;
        await beat(pickerRecovery.attempts?'Retry opening Chase account selector':'open card selector',true);
        stopped();
        if(button!==picker() || !button.isConnected || !visible(button) || route!==location.hash || pickerOpen() || options().some(visible))continue;
        if(button.matches(':disabled') || button.getAttribute('aria-disabled')==='true')continue;
        pickerRecovery.attempts++;pickerRecovery.state='opening';lastClick=Date.now();
        button.click();
      }
      await sleep(250);
    }
    pickerRecovery.state='unavailable';
    await beat('Chase account selector did not become ready',true);
    throw new Error(`Chase account selector did not open after ${pickerRecovery.attempts} attempts. Check the Chase tab, then press Start to continue. Copy the debug log if this repeats.`);
  }
  async function closePicker() {
    const sheet=accountSheet();
    const close=visible(sheet)?sheet.querySelector('button[aria-label="Select here to close."]'):picker();
    if(!close)throw new Error('Account selector close control changed. Copy the debug log.');
    await click(close,'close account selector');
    await waitFor(()=>!pickerOpen() && homeReady(),'selected account page');
  }
  async function selectAccount(account) {
    const previousGrid = grid();
    const previousSignature = signature();
    const previousRoute = accountRoute();
    const previousEmpty = emptyOffers();
    await openPicker();
    const previousKey = optionKey(options().find(el => el.getAttribute('aria-selected') === 'true') || {getAttribute:()=>null});
    const matches = options().filter(el => optionKey(el) === account.key);
    if (matches.length !== 1) throw new Error(`Account selector changed: ${account.name}`);
    await click(matches[0], `select ${account.name}`);
    await waitFor(() => !pickerOpen() && homeReady() &&
      (previousKey === account.key || grid() !== previousGrid || signature() !== previousSignature || accountRoute() !== previousRoute || emptyOffers() !== previousEmpty),
      'selected account offers to refresh');
    let last = '';
    let stableSince = Date.now();
    await waitFor(() => {
      if (!homeReady()) return false;
      const current = accountRoute() + '|' + signature() + '|' + emptyOffers();
      if (current !== last) { last = current; stableSince = Date.now(); }
      const settleMs = visible(grid()) || emptyOffers() ? 2000 : 8000;
      return Date.now() - stableSince >= settleMs;
    }, 'account offers to settle (up to 8 seconds with no grid)');
    // Verify selection by option identity, including accounts with identical names.
    await openPicker();
    const selectedOption = options().find(el => optionKey(el) === account.key);
    if (selectedOption?.getAttribute('aria-selected') !== 'true') throw new Error(`Chase did not select ${account.name}.`);
    await closePicker();
  }
  function expectedCount() {
    if (category()) return resultCount();
    if (emptyOffers()) return 0;
    // The home grid announces "1 of 112", even without a results heading.
    // Virtual grids also contain recommendation/local carousels, whose own
    // denominators (20 or 5) are not the grid's overall total.
    const counts = new Set(tiles().filter(el=>!el.closest?.('[role="list"], [data-testid="location-based-offers-carousel"]')).map(el =>
      (el.getAttribute('aria-label') || '').match(/^\d[\d,]* of (\d[\d,]*)\b/i)
    ).filter(Boolean).map(m => Number(m[1].replaceAll(',', ''))));
    return counts.size === 1 ? [...counts][0] : null;
  }
  async function navigateToOffers() {
    const destination = new URL('https://secure.chase.com/web/auth/dashboard#/dashboard/merchantOffers/offer-hub');
    if (location.origin !== destination.origin || location.pathname !== destination.pathname) {
      console.warn('Opening Chase Offers. This requires a full page load from your current page; paste this script again after it loads.');
      location.assign(destination.href);
      return false;
    }
    if (homeReady()) return true;
    if (location.hash.split('?')[0] !== destination.hash) {
      console.log('Navigating to Chase Offers home...');
      // Keep the current account while leaving All/details. A generic home
      // route can briefly render, then redirect to the login's default card.
      const account=accountRoute();
      location.hash = destination.hash+(account?'?'+new URLSearchParams({accountId:account}):'');
    }
    // Chase can normalize the route after navigation. The home selector also
    // exists for accounts with an explicit no-offers state.
    await waitFor(homeReady, 'Chase Offers home and account selector', 90000);
    console.log('Offers home ready:', tiles().length, 'loaded offers');
    return true;
  }
  const collectedByAccount = new Map();
  async function processAccount(account, row) {
    await navigateToOffers();
    await selectAccount(account);
    if (emptyOffers()) {
      Object.assign(row,{active:0,loaded:0,expected:0,status:'No offers available',phase:collectionStage==='activate' && full?'added':'complete'});
      message=`${account.name}: no offers available`;
      await publish();return;
    }
    const selectedRoute=accountRoute();
    if(!selectedRoute)throw new Error('The selected Chase account has no identifier. Copy the debug log.');
    const filtered=collectionStage==='activate';
    const query=new URLSearchParams({accountId:selectedRoute,offerCategoryName:'ALL'});
    const destination=categoryPath+'?'+query;
    const seen=new Set(),confirmed=new Set(),attempted=new Set();
    const detailSeen=collectedByAccount.get(selectedRoute) || new Set();
    collectedByAccount.set(selectedRoute,detailSeen);
    let addedThisPass=0,refreshedAt=-1,scrollMoves=0,scrollStalls=0;
    Object.assign(row,{scanMethod:'all-category',scope:full?'all':'new',filter:filtered?'Not added':'All',
      expected:null,loaded:0,active:0,detailsInspected:filtered?0:detailSeen.size,remaining:null,coverageIssues:[]});
    function checkAccount() {
      stopped();
      if(accountRoute()!==selectedRoute)throw new Error('Selected Chase account changed. Stopped before processing another offer.');
    }
    function checkPage() {
      checkAccount();
      const params=new URLSearchParams(location.hash.split('?')[1] || '');
      if(location.hash.split('?')[0]!==categoryPath || params.get('offerCategoryName')!=='ALL')throw new Error('The All offers page changed unexpectedly.');
      const error=byTest('error-banner');
      if(visible(error))throw new Error('Chase reports a problem loading offers. Check the Chase tab and copy the debug log.');
    }
    const onlyDesiredFilters=()=>filterInputs().length>0 && filterInputs().every(el=>el.checked===(filtered && el.getAttribute('data-testid')==='Not added'));
    const busy=()=>[...document.querySelectorAll('.filterAndGridSectionContainer [aria-busy="true"], .filterAndGridSectionContainer [role="progressbar"]')].some(visible);
    const knownZero=()=>resultCount()===0 && tiles().length===0 && visible(byTest('no-offers-title-text')) && /couldn.t find a match/i.test(norm(byTest('no-offers-title-text').textContent));
    async function settle() {
      let previous='',since=Date.now();
      await waitFor(()=>{
        checkPage();
        if(!onlyDesiredFilters())throw new Error('Chase offer filters changed during processing.');
        if(busy() || !visible(category())){since=Date.now();return false;}
        const count=resultCount();
        const current=count+'|'+signature();
        if(current!==previous){previous=current;since=Date.now();return false;}
        return count!==null && (count>0?tiles().length>0:knownZero()) && Date.now()-since>=500;
      },'All offers results to settle');
    }
    async function prepareFilters() {
      await waitFor(()=>{
        checkPage();return visible(category()) && visible(byTest('Not added')) && filterInputs().length>0;
      },'All offers filters');
      // Reacquire each control because changing a filter can replace the DOM.
      for(let changes=0;!onlyDesiredFilters();changes++) {
        checkPage();
        if(changes>=20)throw new Error('Chase offer filters did not settle.');
        const input=filterInputs().find(el=>el.checked && !(filtered && el.getAttribute('data-testid')==='Not added')) || byTest('Not added');
        const id=input?.getAttribute('data-testid'),desired=filtered && id==='Not added';
        await click(input,`${desired?'Select':'Clear'} Chase filter: ${id}`,false,checkPage);
        await waitFor(()=>{checkPage();return byTest(id)?.checked===desired;},'Chase filter selection');
      }
      await settle();
    }
    async function store(elements, detail=null) {
      if(!globalThis.OfferCatalog)throw new Error('Offer catalog unavailable. Reload the extension before running.');
      checkAccount();
      const reply=await chrome.runtime.sendMessage({type:'CATALOG',runId,attemptId,accountIdentity:selectedRoute,accountLabel:account.name,
        records:detail?[detail.record]:elements.map(OfferCatalog.tile),diagnostic:detail?.diagnostic});
      if(!reply?.ok || !reply.value?.accepted){run.stop=true;stopped();}
    }
    function record() {
      checkPage();
      if(!onlyDesiredFilters())throw new Error('Chase offer filters changed during processing.');
      const current=tiles(),count=resultCount();
      for(const tile of current){const id=offerId(tile);if(!id)throw new Error('An offer has no identifier.');seen.add(id);if(isAdded(tile))confirmed.add(id);}
      row.loaded=seen.size;
      row.active=confirmed.size;
      row.remaining=filtered?count:null;
      row.expected=filtered?Math.max(row.expected || 0,addedThisPass+(count || 0),seen.size):count;
      if(filtered && row.pendingInitial===undefined)row.pendingInitial=count;
      row.detailsInspected=filtered?addedThisPass:[...seen].filter(id=>detailSeen.has(id)).length;
      row.categoryResults=count;row.categoryLoaded=new Set(current.map(offerId)).size;
      row.detailsSkipped=full?0:null;
      return current;
    }
    async function readOffer(tile) {
      checkPage();
      if(!onlyDesiredFilters())throw new Error('Chase offer filters changed before activation.');
      const id=offerId(tile),merchant=merchantName(tile),adding=available(tile);
      if(!id || !merchant)throw new Error('Offer markup changed.');
      if(adding && attempted.has(id))throw new Error(`${merchant} still appears unadded after confirmation.`);
      if(!adding && !isAdded(tile))throw new Error(`${merchant} has an unknown offer status.`);
      if(adding)attempted.add(id);
      const base=OfferCatalog.tile(tile);
      await click(tile,`${adding?'activate':'Read offer details:'} ${merchant}`,false,()=>{
        checkPage();if(!onlyDesiredFilters())throw new Error('Chase offer filters changed before clicking the offer.');
      });
      await waitFor(()=>{
        checkAccount();
        const path=location.hash.split('?')[0],text=headings();
        return path.startsWith('#/dashboard/merchantOffers/offer-activated/') && decodeURIComponent(path.split('/').at(-1))===id &&
          text.includes(merchant) && text.includes('Success') && text.includes('Added to card');
      },`${merchant} success confirmation`);
      confirmed.add(id);
      if(adding){row.added++;addedThisPass++;}
      let detail;
      if(full){
        let previous='',since=Date.now();
        await waitFor(()=>{checkAccount();detail=OfferCatalog.detail({...base,activated:true});const current=JSON.stringify([detail.record.rawTerms,detail.record.domains]);
          if(current!==previous){previous=current;since=Date.now();return false;}return Date.now()-since>=250;},'offer details to settle');
      } else detail=OfferCatalog.detail({...base,activated:true});
      await store([],detail);detailSeen.add(id);
      row.detailsInspected=filtered?addedThisPass:[...seen].filter(value=>detailSeen.has(value)).length;
      row.active=confirmed.size;message=`${adding?'Added':'Saved'} ${merchant}`;await publish();
      await beat('Returning to All offers',true);checkAccount();
      history.back();
      await waitFor(()=>{checkAccount();return location.hash.split('?')[0]===categoryPath && visible(category());},'All offers after confirmation');
      await prepareFilters();
      scrollStalls=0;
    }
    async function revealMore() {
      // Fully rendered lists require no scrolling, including offscreen tiles.
      if(row.categoryLoaded===resultCount())return false;
      if(scrollMoves>=500 || scrollStalls>=3)return false;
      const before=signature(),scroll=gridScroll();
      await beat('Loading more All offers results',true);checkPage();
      scroll.target.scrollTo({top:Math.min(scroll.maximum,scroll.position+Math.max(100,(scroll.bottom-scroll.top)*0.8)),behavior:'instant'});
      scrollMoves++;await sleep(500);checkPage();
      const after=gridScroll();
      scrollStalls=signature()===before && Math.abs(after.position-scroll.position)<2?scrollStalls+1:0;
      row.categoryScroll={moves:scrollMoves,stalls:scrollStalls,...after.diagnostic};
      return true;
    }
    await beat('Opening All offers for the selected account',true);checkAccount();
    location.hash=destination;
    await prepareFilters();
    message=`${account.name}: ${filtered?'checking Not added':'reading all offers'}`;
    let finished=false;
    for(let passes=0;passes<1500;passes++) {
      const current=record();await publish();
      if(!filtered)await store(current);
      const pending=current.find(el=>available(el) && !attempted.has(offerId(el)));
      if(pending){if(row.added>=500)throw new Error('Stopped at the 500-offer limit; remaining offers unverified.');await readOffer(pending);continue;}
      const unread=!filtered && current.find(el=>isAdded(el) && !detailSeen.has(offerId(el)));
      if(unread){await readOffer(unread);continue;}
      if(filtered && knownZero()) {
        // A second settled zero avoids treating the transient empty render as completion.
        await sleep(750);await settle();record();
        if(knownZero()){finished=true;break;}
        continue;
      }
      if(!filtered && seen.size===resultCount() && confirmed.size===seen.size && [...seen].every(id=>detailSeen.has(id))) {
        await sleep(500);await settle();record();
        if(seen.size===resultCount() && confirmed.size===seen.size && [...seen].every(id=>detailSeen.has(id))){finished=true;break;}
        continue;
      }
      if(await revealMore())continue;
      // Some returns retain stale Added tiles in the Not added view. Refresh
      // the filter once per confirmed addition; never activate the same ID twice.
      if(filtered && refreshedAt!==addedThisPass) {
        refreshedAt=addedThisPass;
        await click(byTest('Not added'),'Refresh Not added results',false,checkPage);
        await waitFor(()=>{checkPage();return byTest('Not added')?.checked===false;},'Not added filter reset');
        await prepareFilters();scrollStalls=0;continue;
      }
      throw new Error(`All offers coverage incomplete: ${row.categoryLoaded} loaded, ${resultCount() ?? 'unknown'} results${filtered?' still in Not added':''}. Copy the debug log.`);
    }
    if(!finished)throw new Error('All offers scan limit reached; coverage unverified.');
    if(filtered)row.expected=addedThisPass;
    row.detailsPending=filtered?0:[...seen].filter(id=>!detailSeen.has(id)).length;
    row.status=filtered?'New offers added; existing offers skipped':'All counted offers have added confirmations';
    row.phase=filtered && full?'added':'complete';
    message=filtered?`${account.name}: no unadded offers remain`:`${account.name}: ${row.active} offers active`;
    await publish();
  }

  try {
    if(!globalThis.ChaseSession)throw new Error('Session handler unavailable. Reload the extension and Chase tab, then press Start.');
    sessionGuard=ChaseSession.create({
      isActive:()=>run.running && !run.stop,
      authorize:async()=>{await beat('Keeping Chase signed in for the active run',true,true);return !run.stop;},
      onSuccess:()=>beat('Chase session continued; resuming offers',true,true),
      sleep
    });
    if (location.protocol !== 'https:' || !/(^|\.)chase\.com$/i.test(location.hostname)) throw new Error('Run only on Chase.');
    if (!await navigateToOffers()) return;
    let startupSignature = '';
    let stableSince = Date.now();
    await waitFor(() => {
      const current = location.href + '|' + selected() + '|' + signature();
      if (!homeReady() || current !== startupSignature) {
        startupSignature = current; stableSince = Date.now(); return false;
      }
      return Date.now() - stableSince >= 3000;
    }, 'Offers home to settle after redirects', 90000);
    const ready = await chrome.runtime.sendMessage({type:'READY', runId, attemptId});
    if (!ready?.ok || !ready.value?.accepted) { run.stop = true; throw new Error('Startup canceled or page changed.'); }
    await openPicker();
    discovery = options().map((el, index) => ({
      key:optionKey(el), name:norm(el.textContent) || `Account ${index + 1}`,
      enabled:el.getAttribute('aria-disabled') !== 'true' && !el.matches(':disabled')
    }));
    await beat('Inspecting account selector', true);
    const accounts = discovery.filter(account => account.enabled);
    if (!accounts.length) throw new Error('No enabled accounts in the selector.');
    if (accounts.some(account => !account.key) || new Set(accounts.map(account => account.key)).size !== accounts.length) {
      throw new Error('Account dropdown identifiers are missing or duplicated. Copy the debug log.');
    }
    message = `Found ${accounts.length} accounts`;
    await publish();
    for (const stage of (full?['activate','details']:['activate'])) {
      collectionStage=stage;
      for (const account of accounts) {
        const name=account.name;
        let row=run.results.find(item=>item.accountOptionKey===account.key);
        if(stage==='details' && row && !globalThis.OfferCatalog) {row.phase='complete';await publish();continue;}
        if(!row){row={accountOptionKey:account.key,card:name,added:0,active:null,loaded:null,expected:null,status:'Running',phase:'running'};run.results.push(row);}
        row.phase='running';
        message=stage==='activate'?`Adding offers: ${name}`:`Available offers added. Collecting missing details: ${name}`;
        await publish();
        try {await processAccount(account,row);}
        catch(error){row.phase='stopped';row.status=error.message;throw error;}
      }
    }
    terminal = run.results.every(row => ['All counted offers have added confirmations','No offers available','New offers added; existing offers skipped'].includes(row.status)) ? 'complete' : 'attention';
    message = terminal === 'complete' ? `${run.results.reduce((total, row) => total + (full?row.active || 0:row.added || 0), 0)} offers ${full?'active':'added'} over ${run.results.length} accounts` : `Finished checking ${run.results.length} accounts; ${run.results.filter(row=>row.status!=='All counted offers have added confirmations' && row.status!=='No offers available' && row.status!=='New offers added; existing offers skipped').length} could not be fully verified. Copy the debug log for details.`;
  } catch (error) {
    terminal = run.stop ? 'stopped' : 'error';
    message = error.message;
  } finally {
    run.running = false;
    chrome.runtime.onMessage.removeListener(stopListener);
    await chrome.runtime.sendMessage({type:'FINISH', runId, attemptId, phase:terminal, message, results:run.results, session:sessionGuard?.snapshot()}).catch(() => {});
  }
})();
