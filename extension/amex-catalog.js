// List layout observed in the supplied Amex HTML. Activation requires separate confirmation.
(() => {
  const text=el=>(el?.textContent || '').replace(/\s+/g,' ').trim();
  function row(el) {
    const merchant=text(el.querySelector('h3'));
    const lines=[...el.querySelectorAll('[data-testid="overflowTextContainer"]')].map(text).filter(Boolean);
    const headline=lines.find(line=>line!==merchant) || '';
    const expiry=text(el).match(/Expires\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
    let expirationDate=null;
    if(expiry) {
      const year=expiry[3].length===2?'20'+expiry[3]:expiry[3];
      const value=`${year}-${expiry[1].padStart(2,'0')}-${expiry[2].padStart(2,'0')}`;
      const date=new Date(value+'T12:00:00Z');
      if(!Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10)===value) expirationDate=value;
    }
    const add=el.querySelector('[data-testid="merchantOfferListAddButton"]');
    return {issuer:'amex',merchant,headline,expirationDate,canAdd:!!add && !add.matches(':disabled') && add.getAttribute('aria-disabled')!=='true',activationStatus:add?'available':'unknown'};
  }
  function detail(base,modal) {
    const rawTerms=[...modal.querySelectorAll('[data-testid="infoSection"],[data-testid="terms"]')].map(text).join('\n').slice(0,20000);
    const link=modal.querySelector('[data-testid="merchantLink"]');
    const href=link?.getAttribute('href') || '';
    const destination=OfferCatalog.domain(href.replace(/^http:/,'https:'));
    const domains=destination?[destination.domain]:[];
    return {...base,activated:true,activationStatus:'added',summary:base.headline,rawTerms,domains,merchantUrls:destination?[destination.url]:[],domainEvidence:destination?[{...destination,source:'amex-merchant-link',evidence:destination.url}]:[],domainStatus:domains.length?'found':'unresolved',detailStatus:rawTerms?'partial':'needs-inspection',summaryComplete:false,detailCheckedAt:new Date().toISOString(),lastSeenAt:new Date().toISOString()};
  }
  globalThis.AmexCatalog={row,detail};
})();
