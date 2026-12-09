// Pure presentation helpers. Product names affect decoration only, never collection.
(() => {
  const issuer = record => record.issuer === 'amex' ? 'amex' : 'chase';
  function cardDisplay(label='') {
    const match=label.match(/(?:ending(?:\s+in)?|[.…*•]{2,}|\(\s*)(?:\s*)(\d{4,5})\b/i);
    return {name:label.replace(/\s*\([^)]*[.…*•\d][^)]*\)\s*$/,'').replace(/\s*(?:ending(?:\s+in)?|[.…*•]{2,})\s*\d{4,5}.*$/i,'').trim() || 'Card account',number:match?`•••• ${match[1]}`:'Number unavailable'};
  }
  function palette(label,brand) {
    const name=String(label).toLowerCase();
    if(brand==='amex') {
      if(/reserve/.test(name) && /delta|skymiles/.test(name)) return ['#503865','#80689b'];
      if(/platinum/.test(name)) return ['#515c68','#aeb8c2'];
      if(/gold/.test(name)) return ['#876438','#c29c63'];
      if(/hilton/.test(name)) return /aspire/.test(name)?['#192d54','#3a598b']:['#22527c','#6396be'];
      return ['#006fcf','#15599b'];
    }
    if(/sapphire.*reserve/.test(name)) return ['#182a41','#4c6076'];
    if(/sapphire/.test(name)) return ['#123e73','#3065a5'];
    if(/ink/.test(name)) return /unlimited/.test(name)?['#273840','#63747c']:['#123957','#426880'];
    if(/freedom/.test(name)) return ['#126792','#58a1c5'];
    return ['#0757a3','#3484c5'];
  }
  function records(catalog={}) {
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    return Object.entries(catalog.offers || {}).filter(([,r])=>r.activated===true).map(([key,r])=>{
      const expiry=SiteOffers.expiration(r),brand=issuer(r),card=cardDisplay(r.accountLabel);
      const domains=[...new Set([...(r.domains||[]),...(catalog.merchantDomains?.[(r.merchant||'').trim().toLowerCase()]?.domains||[])])].join(', ');
      const result={...r,key,issuer:brand,accountKey:r.accountKey || `${brand}:${r.accountLabel}`,cardName:card.name,number:card.number,discount:r.summary || r.headline || '',expiry:expiry || '',status:expiry && expiry<today?'Expired':'Saved',domainsText:domains};
      result.search=[r.merchant,result.discount,r.accountLabel,domains,result.status,brand,expiry].join(' ').toLocaleLowerCase();return result;
    });
  }
  function accounts(rows,inventory={},run={}) {
    const groups=new Map();
    for(const row of rows) {
      if(!groups.has(row.accountKey))groups.set(row.accountKey,{key:row.accountKey,issuer:row.issuer,label:row.accountLabel || 'Card account',count:0});
      groups.get(row.accountKey).count++;
    }
    for(const item of [...Object.values(inventory),...(run.accounts||[]).map(item=>({...item,issuer:run.issuer || 'chase'}))]) {
      if(![...groups.values()].some(g=>g.issuer===item.issuer && g.label===item.name))groups.set(`${item.issuer}:${item.name}`,{key:`${item.issuer}:${item.name}`,issuer:item.issuer,label:item.name,count:0});
    }
    return [...groups.values()];
  }
  function select(rows,{issuer:brand,account,query='',column='merchant',direction=1}={}) {
    const terms=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(r=>(!brand || r.issuer===brand) && (!account || r.accountKey===account) && terms.every(t=>r.search.includes(t))).sort((a,b)=>String(a[column]??'').localeCompare(String(b[column]??''),undefined,{numeric:true,sensitivity:'base'})*direction || a.key.localeCompare(b.key));
  }
  function progress(run={}) {
    const rows=run.results || [], total=run.accountsTotal || run.accounts?.length || 0;
    const done=rows.filter(r=>r.phase==='complete' || (run.stage!=='details' && r.phase==='added')).length;
    const currentIndex=rows.findIndex(r=>r.phase==='running'),current=rows[currentIndex];
    const ordinal=total?Math.min(total,currentIndex>=0?currentIndex+1:done+1):null;
    const inspected=Number(current?.detailsInspected)||0, expected=Number(current?.expected)||0;
    return {total,done,current,ordinal,inspected,expected,value:total?Math.min(1,(done+(current && expected?Math.min(.95,inspected/expected):0))/total):null};
  }
  function siteIssuer(host='') {
    return /(^|\.)chase\.com$/.test(host || '')?'chase':/(^|\.)americanexpress\.com$/.test(host || '')?'amex':null;
  }
  function relativeTime(value,now=Date.now()) {
    const seconds=Math.max(0,(now-Date.parse(value))/1000);
    if(!Number.isFinite(seconds))return 'unknown';
    if(seconds<60)return 'just now';
    const [count,unit]=seconds<3600?[Math.floor(seconds/60),'minute']:seconds<86400?[Math.floor(seconds/3600),'hour']:[Math.floor(seconds/86400),'day'];
    return `${count} ${unit}${count===1?'':'s'} ago`;
  }
  function remaining(run,inventory={},now=Date.now()) {
    const rows=run.results || [],known=Object.values(inventory).filter(item=>item.issuer===(run.issuer || 'chase'));
    const accounts=run.accounts?.length?run.accounts:known.length?known.map(item=>({name:item.name})):[{name:'Discovering'}];
    const totals=rows.map(row=>row.expected).concat(known.map(item=>item.expected)).filter(n=>Number.isFinite(n) && n>0);
    const typical=totals.length?totals.reduce((a,b)=>a+b,0)/totals.length:100;
    const sampleAt=run.progressAt || run.startedAt || now;
    const elapsed=Math.max(0,sampleAt-(run.processingStartedAt || run.startedAt || sampleAt));
    const processed=rows.reduce((sum,row)=>sum+Math.max(0,(Number(row.detailsInspected)||0)-(Number(row.detailsReused)||0)),0);
    const rate=processed>=3 && elapsed>0?Math.max(150,Math.min(30000,elapsed/processed)):run.mode==='full'?3000:1500;
    let left=0;
    for(const account of accounts) {
      const row=rows.find(row=>row.card===account.name);
      if(row?.phase==='complete')continue;
      const total=row?.expected ?? inventory[`${run.issuer || 'chase'}:${account.name}`]?.expected ?? typical;
      left+=Math.max(0,total-(Number(row?.detailsInspected)||0));
    }
    const overhead=accounts.filter(account=>!rows.some(row=>row.card===account.name && row.phase==='complete')).length*5000;
    const remainingMs=left*rate+overhead-Math.max(0,now-sampleAt);
    const seconds=remainingMs>0?Math.max(5,Math.ceil(remainingMs/1000)):15+Math.ceil(-remainingMs/2000);
    const duration=seconds<60?`${seconds}s`:seconds<3600?`${Math.floor(seconds/60)}m ${seconds%60}s`:`${Math.floor(seconds/3600)}h ${Math.floor(seconds%3600/60)}m`;
    return `~${duration}`;
  }

  globalThis.Rewards={records,accounts,select,progress,palette,cardDisplay,siteIssuer,relativeTime,remaining};
})();
