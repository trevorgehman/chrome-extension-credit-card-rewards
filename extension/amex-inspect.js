// Read-only discovery until the signed-in Amex markup has been validated.
globalThis.inspectAmexPage = function inspectAmexPage() {
  if(location.protocol!=='https:' || !['global.americanexpress.com','www.americanexpress.com'].includes(location.hostname)) throw new Error('Open your American Express Offers page first.');
  const visible=el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden';
  const redact=value=>(value || '').replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi,'[email]').replace(/\b\d{4,}\b/g,'[number]').replace(/\s+/g,' ').trim().slice(0,1800);
  const describe=el=>({tag:el.tagName,role:el.getAttribute('role'),title:redact(el.getAttribute('title')),controls:redact(el.getAttribute('aria-controls')),testId:redact(el.getAttribute('data-testid') || el.getAttribute('data-test')),id:redact(el.id),classes:redact(el.className),label:redact(el.getAttribute('aria-label')),text:redact(el.textContent),expanded:el.getAttribute('aria-expanded'),disabled:el.matches(':disabled') || el.getAttribute('aria-disabled')==='true'});
  const buttons=[...document.querySelectorAll('button,[role="button"],a,[role="option"],[role="combobox"]')].filter(visible);
  const controls=buttons.filter(el=>/offer|simple_switcher|add to card|added to card|switch card|select card|change card|ending in/i.test([el.textContent,el.getAttribute('aria-label'),el.getAttribute('data-testid')].join(' '))).slice(0,100);
  const samples=controls.filter(el=>/add to card|added to card|merchantOfferListAddButton/i.test([el.textContent,el.getAttribute('aria-label'),el.getAttribute('data-testid')].join(' '))).slice(0,5).map(el=>{
    const container=el.closest('[class*="listViewRow"],[data-testid*="offer"],[data-test*="offer"],[class*="offer"],[class*="Offer"]');
    return {control:describe(el),ancestors:[el.parentElement,el.parentElement?.parentElement].filter(Boolean).map(parent=>({tag:parent.tagName,classes:redact(parent.className),testId:redact(parent.getAttribute('data-testid'))})),offer:container?describe(container):null};
  });
  const switcher=document.querySelector('[data-testid="simple_switcher_combobox"]');
  const listId=switcher?.getAttribute('aria-controls') || switcher?.getAttribute('aria-owns');
  const menu=listId?document.getElementById(listId):document.querySelector('[data-testid="context_switcher_container"]');
  const cardOptions=menu?[...menu.querySelectorAll('[role="option"]')].filter(visible).map(describe):[];
  const dialogs=[...document.querySelectorAll('[role="dialog"]')].filter(visible).map(el=>({text:redact(el.textContent),controls:[...el.querySelectorAll('button,a')].map(describe)})).slice(0,2);
  return {issuer:'amex',readOnly:true,host:location.hostname,cardSwitcher:switcher?describe(switcher):null,cardOptions,dialogs,headings:[...document.querySelectorAll('h1,h2,h3,[role="heading"]')].filter(visible).map(el=>redact(el.textContent)).slice(0,30),controls:controls.map(describe),samples};
};
