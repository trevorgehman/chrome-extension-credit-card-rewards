// Pure local matching. Never infer a registrable domain or upload browsing URLs.
(() => {
  function expiration(record) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(record.expirationDate || '')) {const date=new Date(record.expirationDate+'T12:00:00Z');if(!Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10)===record.expirationDate)return record.expirationDate;}
    const match=(record.rawTerms || '').match(/Offer expires\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\b/i);
    if(!match) return null;
    const [,month,day,year]=match;
    const value=`${year}-${month.padStart(2,'0')}-${day.padStart(2,'0')}`;
    const date=new Date(value+'T12:00:00Z');
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10)===value?value:null;
  }
  function match(url, catalog, now=new Date()) {
    let host;
    try {const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)) return {host:null,offers:[]};host=parsed.hostname.toLowerCase().replace(/^www\./,'');} catch {return {host:null,offers:[]};}
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
    const offers=Object.values(catalog?.offers || {}).filter(record=>{
      if(record.activated!==true) return false;
      const expires=expiration(record);
      if(expires && expires<today) return false;
      const linked=catalog.merchantDomains?.[(record.merchant || '').trim().toLowerCase()]?.domains || [];
      return [...(record.domains || []),...linked].some(value=>{
        const domain=String(value).toLowerCase().replace(/^www\./,'');
        return domain.includes('.') && !/[\s/:]/.test(domain) && (host===domain || host.endsWith('.'+domain));
      });
    }).map(record=>({issuer:record.issuer || 'chase',offerId:record.offerId,merchant:record.merchant,headline:record.headline,summary:record.summary,accountLabel:record.accountLabel,expirationDate:expiration(record),rawTerms:record.rawTerms || '',lastSeenAt:record.lastSeenAt}));
    return {host,offers};
  }
  globalThis.SiteOffers={match,expiration};
})();
