// Deterministic first-pass extraction. Unknown values stay null.
(() => {
  const clean = value => (value || '').replace(/\s+/g,' ').trim();
  const text = el => clean(el?.textContent);
  function reward(headline) {
    const percent = headline.match(/(\d+(?:\.\d+)?)\s*%/);
    const dollars = headline.match(/\$\s*([\d,]+(?:\.\d+)?)/);
    return percent ? {kind:'percent',value:Number(percent[1])} : dollars ? {kind:'cash',value:Number(dollars[1].replaceAll(',','')),currency:'USD'} : null;
  }
  function constraints(terms) {
    // Preserve complete matching sentences instead of inventing structured limits.
    return [...new Set(terms.split(/(?<=[.!?])\s+|\n+/).map(clean).filter(s => /\b(minimum|maximum|at least|up to|spend|per statement|per purchase|one.time|online only|in.store only|new customers|subscription|exclud|expire|valid through)\b/i.test(s)))].slice(0,8);
  }
  function domain(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || /(^|\.)(chase\.com|chasecdn\.com|jpmorgan\.com|cardlytics\.com|americanexpress\.com|aexp-static\.com)$/.test(url.hostname) || /(^|\.)(click|track|tracking|redirect)\./i.test(url.hostname)) return null;
      return {domain:url.hostname.toLowerCase().replace(/^www\./,''),url:url.origin+url.pathname};
    } catch {return null;}
  }
  function domainsFromTerms(terms) {
    const found=[];
    // Require an explicit website context; do not treat arbitrary dotted text as a merchant.
    const pattern=/(?:https?:\/\/|\bwww\.|\bwebsite\s+|\blearn more at\s+|\bschedule (?:on|at)\s+|\bcheck\s+|\bvisit\s+|\bonline\s+(?:only\s+)?at\s+)((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63})(?:\/[^\s<>"']*)?/gi;
    for (const match of terms.matchAll(pattern)) {
      const context=terms.slice(Math.max(0,match.index-180),match.index).split(/[.!?]\s+|\n/).pop();
      if(/not valid|exclud|not eligible|except/i.test(context)) continue;
      const destination=domain('https://'+match[1]);
      if(destination) found.push({...destination,source:'terms',evidence:match[0].slice(0,240)});
    }
    return found;
  }
  function destination(value) {
    const direct=domain(value);
    if(direct) return {...direct,source:'link',evidence:direct.url};
    try {
      const link=new URL(value);
      // Decode explicit redirect targets locally; never request the tracking URL.
      if(link.protocol!=='https:' || !/(^|\.)cardlytics\.com$/i.test(link.hostname)) return null;
      for(const key of ['url','target','destination','redirect_url','redirect_uri']) {
        const target=domain(link.searchParams.get(key));
        if(target) return {...target,source:'embedded-target',evidence:target.url};
      }
    } catch {}
    return null;
  }
  function reprocess(record) {
    const evidence=[...(record.domainEvidence || []).filter(x=>domain(x.url)),...domainsFromTerms(record.rawTerms || '')];
    const unique=[...new Map(evidence.map(x=>[x.domain+':'+x.source,x])).values()];
    return {...record,domains:[...new Set(unique.map(x=>x.domain))],domainEvidence:unique,
      domainStatus:unique.length?'found':'unresolved',domainParserVersion:3};
  }
  function tile(el) {
    const headline=text(el.querySelector('.subtitleTagVariant2Container') || el.querySelector('[data-testid="offer-headline"]') || el.querySelector('[data-testid="in-store-offer-tile-headline"]'));
    return {
      offerId:(el.id || '').replace(/^carousel_\d+_|^(?:in-store-)?offer-/,''),
      merchant:text(el.querySelector('.titleTagVariant2Container') || el.querySelector('.offerMerchantName') || el.querySelector('.inStoreOfferTileName')),
      headline, summary:headline, reward:reward(headline),
      expirationText:text(el.querySelector('[data-testid="days-left-banner"]')) || null,
      activated:/\bSuccess\s+Added\b|\bAdded to card\b/i.test(el.getAttribute('aria-label') || '') || !!el.querySelector('[data-testid="offer-tile-alert-container-success"], [data-testid="offer-accent-checkmark"], [data-testid="in-store-offer-tile-accent-checkmark"]'),
      domains:[], detailStatus:'not-inspected', lastSeenAt:new Date().toISOString()
    };
  }
  function detail(base) {
    const scope=document.querySelector('.offerDetailsPageTemplateContainer, .offerDetailsContainer, [data-testid="offer-details"]') || document.querySelector('#app-container') || document.querySelector('main');
    const candidates=scope?[...scope.querySelectorAll('p,[class*="terms"],[class*="Terms"],[class*="description"],[class*="Description"],mds-text')]:[];
    const visibleCandidates=candidates.filter(el=>el.getClientRects().length);
    const leaves=visibleCandidates.filter(el=>!visibleCandidates.some(other=>other!==el && el.contains?.(other)));
    const parts=[...new Set(leaves.map(text).filter(Boolean))];
    const rawTerms=parts.join('\n').slice(0,16000);
    const limits=constraints(rawTerms);
    const button=document.querySelector('[data-testid="go-to-merchant-site-button"]');
    const links=[...(button?[button,...button.querySelectorAll('a[href]')]:[]),...(scope?[...scope.querySelectorAll('a[href]')]:[])];
    const destinations=links.flatMap(el=>['href','data-url','data-href','data-destination','data-redirect-url'].map(key=>destination(el.getAttribute(key))).filter(Boolean));
    destinations.push(...domainsFromTerms(rawTerms));
    const domainEvidence=[...new Map(destinations.map(d=>[d.domain+':'+d.source,d])).values()];
    const domainStatus=destinations.length?'found':'unresolved';
    const explicitDate=scope?.querySelector('time[datetime]')?.getAttribute('datetime') || null;
    const summary=base.headline + (limits.length ? ' · '+limits[0] : '');
    return {
      record:{...base,summary,rawTerms,constraintSentences:limits,domains:[...new Set(destinations.map(d=>d.domain))],merchantUrls:[...new Set(destinations.filter(d=>d.source==='link').map(d=>d.url))],domainStatus,domainEvidence,extractorVersion:2,domainParserVersion:3,domainProbeVersion:1,expirationDate:explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate)?explicitDate:null,detailStatus:rawTerms?'partial':'needs-inspection',summaryComplete:false,detailCheckedAt:new Date().toISOString()},
      diagnostic:{merchant:base.merchant,offerId:base.offerId,scopeFound:!!scope,domainStatus,domainEvidence,termCandidates:parts.slice(0,5).map(s=>s.slice(0,600)),merchantControl:button?{tag:button.tagName,attributes:[...button.attributes].map(a=>a.name),destinationFound:links.some(el=>['href','data-url','data-href'].some(key=>!!destination(el.getAttribute(key))))}:null,linkDiagnostics:links.slice(0,12).map(el=>{
        const value=el.getAttribute('href') || el.getAttribute('data-url') || el.getAttribute('data-href');
        try {const url=new URL(value);return {host:url.hostname,parameterNames:[...url.searchParams.keys()],resolved:!!destination(value)};} catch {return {tag:el.tagName,hasDestination:false};}
      }),missing:[...(!rawTerms?['terms']:[]),...(!destinations.length?['domain']:[])]}
    };
  }
  globalThis.OfferCatalog={tile,detail,reward,constraints,domain,domainsFromTerms,destination,reprocess};
})();
