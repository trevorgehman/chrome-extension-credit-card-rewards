let savedRows=[],savedInventory={},accountSignature='',tableSignature='';
let offerView={issuer:null,account:null,label:null,query:'',column:'merchant',direction:1,page:0},detailKey=null,detailSignature='';
const columns=[['merchant','Store'],['discount','Offer'],['issuer','Issuer'],['cardName','Card'],['number','Number'],['expiry','Expires'],['status','Status'],['domainsText','Domain']];
const pageSize=40;
const element=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
function chooseScope(issuer=null,account=null,label=null) {
  showPanelTab('offers');
  offerView={...offerView,issuer,account,label:label || (issuer==='amex'?'Amex':issuer==='chase'?'Chase':null),page:0};
  detailKey=null;detailSignature='';$('offer-detail').hidden=true;
  accountSignature='';renderDashboard();renderOfferTable();
  $('offer-browser').scrollIntoView({block:'nearest',behavior:'smooth'});
}
function resetOfferView() {
  offerView={issuer:null,account:null,label:null,query:'',column:'merchant',direction:1,page:0};
  detailKey=null;detailSignature='';$('offer-detail').hidden=true;$('detail-content').replaceChildren();$('offer-search').value='';
}
function renderProgress(id,value) {
  const bar=$(id),unknown=value===null;
  bar.dataset.indeterminate=String(unknown);
  if(unknown)bar.removeAttribute('aria-valuenow');else bar.setAttribute('aria-valuenow',String(value));
  bar.firstElementChild.style.width=unknown?'35%':`${value*100}%`;
}
function renderDashboard() {
  const run=latestRun,active=['navigating','running','stopping'].includes(run.phase),p=Rewards.progress(run);
  $('run-progress').hidden=!active;
  $('run-heading').textContent=run.phase==='navigating'?'Opening Offers':run.phase==='stopping'?'Stopping':run.stage==='details'?'Saving Offer Details':'Adding Offers';
  $('time-remaining').textContent='Time remaining: '+Rewards.remaining(run,savedInventory);
  $('progress-label').textContent=p.total?`Checking account ${p.ordinal} of ${p.total}`:'Discovering accounts';
  renderProgress('account-progress',p.value);
  $('offer-progress-label').textContent=p.current?`${p.current.card} · ${p.inspected}/${p.expected || '…'} offers inspected · ${p.current.added || 0} added this run`:run.message || '';
  renderProgress('offer-progress',p.current && p.expected?Math.min(1,p.inspected/p.expected):null);
  const accounts=Rewards.accounts(savedRows,savedInventory,run);
  const signature=JSON.stringify([accounts,run.phase,run.issuer,run.results,offerView.account,offerView.issuer,Math.floor(Date.now()/60000)]);
  if(signature===accountSignature)return;
  accountSignature=signature;
  for(const issuer of ['chase','amex']) {
    const list=$(issuer+'-cards');list.replaceChildren();
    const own=accounts.filter(a=>a.issuer===issuer);
    $(issuer+'-total').textContent=`${savedRows.filter(r=>r.issuer===issuer).length} saved offers`;
    if(!own.length)list.append(element('p','Run collection to discover your cards.','empty-cards'));
    for(const account of own) {
      const display=Rewards.cardDisplay(account.label),colors=Rewards.palette(account.label,issuer);
      const button=element('button',undefined,'account-card');
      button.style.setProperty('--card-color',colors[0]);button.style.setProperty('--card-highlight',colors[1]);
      button.setAttribute('aria-pressed',String(offerView.account===account.key));
      const row=run.issuer===issuer?(run.results||[]).find(r=>r.card===account.label):null;
      button.append(element('span',issuer==='amex'?'AMEX':'VISA','network-mark '+issuer),element('span','View offers','view-offers'),element('span',display.name,'account-name'),element('span',display.number,'account-number'),element('strong',`${account.count} offers saved`,'account-count'));
      if(active && row?.phase==='running')button.append(element('span',`${run.stage==='details'?'Saving details':'Adding offers'} · ${row.added || 0} new`,'account-state'));
      else {
        const checked=savedInventory[`${issuer}:${account.label}`]?.lastCheckedAt;
        const copy=[row?`${row.added || 0} added this run`:null,checked?`Last checked ${Rewards.relativeTime(checked)}`:null].filter(Boolean).join(' · ');
        if(copy)button.append(element('span',copy,'account-state'));
      }
      button.addEventListener('click',()=>chooseScope(issuer,account.key,account.label));list.append(button);
    }
  }
}
function renderOfferTable() {
  $('offer-filter').hidden=!offerView.issuer && !offerView.account;
  $('offer-filter-label').textContent=offerView.label || '';
  $('clear-offer-filter').setAttribute('aria-label',`Remove ${offerView.label || 'offer'} filter`);
  const selected=Rewards.select(savedRows,offerView),pages=Math.max(1,Math.ceil(selected.length/pageSize));
  offerView.page=Math.min(offerView.page,pages-1);
  $('offer-count').textContent=`${selected.length} saved offers${offerView.query?' matching your search':''}`;
  $('offer-page').textContent=`Page ${offerView.page+1} of ${pages}`;
  $('offers-prev').disabled=offerView.page===0;$('offers-next').disabled=offerView.page===pages-1;
  for(const [key] of columns)document.getElementById('column-'+key).setAttribute('aria-sort',offerView.column===key?(offerView.direction===1?'ascending':'descending'):'none');
  const rows=selected.slice(offerView.page*pageSize,(offerView.page+1)*pageSize);
  const signature=JSON.stringify([rows.map(r=>[r.key,r.discount,r.status,r.domainsText,r.expiry]),offerView]);
  if(signature!==tableSignature) {
    tableSignature=signature;$('offer-rows').replaceChildren();
    for(const record of rows) {
      const tr=element('tr');
      for(const [key] of columns) {
        const td=element('td');
        if(key==='merchant') {const button=element('button',record.merchant,'merchant-button');button.addEventListener('click',()=>showOffer(record.key));td.append(button);}
        else td.textContent=key==='issuer'?(record.issuer==='amex'?'Amex':'Chase'):record[key] || '—';
        tr.append(td);
      }
      tr.addEventListener('click',()=>showOffer(record.key));$('offer-rows').append(tr);
    }
    if(!rows.length){const tr=element('tr'),td=element('td','No saved offers match this view.');td.colSpan=columns.length;tr.append(td);$('offer-rows').append(tr);}
  }
  if(detailKey)showOffer(detailKey,false);
}
function showOffer(key,scroll=true) {
  detailKey=key;const record=savedRows.find(r=>r.key===key),panel=$('offer-detail');
  panel.hidden=!record;if(!record){detailKey=null;return;}
  const signature=JSON.stringify(record);
  if(signature===detailSignature && !scroll)return;
  detailSignature=signature;
  const body=$('detail-content');body.replaceChildren();
  body.append(element('h3',record.merchant),element('p',record.discount,'detail-discount'),element('p',`${record.issuer==='amex'?'Amex':'Chase'} · ${record.accountLabel || record.cardName}`),element('p',`${record.status} · ${record.expiry?'Expires '+record.expiry:'Expiration not captured'}`),element('p',`Domains: ${record.domainsText || 'Not captured'}`),element('p',record.rawTerms || 'Detailed terms have not been captured.','offer-terms'));
  if(scroll)panel.scrollIntoView({block:'nearest',behavior:'smooth'});
}
let catalogRead=0;
async function refreshSavedOffers() {
  const id=++catalogRead;
  try {
    const stored=await chrome.storage.local.get(['offerCatalog','accountInventory']);
    if(id!==catalogRead)return;
    savedRows=Rewards.records(stored.offerCatalog);savedInventory=stored.accountInventory || {};
    renderDashboard();renderOfferTable();
  } catch(error){$('offer-count').textContent='Could not load saved offers: '+error.message;}
}
document.addEventListener('DOMContentLoaded',()=>{
  for(const [column,label] of columns) {
    const th=element('th'),button=element('button',label);th.id='column-'+column;th.scope='col';
    button.addEventListener('click',()=>{offerView.direction=offerView.column===column?-offerView.direction:1;offerView.column=column;offerView.page=0;renderOfferTable();});th.append(button);$('offer-columns').append(th);
  }
  for(const issuer of ['chase','amex'])$('view-'+issuer).addEventListener('click',()=>chooseScope(issuer));
  $('clear-offer-filter').addEventListener('click',()=>chooseScope());
  $('offer-search').addEventListener('input',()=>{offerView.query=$('offer-search').value;offerView.page=0;renderOfferTable();});
  $('offers-prev').addEventListener('click',()=>{offerView.page--;renderOfferTable();});$('offers-next').addEventListener('click',()=>{offerView.page++;renderOfferTable();});
  $('detail-close').addEventListener('click',()=>{detailKey=null;$('offer-detail').hidden=true;});
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local' && (changes.offerCatalog || changes.accountInventory))refreshSavedOffers();});
  refreshSavedOffers();
});
