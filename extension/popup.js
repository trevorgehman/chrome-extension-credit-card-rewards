const $ = id => document.getElementById(id);
let busy = false;
let panelGeneration = 0;
let currentSiteIssuer=null;
function updateStartLabels(){
  $('start').textContent=currentSiteIssuer==='chase'?'Start Chase':'Open Chase';
  $('start-amex').textContent=currentSiteIssuer==='amex'?'Start Amex':'Open Amex';
}
let latestRun={phase:'idle',results:[]};
async function request(type, data={}) {
  const reply = await chrome.runtime.sendMessage({type,...data});
  if (!reply?.ok) throw new Error(reply?.error || 'Extension did not respond.');
  return reply.value;
}
function render(run) {
  latestRun=run;
  renderDashboard();
  const active = ['navigating','running','stopping'].includes(run.phase);
  $('site-offers').hidden = active;
  $('account-hint').hidden = !active;
  $('status-panel').hidden = active || run.phase === 'idle';
  const finishedReview=run.phase==='attention' && run.results?.length>0 && run.results.length===(run.accountsTotal || run.accounts?.length) && run.results.every(row=>row.phase==='complete');
  $('phase').textContent = ({idle:'Ready', navigating:'Opening Offers', running:'Adding offers', stopping:'Stopping', stopped:'Stopped', complete:'Complete', attention:finishedReview?'Finished · needs review':'Stopped · needs review', error:'Stopped · error'})[run.phase] || run.phase;
  $('message').textContent = run.phase === 'complete' && run.mode!=='full' ? `${(run.results || []).reduce((total,row)=>total+(row.added || 0),0)} offers added over ${(run.results || []).length} accounts` : run.phase === 'complete' ? `${(run.results || []).reduce((total, row) => total + (Number(row.active ?? (row.status === 'All counted offers have added confirmations' ? row.expected : 0)) || 0), 0)} offers active over ${(run.results || []).length} accounts` : run.message;
  $('start').hidden = false;
  $('start-amex').hidden=false;
  $('start-amex').disabled=active || busy;
  $('stop').hidden = !active;
  updateStartLabels();
  $('start').disabled = active || busy;
  $('run-mode').disabled = active || busy;
  $('stop').disabled = !active || run.phase === 'stopping' || busy;
  $('clear-all').disabled = busy;
  $('copy').disabled = busy || !run.hasDebug;
  $('status-copy').disabled = busy || !run.hasDebug;
  $('status-debug-actions').hidden = !['error','attention'].includes(run.phase);
  if($('status-debug-actions').hidden) {
    $('status-copy-feedback').textContent='';
    $('status-debug-text').value='';
    $('status-debug-text').hidden=true;
  }

}
for (const [id,type] of [['start','START'],['start-amex','START_AMEX'],['stop','STOP']]) {
  $(id).addEventListener('click', async () => {
    busy = true; $(id).disabled = true;
    try { const command=type==='START' && currentSiteIssuer!=='chase'?'OPEN_CHASE':type==='START_AMEX' && currentSiteIssuer!=='amex'?'OPEN_AMEX':type; const run = await request(command,{mode:$('run-mode').value}); busy = false; render(run);if(command.startsWith('OPEN_'))await refreshSite(); }
    catch (error) { busy = false; render({...latestRun,phase:'error',message:error.message}); }
  });
}
let statusRead=0;
async function refresh() {
  if (busy) return;
  const id=++statusRead;
  try { const run=await request('STATUS');if(id===statusRead && !busy)render(run); }
  catch (error) { $('message').textContent = error.message; }
}
chrome.storage.onChanged.addListener((changes, area) => {
  const keys=area==='local'?['offerCatalog','accountInventory','panelDiagnostics']:area==='session'?['run','lastDebug']:[];
  if (keys.some(key=>changes[key]?.oldValue!==undefined && changes[key].newValue===undefined)) resetPanelData();
  if (area === 'session' && (changes.run || changes.lastDebug)) refresh();
});
refresh();

async function copyDebugLog(feedbackId, textId) {
  const feedback=$(feedbackId),field=$(textId);
  const generation=panelGeneration;
  try {
    const text = await request('DEBUG');
    if(generation!==panelGeneration)return;
    try {
      await navigator.clipboard.writeText(text);
      if(generation!==panelGeneration)return;
      feedback.textContent = 'Debug log copied. Paste it into chat.';
      field.hidden = true;
    } catch {
      if(generation!==panelGeneration)return;
      field.value = text; field.hidden = false;
      field.focus(); field.select();
      feedback.textContent = 'Press Command+C (Mac) or Ctrl+C to copy the selected log.';
    }
  } catch(error) { if(generation===panelGeneration)feedback.textContent = error.message; }
}
$('copy').addEventListener('click',()=>copyDebugLog('copy-status','debug-text'));
$('status-copy').addEventListener('click',()=>copyDebugLog('status-copy-feedback','status-debug-text'));
setInterval(()=>{refresh();refreshSite();}, 1500);

function resetPanelData() {
  panelGeneration++;
  statusRead++;siteRead++;catalogRead++;
  latestRun={phase:'idle',results:[],hasCache:false,hasDebug:false};
  resetOfferView();
  savedRows=[];savedInventory={};accountSignature='';tableSignature='';
  $('run-mode').value='quick';
  for(const id of ['copy-status','status-copy-feedback'])$(id).textContent='';
  for(const id of ['debug-text','status-debug-text']){$(id).value='';$(id).hidden=true;}
  siteSignature='';renderSite({host:currentSiteHost,offers:[]});render(latestRun);renderOfferTable();
}
$('clear-all').addEventListener('click',async()=>{
  busy=true;render(latestRun);
  try {
    await request('CLEAR_ALL');resetPanelData();
    busy=false;render(latestRun);await refreshSavedOffers();await refreshSite();
  } catch(error) {busy=false;render(latestRun);$('copy-status').textContent=error.message;}
});

let currentSiteHost=null;
function renderSite(result) {
  currentSiteHost=result.host;
  currentSiteIssuer=Rewards.siteIssuer(result.host);updateStartLabels();
  $('site-title').textContent=result.offers?.length?`Offers for ${result.host}`:result.host?`No saved offers for ${result.host}`:'Open a website to check saved offers';
  $('site-matches').replaceChildren();
  for(const offer of result.offers || []) {
    const section=document.createElement('div');section.className='site-offer';
    const title=document.createElement('strong');title.textContent=offer.merchant;
    const discount=document.createElement('p');discount.className='counts';discount.textContent=offer.summary || offer.headline;
    const account=document.createElement('p');account.textContent=`${offer.issuer==='amex'?'Amex':'Chase'} · ${offer.accountLabel || 'Saved account'}`;
    const expiry=document.createElement('p');expiry.textContent=offer.expirationDate?`Expires ${offer.expirationDate}`:'Expiration not captured — check your card account';
    section.append(title,discount,account,expiry);
    if(offer.rawTerms) {
      const details=document.createElement('section'),label=document.createElement('strong'),terms=document.createElement('p');
      label.textContent='Saved terms';terms.textContent=offer.rawTerms;details.append(label,terms);section.append(details);
    }
    $('site-matches').append(section);
  }
}
let siteSignature='',siteRead=0;
async function refreshSite() {
  const id=++siteRead;
  try {const result=await request('SITE_OFFERS',{tabId:typeof panelTabId==='number'?panelTabId:undefined}),signature=JSON.stringify(result);if(id===siteRead && signature!==siteSignature){siteSignature=signature;renderSite(result);}}
  catch(error) {$('site-title').textContent='Could not check this site: '+error.message;}
}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local' && changes.offerCatalog) refreshSite();});
refreshSite();
