const panelTabValue=new URLSearchParams(location.search).get('tabId');
const panelTabId=panelTabValue!==null && /^\d+$/.test(panelTabValue)?Number(panelTabValue):null;
function showPanelTab(name) {
  for(const key of ['home','cards','offers','tools']) {
    document.getElementById('panel-'+key).hidden=key!==name;
    const tab=document.getElementById('tab-'+key);
    tab.setAttribute('aria-selected',String(key===name));tab.tabIndex=key===name?0:-1;
  }
}
for(const [index,name] of ['home','cards','offers','tools'].entries()) {
  const tab=document.getElementById('tab-'+name);
  tab.addEventListener('click',()=>showPanelTab(name));
  tab.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();const keys=['home','cards','offers','tools'];
    const next=event.key==='Home'?0:event.key==='End'?3:(index+(event.key==='ArrowRight'?1:3))%4;
    showPanelTab(keys[next]);document.getElementById('tab-'+keys[next]).focus();
  });
}
document.getElementById('close-panel').addEventListener('click',async()=>{
  try {
    if(panelTabId!==null)await chrome.sidePanel.close({tabId:panelTabId});
    else {const current=await chrome.windows.getCurrent();await chrome.sidePanel.close({windowId:current.id});}
  } catch(error) {
    showPanelTab('home');
    document.getElementById('status-panel').hidden=false;
    document.getElementById('message').textContent='Use the × in Chrome’s side-panel header to close this panel. '+error.message;
  }
});
