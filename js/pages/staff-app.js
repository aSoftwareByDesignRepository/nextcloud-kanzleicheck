(function(){'use strict';
/* KanzleiCheck staff SPA inside the synced check-shell chrome. All markup
 * follows the family contracts in css/common/* — structured .kzc-card
 * (__header/__title/__lead/__header-actions/__body), .kzc-table--cards,
 * .kzc-badge__dot, .kzc-empty-state, .kzc-callout, .kzc-quick-filters,
 * .kzc-notif-icon-well. esc() for all user data — no raw innerHTML. */
const el=document.getElementById('kzc-staff-view'),base=location.pathname.split('/apps/kanzleicheck')[0]+'/apps/kanzleicheck';
/* Pathname of the index route (the SPA host) — sidebar ?view= links resolve
 * client-side only while we are on it; elsewhere they navigate normally. */
const INDEX_PATH=(()=>{const a=document.querySelector('#app-navigation .kzc-nav__link[href*="view="]');try{return a?new URL(a.href,location.origin).pathname:location.pathname;}catch(e){return location.pathname;}})();
const t=s=>(window.OC&&OC.L10N&&OC.L10N.translate)?OC.L10N.translate('kanzleicheck',s):s;
const n=(sg,pl,c)=>{const x=Number.isFinite(Number(c))?Number(c):0;return(typeof window.n==='function')?window.n('kanzleicheck',sg,pl,x):String(x===1?sg:pl).replace('%n',String(x));};
const api=async(u,o)=>{let r;try{r=await fetch(base+u,Object.assign({headers:{'Content-Type':'application/json'}},o||{}));}catch(e){return{success:false};}if(r.status===204)return{success:true};return r.json().catch(()=>({success:false}));};
const get=u=>api(u),post=(u,b)=>api(u,{method:'POST',body:JSON.stringify(b||{})}),put=(u,b)=>api(u,{method:'PUT',body:JSON.stringify(b||{})}),del=u=>api(u,{method:'DELETE'});
const esc=t=>{const d=document.createElement('div');d.textContent=t==null?'':String(t);return d.innerHTML;};
const h=html=>{const t=document.createElement('template');t.innerHTML=html;return t.content.cloneNode(true);};

/* ── Family component helpers ── */
const ICONS={
 'inbox':'<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
 'users':'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
 'upload':'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
 'file-text':'<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
 'folder':'<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
 'file-check':'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/>',
 'file-warning':'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
 'clipboard-list':'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>',
 'clipboard-check':'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
 'alert-triangle':'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
 'check-circle':'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
 'check':'<path d="M20 6 9 17l-5-5"/>',
 'chevron-right':'<polyline points="9 18 15 12 9 6"/>',
 'lightbulb':'<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
 'chevron-up':'<polyline points="18 15 12 9 6 15"/>',
 'chevron-down':'<polyline points="6 9 12 15 18 9"/>',
 'arrow-left':'<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
 'search':'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
 'plus':'<path d="M5 12h14"/><path d="M12 5v14"/>',
 'x':'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
 'info':'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
 'settings':'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.09a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
 'download':'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
 'external-link':'<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
 'list':'<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
 'activity':'<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
 'lock':'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 'layout-grid':'<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
 'home':'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
 'grip-vertical':'<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>',
 'eye':'<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
 'eye-off':'<path d="M10.733 5.076h.01M14.548 5.076h.01"/><path d="M2 2l20 20"/><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.076A10.73 10.73 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.527 13.527 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/>',
 'bell':'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
 'redo':'<polyline points="15 14 20 9 15 4"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5v0A5.5 5.5 0 0 0 9.5 20H13"/>',
 'edit':'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
 'copy':'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
 'trash':'<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
 'pin':'<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"/>',
 'send':'<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
 'paperclip':'<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
 'reply':'<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
 'clipboard-list':'<rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/>',
 'link':'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
 'check-square':'<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
 'refresh-cw':'<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
};
const icon=(n,cls)=>'<svg class="'+(cls||'kzc-icon')+'" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+(ICONS[n]||ICONS['layout-grid'])+'</svg>';
/* view→header-icon map — mirrors PageController::VIEWS / SETTINGS_SECTIONS
   so the page-header icon follows SPA view switches without a reload. */
const PAGE_ICONS={overview:'home',inbox:'inbox',board:'clipboard-list',intake:'file-check',requests:'file-check',orgs:'users',uploads:'upload',holds:'file-warning',forms:'clipboard-check',people:'users',settings:'settings'};
const SETTINGS_ICONS={general:'settings',mail:'inbox',license:'file-check'};
const well=(v,n)=>'<span class="kzc-notif-icon-well kzc-notif-icon-well--'+(v||'neutral')+'" aria-hidden="true">'+icon(n)+'</span>';
const badge=(v,text)=>'<span class="kzc-badge kzc-badge--'+v+'"><span class="kzc-badge__dot" aria-hidden="true"></span><span class="kzc-badge__label">'+esc(text)+'</span></span>';
/* Enum → localized-label maps. Server enums are machine tokens; every
   visible label goes through these maps (or a row-specific contract map),
   never raw enum text. Keys/msgids intentionally match for state labels so
   the catalog coverage test can audit them mechanically. */
const STATE_LABEL={
 pending:()=>t('pending'),approved:()=>t('approved'),rejected:()=>t('rejected'),withdrawn:()=>t('withdrawn'),void:()=>t('void'),
 active:()=>t('active'),disabled:()=>t('disabled'),erased:()=>t('erased'),expired:()=>t('expired'),none:()=>t('none'),open:()=>t('open'),complete:()=>t('complete'),closed:()=>t('closed'),submitted:()=>t('submitted'),delivered:()=>t('delivered'),accepted:()=>t('accepted'),
 draft:()=>t('draft'),finalizing:()=>t('finalizing'),finalized:()=>t('finalized'),partially_paid:()=>t('partially_paid'),paid:()=>t('paid'),paid_pending_sync:()=>t('paid_pending_sync'),voiding:()=>t('voiding'),written_off:()=>t('written_off'),
};
const stateLabel=s=>{const f=STATE_LABEL[s];return f?f():String(s==null?'':s);};
const SOURCE_LABEL={portal:()=>t('Client portal'),app:()=>t('companion app'),intake:()=>t('e-mail intake'),ulink:()=>t('Upload link'),form:()=>t('Form'),chat:()=>t('Chat attachment')};
const sourceLabel=s=>{const f=SOURCE_LABEL[s];return f?f():String(s==null?'':s);};
const PRESET_LABEL={generic:()=>t('Generic'),tax_office:()=>t('Tax advisory'),agency:()=>t('Agency'),property:()=>t('Property management'),it_service:()=>t('IT service')};
const presetLabel=s=>{const f=PRESET_LABEL[s];return f?f():String(s==null?'':s);};
/* Structured card → {card, actions, body}. actions is the header-actions
   slot (also .kzc-actions so legacy hooks still find the button row). */
function card(title,lead,opts){
  const c=h('<div class="kzc-card"><div class="kzc-card__header"><div class="kzc-card__header-text">'+(title?'<h2 class="kzc-card__title"></h2>':'')+(lead?'<p class="kzc-card__lead"></p>':'')+'</div><div class="kzc-card__header-actions kzc-actions"></div></div><div class="kzc-card__body"></div></div>').firstElementChild;
  if(title)c.querySelector('.kzc-card__title').textContent=title;
  if(lead)c.querySelector('.kzc-card__lead').textContent=lead;
  return {card:c,actions:c.querySelector('.kzc-card__header-actions'),body:c.querySelector('.kzc-card__body')};
}
function empty(ic,title,text){return h('<div class="kzc-empty-state">'+well('neutral',ic)+'<h3 class="kzc-empty-state__title">'+esc(title)+'</h3><p class="kzc-empty-state__text">'+esc(text)+'</p></div>');}
function emptyErr(title,text){return h('<div class="kzc-empty-state kzc-empty-state--error"><h3 class="kzc-empty-state__title">'+esc(title)+'</h3><p class="kzc-empty-state__text">'+esc(text)+'</p></div>');}
function listHead(title,count){const x=h('<div class="kzc-list-head"><h2 class="kzc-list-head__title"></h2><span class="kzc-list-head__count"></span><span class="kzc-list-head__actions"></span></div>').firstElementChild;x.querySelector('.kzc-list-head__title').textContent=title;x.querySelector('.kzc-list-head__count').textContent=count==null?'':('('+count+')');return x;}
/* Page-header actions via the kernel slot (cleared on every chrome()). */
function pa(defs){if(window.KZC&&KZC.pageActions)KZC.pageActions(defs.map(d=>Object.assign({},d,{iconHtml:d.icon?icon(d.icon):undefined})));}
function btn(label,fn,opts){
  const b=document.createElement('button');b.type='button';
  const v=(opts&&opts.variant)||'';
  b.className='kzc-btn'+(opts&&opts.sm?' kzc-btn--sm':'')+(opts&&opts.iconOnly?' kzc-icon-btn':'')+(v==='primary'?' kzc-btn--primary':v==='secondary'?' kzc-btn--secondary':v==='danger'?' kzc-btn--danger':v==='ghost'?' kzc-btn--ghost':'');
  if(opts&&opts.icon)b.innerHTML=icon(opts.icon);
  if(opts&&opts.iconOnly){b.setAttribute('aria-label',label);b.title=(opts&&opts.title)||label;}
  else b.appendChild(document.createTextNode(label));
  if(opts&&opts.action)b.setAttribute('data-kzc-action',opts.action);
  if(fn)b.addEventListener('click',fn);
  return b;
}
/* Back navigation for drill-down views (list → detail). */
function backBtn(label,viewId){return btn(label||t('Back'),()=>{history.pushState({},'',INDEX_PATH+'?view='+viewId);VIEWS[viewId]();},{icon:'arrow-left',variant:'ghost'});}
/* Rich list row: icon well + main(title/sub) + trailing content + chevron. */
function rowEl(o){
  const r=h('<button type="button" class="kzc-row"><span class="kzc-row__icon" aria-hidden="true"></span><span class="kzc-row__main"><b class="kzc-row__title"></b><span class="kzc-muted kzc-row__sub"></span></span><span class="kzc-row__meta"></span></button>').firstElementChild;
  r.querySelector('.kzc-row__icon').innerHTML=well(o.iconVariant,o.icon||'list');
  r.querySelector('.kzc-row__title').textContent=o.title||'';
  r.querySelector('.kzc-row__sub').textContent=o.sub||'';
  const m=r.querySelector('.kzc-row__meta');(o.meta||[]).forEach(x=>m.appendChild(x));
  if(o.chevron!==false)m.appendChild(h('<span class="kzc-row__chevron" aria-hidden="true">'+icon('chevron-right')+'</span>').firstElementChild);
  if(o.onClick)r.addEventListener('click',o.onClick);
  if(o.ariaLabel)r.setAttribute('aria-label',o.ariaLabel);
  return r;
}
/* Flat record rows inside cards (members, upload links, approvals…):
 * label left, grouped .kzc-actions right — never loose children. */
function devRow(label){const r=h('<div class="kzc-dev"><span class="kzc-dev__label"></span><span class="kzc-actions"></span></div>').firstElementChild;r.querySelector('.kzc-dev__label').textContent=label;return r;}
function devAct(row,node){row.querySelector('.kzc-actions').appendChild(node);}
/* Table inside .kzc-table-wrap — td cells carry data-cell for the mobile
   card collapse (.kzc-table--cards, view-components §3.10). */
function tbl(heads,rowsHtml,classes){
  return h('<div class="kzc-table-wrap"><table class="kzc-table kzc-table--cards '+(classes||'')+'"><thead><tr>'+heads.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rowsHtml+'</tbody></table></div>').firstElementChild;
}
/* .kzc-field contract: label → control → hint, flex column. */
function field(id,label,type,val,hint){
  return '<div class="kzc-field"><label class="kzc-label" for="'+id+'">'+esc(label)+'</label><input id="'+id+'" class="kzc-input" type="'+esc(type||'text')+'" value="'+esc(val==null?'':val)+'">'+(hint?'<p class="kzc-field__hint kzc-muted">'+esc(hint)+'</p>':'')+'</div>';
}
function checkField(id,label){return '<label class="kzc-checkbox-row"><input type="checkbox" id="'+id+'"> '+esc(label)+'</label>';}
function pickerField(id,label,ph){return '<div class="kzc-field"><label class="kzc-label" for="'+id+'">'+esc(label)+'</label><div class="kzc-picker"><input id="'+id+'" class="kzc-input" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-autocomplete="list" aria-controls="'+id+'-results" placeholder="'+esc(ph)+'"><ul id="'+id+'-results" class="kzc-picker__results" role="listbox" hidden></ul><div class="kzc-picker__chips" role="list"></div></div></div>';}
const status=t=>{const s=document.getElementById('kzc-live');if(s)s.textContent=t||'';document.getElementById('kzc-loading')?.remove();};
const ok=m=>{if(window.KZCToasts)KZCToasts.success(m);else status(m);};
const warnT=m=>{if(window.KZCToasts)KZCToasts.warn(m);else status(m);};
const err=m=>{if(window.KZCToasts)KZCToasts.error(m);else status(m);};
/* Directory search feed for every people/group picker — directory pick only,
   never raw uid/gid typing (access-door + staff-picker mandate). */
const searchDir=async(path,term,signal)=>{
  const r=await fetch(base+path+'?q='+encodeURIComponent(term),{headers:{Accept:'application/json'},signal}).then(x=>x.json()).catch(e=>{if(e&&e.name==='AbortError')throw e;return{};});
  return ((r&&r.data&&(r.data.users||r.data.groups))||[]).map(u=>({id:u.uid||u.gid,label:(u.displayName&&u.displayName!==u.uid)?u.displayName+' ('+(u.uid||u.gid)+')':(u.uid||u.gid)}));
};
const dirPicker=(root,initial,path,onChange)=>KZC.initPicker({input:root.querySelector('input'),results:root.querySelector('.kzc-picker__results'),chips:root.querySelector('.kzc-picker__chips'),selected:(initial||[]).map(v=>({id:v,label:v})),search:(term,signal)=>searchDir(path,term,signal),onChange});
/* §3.6.7 single-select combobox over the client roster — the client pick
   everywhere (filter fields, scope pickers, dialog fields): visible search
   input, committed id in a hidden input (name= is serialized by forms and
   by ask()), local roster items, browse-on-focus. Empty = no client. */
function comboFieldEl(id,name,ph){
  return h('<div class="kzc-picker"><input id="'+esc(id)+'" class="kzc-input" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-haspopup="listbox" aria-autocomplete="list" aria-controls="'+esc(id)+'-results" placeholder="'+esc(ph||'')+'"><input type="hidden" id="'+esc(id)+'-v"'+(name?' name="'+esc(name)+'"':'')+'><ul id="'+esc(id)+'-results" class="kzc-picker__results" role="listbox" hidden></ul></div>').firstElementChild;
}
/* §3.6b recipe-A filter panel — ONE shell so every filtered view builds
   byte-identical chrome (bare h2 + intro + role=search form + chips row +
   Apply/Clear). Never hand-roll a variant. */
function filterPanelShell(id,title,intro,formLabel,opts){
  const headless=!!(opts&&opts.head===false);
  const p=h(headless
    ? '<section class="kzc-card kzc-filter-panel"><div class="kzc-filter-panel__body"><form class="kzc-filter-panel__form" role="search" novalidate><div class="kzc-filter-grid" role="group"></div><div class="kzc-filter-summary" data-filter-summary hidden></div></form></div></section>'
    : '<section class="kzc-card kzc-filter-panel"><header class="kzc-filter-panel__head"><h2></h2><p class="kzc-filter-panel__intro"></p></header><div class="kzc-filter-panel__body"><form class="kzc-filter-panel__form" role="search" novalidate><div class="kzc-filter-grid" role="group"></div><div class="kzc-filter-summary" data-filter-summary hidden></div></form></div></section>').firstElementChild;
  if(!headless){
    p.setAttribute('aria-labelledby',id);
    const h2=p.querySelector('h2');h2.id=id;h2.textContent=title;
    p.querySelector('.kzc-filter-panel__intro').textContent=intro;
  }
  p.querySelector('form').setAttribute('aria-label',formLabel);
  p.querySelector('.kzc-filter-grid').setAttribute('aria-label',t('Filter options'));
  return p;
}
function filterFieldEl(id,label){
  const f=h('<div class="kzc-filter-field"><label class="kzc-filter-field__label"></label><div class="kzc-filter-field__control"></div></div>').firstElementChild;
  const lb=f.querySelector('label');lb.setAttribute('for',id);lb.textContent=label;
  return {f,control:f.querySelector('.kzc-filter-field__control')};
}
function filterSelectEl(id,name,label,opts){
  const {f,control}=filterFieldEl(id,label);
  const sel=document.createElement('select');sel.className='kzc-input';sel.id=id;if(name)sel.name=name;
  (opts||[]).forEach(([v,l])=>{const o=document.createElement('option');o.value=v;o.textContent=l;sel.appendChild(o);});
  control.appendChild(sel);
  return {f,sel};
}
function filterActionsEl(opts){
  const submitOn=!(opts&&opts.submit===false);
  const iconClear=!!(opts&&opts.iconClear);
  const a=h('<div class="kzc-filter-field kzc-filter-field--actions"></div>').firstElementChild;
  if(submitOn){
    const s=document.createElement('button');
    s.type='submit';s.className='kzc-btn kzc-btn--primary';s.textContent=t('Apply');
    a.appendChild(s);
  }
  const c=document.createElement('button');
  c.type='button';
  c.className='kzc-btn kzc-btn--ghost'+(iconClear?' kzc-icon-btn':'');
  c.setAttribute('data-filter-clear','');
  if(iconClear){
    c.setAttribute('aria-label',t('Clear'));
    c.title=t('Clear');
    c.innerHTML=icon('x');
  }else{
    c.textContent=t('Clear');
  }
  a.appendChild(c);
  return a;
}
/* Labeled recipe-B pill bar — the quick-filters container requires a visible
   label naming the group plus a radiogroup bar (pills alone fail WCAG name). */
function pillBarEl(labelId,label){
  const w=h('<div class="kzc-quick-filters"><span class="kzc-quick-filters__label"></span><div class="kzc-filter-bar" role="radiogroup"></div></div>').firstElementChild;
  const l=w.querySelector('.kzc-quick-filters__label');l.id=labelId;l.textContent=label;
  w.querySelector('.kzc-filter-bar').setAttribute('aria-labelledby',labelId);
  return {wrap:w,bar:w.querySelector('.kzc-filter-bar')};
}
function pillEl(value,label,pressed){
  return h('<button type="button" class="kzc-filter" data-value="'+esc(value)+'"'+(pressed?' aria-pressed="true"':'')+'>'+esc(label)+'</button>').firstElementChild;
}
/* Server-backed variant for pickers fed from the page-capped /orgs roster —
   typed terms must reach orgs beyond the 200-row cap (a capped endpoint
   consumed as a complete roster is a dead end). ORG_LABELS remembers picked
   id→name so re-renders keep the committed label; orgKnown validates a
   persisted id without trusting the capped list. */
const ORG_LABELS={};
const searchOrgs=async(term,signal)=>{
  const r=await fetch(base+'/api/portal/orgs?q='+encodeURIComponent(term),{headers:{Accept:'application/json'},signal}).then(x=>x.json()).catch(e=>{if(e&&e.name==='AbortError')throw e;return{};});
  return ((r&&r.data&&r.data.orgs)||[]).map(o=>({id:o.id,label:o.name}));
};
const orgKnown=async(id,orgs)=>{
  if(!id)return false;
  if((orgs||[]).some(o=>String(o.id)===String(id)))return true;
  if(ORG_LABELS[id])return true;
  const d=await get('/api/portal/orgs/'+id).catch(()=>null);
  const n=d&&d.success&&d.data&&d.data.org&&d.data.org.name;
  if(n){ORG_LABELS[id]=n;return true;}
  return false;
};
const orgCombo=(pickerEl,orgs,initialId,onPick,server)=>{
  const items=(orgs||[]).map(o=>({id:o.id,label:o.name}));
  if(initialId&&ORG_LABELS[initialId]&&!items.some(x=>String(x.id)===String(initialId)))items.push({id:initialId,label:ORG_LABELS[initialId]});
  const sel=items.filter(x=>String(x.id)===String(initialId))[0]||null;
  const hid=pickerEl.querySelector('input[type=hidden]');
  if(initialId)hid.value=String(initialId);
  const cfg={single:true,input:pickerEl.querySelector('input[role=combobox]'),results:pickerEl.querySelector('.kzc-picker__results'),hidden:hid,selected:sel?[sel]:[],emptyText:t('No clients match.'),onPick:item=>{if(item)ORG_LABELS[item.id]=item.label;if(onPick)onPick(item);}};
  if(server){cfg.search=searchOrgs;cfg.minLen=0;}else{cfg.items=items;}
  return KZC.initPicker(cfg);
};
let ME_ADMIN=false;
/* per-loader generation counters — a superseded list fetch must never paint
   over a newer result (stale_response_render_clobber). Module scope so view
   remounts also invalidate in-flight fetches from the previous mount.
   VIEW_SEQ covers whole-view entries: every view function bumps it on entry,
   so any in-flight continuation of a previous view (await→chrome()/paint)
   detects its own staleness and returns before touching the document. */
let ORG_SEQ=0,PQ_SEQ=0,VIEW_SEQ=0;

/* native dialog helpers (never window.prompt/confirm) — canonical
   .kzc-dialog anatomy: __head (__title + __close) → __body → __actions. */
function dlgShell(title,bodyHtml,okLabel){
  const dlg=document.createElement('dialog');dlg.className='kzc-dialog';
  dlg.innerHTML='<form method="dialog" class="kzc-dialog__form"><div class="kzc-dialog__head"><h2 class="kzc-dialog__title"></h2><button type="button" class="kzc-dialog__close" value="" aria-label="'+esc(t('Close'))+'">'+icon('x')+'</button></div><div class="kzc-dialog__body">'+bodyHtml+'</div><div class="kzc-dialog__actions kzc-actions"><button type="button" value="" class="kzc-btn kzc-dialog__cancel">'+esc(t('Cancel'))+'</button><button value="ok" class="kzc-btn kzc-btn--primary"></button></div></form>';
  dlg.querySelector('.kzc-dialog__title').textContent=title;
  dlg.querySelector('.kzc-btn--primary').textContent=okLabel;
  // Cancel is a plain button, never a submitter — inside method="dialog" a
  // submit-styled Cancel fires 'submit' and would be rerouted to Save by
  // dialogs that intercept submission for Enter-to-save (fake saves).
  dlg.querySelector('.kzc-dialog__cancel').addEventListener('click',()=>dlg.close(''));
  dlg.querySelector('.kzc-dialog__close').addEventListener('click',()=>dlg.close(''));
  dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();dlg.close('');}});
  return dlg;
}
function ask(title,label,okLabel,fields){return new Promise(res=>{
  let inner='';
  (fields||[{name:'v',label}]).forEach(f=>{
    if(f.type==='checkbox'){
      inner+='<div class="kzc-field"><label class="kzc-checkbox-row"><input id="fd-'+esc(f.name)+'" name="'+esc(f.name)+'" type="checkbox"'+(f.value?' checked':'')+(f.disabled?' disabled':'')+'> '+esc(f.label)+'</label>'+(f.hint?'<p class="kzc-field__hint kzc-muted">'+esc(f.hint)+'</p>':'')+'</div>';
      return;
    }
    let frag='<div class="kzc-field"><label class="kzc-label" for="fd-'+esc(f.name)+'">'+esc(f.label)+'</label>';
    const dis=f.disabled?' disabled':'';
    frag+=f.type==='select'?'<select id="fd-'+esc(f.name)+'" class="kzc-input" name="'+esc(f.name)+'"'+dis+'>'+(f.options||[]).map(o=>'<option value="'+esc(o[0])+'"'+(f.value===o[0]?' selected':'')+'>'+esc(o[1])+'</option>').join('')+'</select>'
      :f.type==='combo'?'<span data-combo-host="'+esc(f.name)+'"></span><p class="kzc-field-error" role="alert" hidden></p>'
      :f.type==='textarea'?'<textarea id="fd-'+esc(f.name)+'" class="kzc-input" name="'+esc(f.name)+'" rows="3"'+dis+'>'+(f.value?esc(f.value):'')+'</textarea>'
      :f.type==='itemlist'?'<div class="kzc-itemlist" data-name="'+esc(f.name)+'" data-max="'+(f.max||50)+'"></div>'
      :'<input id="fd-'+esc(f.name)+'" class="kzc-input" name="'+esc(f.name)+'" type="'+esc((f.type||'text'))+'" value="'+esc(f.value==null?'':f.value)+'" '+(f.required?'required':'')+(f.min!=null?' min="'+esc(f.min)+'"':'')+(f.max!=null?' max="'+esc(f.max)+'"':'')+dis+'>';
    if(f.hint)frag+='<p class="kzc-field__hint kzc-muted">'+esc(f.hint)+'</p>';
    inner+=frag+'</div>';
  });
  const dlg=dlgShell(title,inner,okLabel);
  (fields||[]).forEach(f=>{
    if(f.type==='itemlist'){const el=dlg.querySelector('.kzc-itemlist[data-name="'+f.name+'"]');if(el)mountItemList(el,f.values);}
    if(f.type==='combo'){
      const host=dlg.querySelector('[data-combo-host="'+f.name+'"]');
      host.appendChild(comboFieldEl('fd-'+f.name,f.name,f.placeholder||t('Type to search…')));
      orgCombo(host.querySelector('.kzc-picker'),(f.options||[]).map(o=>({id:o[0],name:o[1]})),f.value);
    }
  });
  /* Required combos veto dialog close: the committed id lives in a hidden
     input that native required-validation can't see — check it on submit
     and pin the error on the visible search input instead. */
  dlg.querySelector('form').addEventListener('submit',e=>{
    let bad=null;
    (fields||[]).forEach(f=>{
      if(f.type!=='combo'||!f.required)return;
      const hid=dlg.querySelector('#fd-'+f.name+'-v'),inp=dlg.querySelector('#fd-'+f.name);
      const p=inp&&inp.closest('.kzc-field')?inp.closest('.kzc-field').querySelector('.kzc-field-error'):null;
      if(hid&&hid.value){inp.removeAttribute('aria-invalid');if(p)p.hidden=true;return;}
      bad=bad||inp;if(inp)inp.setAttribute('aria-invalid','true');
      if(p){p.textContent=t('Pick a client.');p.hidden=false;}
    });
    if(bad){e.preventDefault();bad.focus();}
  });
  dlg.addEventListener('close',()=>{
    if(dlg.returnValue!=='ok'){res(null);dlg.remove();return;}
    const out={};dlg.querySelectorAll('[name]').forEach(i=>{const v=i.type==='checkbox'?i.checked:i.value;out[i.name]=Object.hasOwn(out,i.name)?out[i.name]+'\n'+v:v;});res(out);dlg.remove();
  });
  document.body.appendChild(dlg);dlg.showModal();
});}
/* WhatsApp-poll style dynamic list: one text row per item. Invariant —
   exactly one empty trailing row; typing in it spawns the next. The remove
   button only shows on rows with content, so the empty row can never be
   deleted and the list can never reach zero rows. Row values join by \n
   at dialog close; the caller drops empty entries. */
function mountItemList(list,values){
  const name=list.dataset.name,max=+list.dataset.max||50;
  const noun=list.dataset.label||t('Document');
  const renumber=()=>{[...list.children].forEach((r,i)=>r.querySelector('input').setAttribute('aria-label',noun+' '+(i+1)));};
  const grow=()=>{ // append a fresh empty row while the trailing one has content
    const last=list.lastElementChild;
    if(last&&last.querySelector('input').value!==''&&list.childElementCount<max){list.appendChild(addRow());return true;}
    return false;
  };
  const addRow=()=>{
    const row=h('<div class="kzc-itemlist__row"><input class="kzc-input" type="text"><button type="button" class="kzc-itemlist__remove kzc-itemlist__remove--hidden" aria-label="'+esc(t('Remove'))+'">'+icon('x')+'</button></div>').firstElementChild;
    const inp=row.querySelector('input'),rm=row.querySelector('.kzc-itemlist__remove');
    inp.name=name;
    inp.addEventListener('input',()=>{
      rm.classList.toggle('kzc-itemlist__remove--hidden',inp.value==='');
      if(grow())renumber(); // append never steals focus — typing continues in place
    });
    rm.addEventListener('click',()=>{
      const next=row.nextElementSibling||row.previousElementSibling;
      row.remove();
      if(list.childElementCount===0)list.appendChild(addRow()); // defensive — unreachable while empty rows hide ×
      renumber();
      (next&&next.isConnected?next:list.lastElementChild).querySelector('input').focus();
    });
    return row;
  };
  list.appendChild(addRow());
  // Prefill: value + synthetic input event → rm shows, grow() keeps the
  // exactly-one-empty-trailing-row invariant without manual row plumbing.
  // Capped at max-1: once grow() stops appending, the last row stays the
  // writable one — an uncapped list would silently overwrite itself.
  (values||[]).slice(0,Math.max(0,max-1)).forEach(v=>{const i=list.lastElementChild.querySelector('input');i.value=String(v);i.dispatchEvent(new Event('input',{bubbles:true}));});
  renumber();
}
function confirmDlg(title,text){return new Promise(res=>{
  const dlg=dlgShell(title,'<p class="kzc-muted"></p>',t('Confirm'));
  dlg.querySelector('.kzc-muted').textContent=text;
  dlg.addEventListener('close',()=>{res(dlg.returnValue==='ok');dlg.remove();});
  document.body.appendChild(dlg);dlg.showModal();});}

/* Upload-file open: fetch so API errors toast instead of navigating the
   page to raw JSON. UPLOAD_MODIFIED offers the re-acknowledge retry;
   success downloads via blob with the Content-Disposition filename. */
async function openUploadFile(id,reack){
  let r;try{r=await fetch(base+'/api/portal/uploads/'+id+'/file'+(reack?'?reack=1':''),{headers:{'X-Requested-With':'XMLHttpRequest'}});}catch(e){window.KZCToasts.error(t('Something went wrong.'));return;}
  if(!r.ok){
    const j=await r.json().catch(()=>({}));
    if(r.status===409&&j.error==='UPLOAD_MODIFIED'){
      if(await confirmDlg(t('File modified'),t('The file changed after it was uploaded. Continue anyway?')))openUploadFile(id,true);
      return;
    }
    window.KZCToasts.error(j.message||t('Something went wrong.'));return;
  }
  const blob=await r.blob();
  const m=/filename="?([^";]+)"?/.exec(r.headers.get('Content-Disposition')||'');
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=m?m[1]:'download';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}

/* Form-template field builder — row editor replacing the line-DSL textarea.
 * One row per field: label, type, required + tools (↑ ↓ duplicate ×), a
 * native <details> strip for the key (auto-slugged from the label until the
 * user edits it) and min/max (number fields); choice types expand an inline
 * options itemlist (data-max=31: 30 options + trailing empty row).
 * Enter never submits the dialog — on a label it advances/grows a row, in an
 * option it moves to the next option row. Validation paints a per-row
 * kzc-field-error and vetoes close via the primary button's cancelable click.
 * `locked` (sentCount>0) renders the whole list read-only — the schema is
 * frozen, only the name stays editable.
 * Resolves {name, fields[]} — fields carry showIf/min/max through from the
 * source row so edit/duplicate never drop attrs the UI cannot express. */
const isChoiceType=ty=>ty==='single_choice'||ty==='multi_choice';
const slugifyKey=s=>{
  const k=String(s||'').toLowerCase().replace(/[äöüß]/g,c=>({'ä':'ae','ö':'oe','ü':'ue','ß':'ss'})[c])
    .normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,64);
  return k;
};
function tplBuilder(title,okLabel,opts){return new Promise(res=>{
  opts=opts||{};
  const locked=!!opts.locked;
  const inner='<div class="kzc-field"><label class="kzc-label" for="kzc-tb-name"></label><input id="kzc-tb-name" class="kzc-input" type="text" maxlength="190"><p class="kzc-field-error" role="alert" hidden></p></div>'
    +'<div class="kzc-field"><span class="kzc-label" id="kzc-tb-fields-l"></span><div class="kzc-fieldlist" role="group" aria-labelledby="kzc-tb-fields-l"></div>'
    +'<button type="button" class="kzc-btn kzc-fieldlist__add">'+icon('plus')+'<span></span></button>'
    +'<p class="kzc-fieldlist__err kzc-field-error" role="alert" hidden></p></div>'
    +(locked?'<p class="kzc-field__hint kzc-muted"></p>':'');
  const dlg=dlgShell(title,inner,okLabel);
  dlg.classList.add('kzc-dialog--wide');
  dlg.querySelector('label[for="kzc-tb-name"]').textContent=t('Name');
  dlg.querySelector('#kzc-tb-fields-l').textContent=t('Fields');
  dlg.querySelector('.kzc-fieldlist__add span').textContent=t('Add field');
  const hint=dlg.querySelector('.kzc-field__hint');if(hint)hint.textContent=t('In use — field schema is locked.');
  const nameInp=dlg.querySelector('#kzc-tb-name');nameInp.value=opts.name||'';
  const list=dlg.querySelector('.kzc-fieldlist');
  const addBtn=dlg.querySelector('.kzc-fieldlist__add');addBtn.hidden=locked;
  const tool=(mv,ic)=>'<button type="button" class="kzc-fieldrow__tool" data-mv="'+mv+'">'+icon(ic)+'</button>';
  const addField=(src,focus)=>{
    const row=h('<div class="kzc-fieldrow"><div class="kzc-fieldrow__main">'
      +'<span class="kzc-fieldrow__num kzc-muted" aria-hidden="true"></span>'
      +'<input class="kzc-input kzc-fieldrow__label" type="text" maxlength="190">'
      +'<select class="kzc-input kzc-fieldrow__type">'+Object.keys(FTYPE_LABELS).filter(ty=>ty!=='upload'||(src&&src.type==='upload')).map(ty=>'<option value="'+ty+'">'+esc(FTYPE_LABELS[ty]())+'</option>').join('')+'</select>'
      +'<label class="kzc-fieldrow__req"><input type="checkbox"><span>'+esc(t('required'))+'</span></label>'
      +'<div class="kzc-fieldrow__tools">'+tool('up','chevron-up')+tool('dn','chevron-down')+tool('cp','copy')+tool('rm','x')+'</div>'
      +'</div>'
      +'<div class="kzc-fieldrow__opts" hidden><span class="kzc-label"></span><div class="kzc-itemlist" data-name="kzc-fld-opt" data-max="31" data-label="'+esc(t('Option'))+'"></div></div>'
      +'<details class="kzc-fieldrow__adv"><summary>'+esc(t('Advanced'))+'</summary><div class="kzc-fieldrow__advgrid">'
      +'<label class="kzc-fieldrow__advkey"><span>'+esc(t('Key'))+'</span><input class="kzc-input kzc-fieldrow__key" type="text" maxlength="64"></label>'
      +'<span class="kzc-fieldrow__mm"><label><span>'+esc(t('Min'))+'</span><input class="kzc-input kzc-fieldrow__min" type="number" step="any"></label>'
      +'<label><span>'+esc(t('Max'))+'</span><input class="kzc-input kzc-fieldrow__max" type="number" step="any"></label></span>'
      +'</div></details>'
      +'<p class="kzc-fieldrow__err kzc-field-error" role="alert" hidden></p></div>').firstElementChild;
    row._src=src||null;
    const q=s=>row.querySelector(s);
    const labelInp=q('.kzc-fieldrow__label'),typeSel=q('.kzc-fieldrow__type'),keyInp=q('.kzc-fieldrow__key'),
      reqCb=q('.kzc-fieldrow__req input'),minInp=q('.kzc-fieldrow__min'),maxInp=q('.kzc-fieldrow__max');
    q('.kzc-fieldrow__opts .kzc-label').textContent=t('Options');
    mountItemList(q('.kzc-fieldrow__opts .kzc-itemlist'),src?src.options:null);
    const applyType=()=>{q('.kzc-fieldrow__opts').hidden=!isChoiceType(typeSel.value);q('.kzc-fieldrow__mm').hidden=typeSel.value!=='number';};
    typeSel.addEventListener('change',applyType);
    // Auto-slug the key from the label until the user touches the key field;
    // clearing the key input re-arms auto-derivation.
    let keyDirty=!!(src&&src.key);
    labelInp.addEventListener('input',()=>{if(!keyDirty)keyInp.value=slugifyKey(labelInp.value);});
    keyInp.addEventListener('input',()=>{keyDirty=keyInp.value!=='';});
    if(src){
      labelInp.value=src.label||'';typeSel.value=FTYPE_LABELS[src.type]?src.type:'short_text';
      reqCb.checked=!!src.required;keyInp.value=src.key||'';
      if(src.min!=null)minInp.value=src.min;if(src.max!=null)maxInp.value=src.max;
    }
    applyType();
    if(locked){
      row.querySelectorAll('input,select,button').forEach(c=>{c.disabled=true;});
      q('.kzc-fieldrow__tools').hidden=true;
    }else{
      q('[data-mv="up"]').addEventListener('click',e=>{if(row.previousElementSibling)list.insertBefore(row,row.previousElementSibling);refresh();e.currentTarget.focus();});
      q('[data-mv="dn"]').addEventListener('click',e=>{if(row.nextElementSibling)list.insertBefore(row.nextElementSibling,row);refresh();e.currentTarget.focus();});
      q('[data-mv="cp"]').addEventListener('click',()=>{const d=addField(snapshot(row),false);row.after(d);d.querySelector('.kzc-fieldrow__label').focus();});
      q('[data-mv="rm"]').addEventListener('click',()=>{const nxt=row.nextElementSibling||row.previousElementSibling;row.remove();refresh();(nxt?nxt.querySelector('.kzc-fieldrow__label'):addBtn).focus();});
    }
    list.appendChild(row);refresh();
    if(focus)labelInp.focus();
    return row;
  };
  const snapshot=r=>({key:r.querySelector('.kzc-fieldrow__key').value,label:r.querySelector('.kzc-fieldrow__label').value,
    type:r.querySelector('.kzc-fieldrow__type').value,required:r.querySelector('.kzc-fieldrow__req input').checked,
    options:[...r.querySelectorAll('.kzc-fieldrow__opts input')].map(i=>i.value).filter(Boolean),
    min:r.querySelector('.kzc-fieldrow__min').value,max:r.querySelector('.kzc-fieldrow__max').value,
    showIf:r._src?r._src.showIf:null});
  const refresh=()=>{[...list.children].forEach((r,i)=>{
    r.querySelector('.kzc-fieldrow__num').textContent=i+1;
    const n=t('Field')+' '+(i+1);
    r.querySelector('.kzc-fieldrow__label').setAttribute('aria-label',n+' — '+t('Label'));
    r.querySelector('.kzc-fieldrow__type').setAttribute('aria-label',n+' — '+t('Type'));
    r.querySelector('.kzc-fieldrow__req input').setAttribute('aria-label',n+' — '+t('required'));
    const tb={up:t('Move up'),dn:t('Move down'),cp:t('Duplicate'),rm:t('Remove')};
    r.querySelectorAll('[data-mv]').forEach(b=>{b.setAttribute('aria-label',n+' — '+tb[b.dataset.mv]);});
    r.querySelector('[data-mv="up"]').disabled=i===0;
    r.querySelector('[data-mv="dn"]').disabled=i===list.childElementCount-1;
  });};
  addBtn.addEventListener('click',()=>addField(null,true));
  /* Enter advances, never submits: label → next row (grow at the end),
   * option input → next option row, key/min/max → nothing (no premature
   * close). form[method=dialog] would otherwise swallow the dialog. */
  list.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.target.tagName!=='INPUT')return;
    e.preventDefault();
    const row=e.target.closest('.kzc-fieldrow');if(!row)return;
    if(e.target.classList.contains('kzc-fieldrow__label')){
      const nxt=row.nextElementSibling||addField(null,false);
      nxt.querySelector('.kzc-fieldrow__label').focus();
    }else{
      const ir=e.target.closest('.kzc-itemlist__row'),nr=ir&&ir.nextElementSibling;
      if(nr)nr.querySelector('input').focus();
    }
  });
  nameInp.addEventListener('keydown',e=>{
    if(e.key!=='Enter')return;e.preventDefault();
    const first=list.firstElementChild||addField(null,false);
    first.querySelector('.kzc-fieldrow__label').focus();
  });
  /* Validate on the cancelable click — invalid input vetoes the dialog
   * submit, paints the row error and focuses the first offender. */
  const nameErr=dlg.querySelector('#kzc-tb-name').closest('.kzc-field').querySelector('.kzc-field-error');
  const listErr=dlg.querySelector('.kzc-fieldlist__err');
  dlg.querySelector('.kzc-dialog__actions .kzc-btn--primary').addEventListener('click',e=>{
    let first=null;
    nameErr.hidden=true;nameInp.removeAttribute('aria-invalid');
    if(!nameInp.value.trim()){nameInp.setAttribute('aria-invalid','true');nameErr.textContent=t('Enter a name.');nameErr.hidden=false;first=nameInp;}
    const rows=[...list.children];
    rows.forEach(r=>{
      const er=r.querySelector('.kzc-fieldrow__err');er.hidden=true;er.textContent='';
      const li=r.querySelector('.kzc-fieldrow__label');li.removeAttribute('aria-invalid');
      if(!li.value.trim()){li.setAttribute('aria-invalid','true');er.textContent=t('Enter a label for this field.');er.hidden=false;first=first||li;return;}
      if(isChoiceType(r.querySelector('.kzc-fieldrow__type').value)
        &&![...r.querySelectorAll('.kzc-fieldrow__opts input')].some(i=>i.value.trim())){
        const oi=r.querySelector('.kzc-fieldrow__opts input');oi.setAttribute('aria-invalid','true');
        er.textContent=t('A choice field needs at least one option.');er.hidden=false;first=first||oi;}
    });
    listErr.hidden=!!rows.length;
    if(!rows.length){listErr.textContent=t('Add at least one field.');listErr.hidden=false;first=first||addBtn;}
    if(first){e.preventDefault();first.focus();}
  });
  nameInp.addEventListener('input',()=>{nameInp.removeAttribute('aria-invalid');nameErr.hidden=true;});
  list.addEventListener('input',e=>{e.target.removeAttribute&&e.target.removeAttribute('aria-invalid');
    const row=e.target.closest&&e.target.closest('.kzc-fieldrow');
    if(row)row.querySelector('.kzc-fieldrow__err').hidden=true;
    listErr.hidden=true;});
  /* Keys resolve at collect time: slugify + dedupe (_2 suffix) — a hand-typed
   * duplicate or invalid key can never reach the API. showIf/min/max survive
   * through row._src so edit/duplicate round-trips lose nothing. */
  dlg.addEventListener('close',()=>{
    if(dlg.returnValue!=='ok'){res(null);dlg.remove();return;}
    const taken={};
    const fields=[...list.children].map(r=>{
      const q=s=>r.querySelector(s);
      const type=q('.kzc-fieldrow__type').value,src=r._src||{};
      const label=q('.kzc-fieldrow__label').value.trim();
      const base=slugifyKey(q('.kzc-fieldrow__key').value)||slugifyKey(label)||'field';
      let key=base,n=2;while(taken[key])key=(base.slice(0,60)+'_'+(n++)).slice(0,64);
      taken[key]=true;
      const num=s=>{const v=parseFloat(s);return s!==''&&Number.isFinite(v)?v:null;};
      const numAttr=a=>typeof a==='number'&&Number.isFinite(a)?a:null;
      return {key,type,label,required:q('.kzc-fieldrow__req input').checked,
        options:isChoiceType(type)?[...q('.kzc-fieldrow__opts').querySelectorAll('input')].map(i=>i.value.trim()).filter(Boolean):[],
        showIf:src.showIf??null,
        min:type==='number'?num(q('.kzc-fieldrow__min').value):numAttr(src.min),
        max:type==='number'?num(q('.kzc-fieldrow__max').value):numAttr(src.max)};
    });
    res({name:nameInp.value.trim(),fields});dlg.remove();
  });
  (opts.fields&&opts.fields.length?opts.fields:[null]).forEach(f=>addField(f,false));
  refresh();
  document.body.appendChild(dlg);dlg.showModal();
});}

/* Check-shell chrome (synced templates/common/*) renders the sidebar nav,
 * page header and live regions; the SPA only owns the view body inside
 * #kzc-staff-view. chrome() retitles the shell header + marks the active
 * nav item, then hands back a fresh body container. */
const TITLES={overview:()=>t('Overview'),inbox:()=>t('Messages'),board:()=>t('Tasks'),intake:()=>t('Intake'),requests:()=>t('Requests'),orgs:()=>t('Clients'),uploads:()=>t('Uploads'),holds:()=>t('Mail review'),forms:()=>t('Questionnaires'),people:()=>t('People'),settings:()=>t('Settings')};
const LEGACY_VIEW_IDS={requests:1,holds:1,forms:1}; // retired → intake tab (UX-11)
function markNav(active){
  if(LEGACY_VIEW_IDS[active])active='intake';
  document.querySelectorAll('#app-navigation .kzc-nav__link').forEach(a=>{
    let on=false;
    try{
      const u=new URL(a.href,location.origin);
      const v=u.searchParams.get('view');
      on=v!==null?u.pathname===INDEX_PATH&&v===active:u.pathname===location.pathname&&active==='settings';
    }catch(e){}
    a.classList.toggle('is-active',on);
    const li=a.closest('.kzc-nav__item');if(li)li.classList.toggle('is-active',on);
    if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
}
function chrome(active,title,lead,iconName,quiet){
  document.getElementById('kzc-staff')?.classList.remove('kzc-staff--chat');
  document.getElementById('app-content')?.classList.remove('kzc-staff--chat');
  const pt=document.getElementById('kzc-page-title');if(pt)pt.textContent=title;
  const pi=document.querySelector('.kzc-page-header__icon');
  if(pi)pi.innerHTML=icon(iconName||PAGE_ICONS[active]||'layout-grid','kzc-page-header__icon-svg');
  document.title=title+' — KanzleiCheck';
  let lp=document.querySelector('.kzc-page-header__lead');
  if(lead){
    if(!lp&&pt){lp=h('<p class="kzc-page-header__lead"></p>').firstElementChild;pt.closest('.kzc-page-header__text').appendChild(lp);}
    if(lp)lp.textContent=lead;
  }else if(lp)lp.remove();
  /* scope strip (Role · Timezone) belongs to the overview dashboard only —
   * server renders it just for that view; mirror the same rule on SPA nav. */
  const ss=document.querySelector('.kzc-scope-strip');
  if(active!=='overview'){if(ss)ss.style.display='none';}
  else if(ss)ss.style.display='';
  else{
    const head=document.querySelector('.kzc-page-header');
    const tz=document.getElementById('app-content')?.dataset.kzcTimezone||'';
    if(head){
      const strip=h('<div class="kzc-scope-strip"><span class="kzc-scope-strip__label">'+esc(t('Role'))+'</span><span class="kzc-badge kzc-badge--neutral kzc-scope-strip__badge"></span><span class="kzc-scope-strip__sep" aria-hidden="true">·</span><span class="kzc-scope-strip__label">'+esc(t('Timezone'))+'</span><span class="kzc-scope-strip__value"></span></div>').firstElementChild;
      strip.setAttribute('aria-label',t('Active session context'));
      strip.querySelector('.kzc-scope-strip__badge').textContent=ME_ADMIN?t('App admin'):t('Staff');
      strip.querySelector('.kzc-scope-strip__value').textContent=tz;
      head.appendChild(strip);
    }
  }
  markNav(active);
  // quiet refresh: hand back a DETACHED body — the old paint stays while the
  // view rebuilds off-DOM, then commitBody() swaps atomically. No skeleton
  // collapse, no scroll clamp, no header-action flicker (pa replaces anyway).
  if(quiet)return h('<div id="kzc-body"></div>').firstElementChild;
  pa([]); // clear page-header actions — each view mounts its own
  el.innerHTML='<div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div><div id="kzc-body"><p class="kzc-muted kzc-loading" id="kzc-loading" role="status"></p></div>';
  const ld=document.getElementById('kzc-loading');ld.textContent=t('Loading…');
  const body=document.getElementById('kzc-body');
  // instant feedback on every view switch: clear the loading placeholder on
  // the first real insert (covers success, error and early-return paths).
  const orig=body.appendChild.bind(body);
  let cleared=false;
  body.appendChild=n=>{if(!cleared){cleared=true;ld.remove();}return orig(n);};
  return body;
}
/* Quiet-mode chrome() returns a DETACHED #kzc-body — the old paint stays in
   place while the view rebuilds off-DOM, so the page never collapses to a
   Loading skeleton (the collapse is what flickered and clamped the scroll).
   Swap it in atomically at render end. seq guards the swap: a render that
   was superseded mid-flight must never paint stale content over a newer view. */
function commitBody(body,seq){
  if(seq!==VIEW_SEQ)return;
  const old=el.querySelector('#kzc-body');
  if(old===body)return; // skeleton path — body is already live
  if(old)el.replaceChild(body,old);else el.appendChild(body);
}

/* ── Overview ── */
async function vOverview(){
  const seq=++VIEW_SEQ;
  const r=await get('/api/portal/overview');
  if(seq!==VIEW_SEQ)return; // superseded — never chrome() over a newer view
  const body=chrome('overview',t('Overview'),t('Check unread messages, files waiting for review, and overdue requests.'));
  if(!r.success){body.appendChild(emptyErr(t('Could not load the overview.'),r.message||t('Please try again.')));return;}
  const su=await get('/api/portal/setup');
  if(seq!==VIEW_SEQ)return;
  if(su.success&&su.data&&su.data.setup&&!su.data.setup.done){
    const coach=h('<details class="kzc-callout kzc-callout--info kzc-collapsed-callout" open><summary class="kzc-callout__title"><span class="kzc-collapsed-callout__bulb" aria-hidden="true">'+icon('lightbulb')+'</span><span class="kzc-collapsed-callout__label"></span><span class="kzc-collapsed-callout__chevron" aria-hidden="true">'+icon('chevron-down')+'</span></summary><ul class="kzc-callout__body kzc-coach__list"></ul></details>').firstElementChild;
    coach.querySelector('.kzc-collapsed-callout__label').textContent=t('Initial setup');
    const ul=coach.querySelector('ul');
    if(!su.data.setup.preset)ul.appendChild(h('<li>'+esc(t('Choose an industry preset in Settings.'))+'</li>'));
    if(!su.data.setup.docsRoot)ul.appendChild(h('<li>'+esc(t('Set the documents root folder in Settings (create a folder in Files first).'))+'</li>'));
    if(!su.data.setup.orgs)ul.appendChild(h('<li>'+esc(t('Create your first client under Clients, or import a CSV.'))+'</li>'));
    body.appendChild(coach);
  }
  const s=r.data.stats;
  body.appendChild(h('<div class="kzc-stat-strip">'+[
    [s.unread,t('Unread messages'),'inbox','kzc-stat-tile--primary',t('open inbox')],
    [s.newUploads,t('Open uploads'),'intake','kzc-stat-tile--success',t('to review'),'files'],
    [s.overdueRequests,t('Overdue requests'),'requests','kzc-stat-tile--danger',t('needs follow-up')],
    [s.openApprovals,t('Open approvals'),'requests','kzc-stat-tile--warning',t('waiting on client')],
  ].map(([nv,l,v,c,meta,tab])=>'<button class="kzc-stat-tile '+c+'" data-v="'+v+'"'+(tab?' data-tab="'+tab+'"':'')+'><span class="kzc-stat-tile__label">'+esc(l)+'</span><span class="kzc-stat-tile__value">'+nv+'</span><span class="kzc-stat-tile__meta">'+esc(meta)+'</span></button>').join('')+'</div>'));
  body.querySelectorAll('.kzc-stat-tile').forEach(b=>b.onclick=()=>{
    const v=b.dataset.v,tab=b.dataset.tab||'';
    history.pushState({},'',INDEX_PATH+'?view='+v+(tab?'&tab='+tab:''));
    if(v==='intake')vIntake(tab||undefined);else (VIEWS[v]||vOverview)();
  });
  const q=r.data.queue||[];
  const c=card(t('Recently active'),t('Latest client conversations — unread first.'));
  if(q.length){
    const list=h('<div class="kzc-list"></div>').firstElementChild;
    q.slice(0,8).forEach(cv=>{
      const row=rowEl({icon:'inbox',title:cv.orgName||t('Client'),sub:cv.lastPreview||'',ariaLabel:(cv.orgName||t('Client'))+(cv.unread?', '+t('Unread messages')+': '+cv.unread:''),meta:cv.unread?[h(badge('info',String(cv.unread)))] : [],onClick:()=>openConv(cv.orgId,cv.orgName)});
      row.classList.add(cv.unread?'kzc-row--unread':'kzc-row--read');
      list.appendChild(row);
    });
    c.body.appendChild(list);
  }else c.body.appendChild(empty('check-circle',t('All done — no open items.'),t('New client messages, uploads and approvals will show up here.')));
  body.appendChild(c.card);
}

/* ── Messages (inbox + thread) ── */
let INBOX_Q='',INBOX_SHOW='open',INBOX_MINE=false;
/* "New message" — pick a client, land straight in the chat. The conv is
   created lazily server-side on first read/write; the picker only needs the
   org directory (page-capped — the search field narrows it). */
function pickChatOrg(){
  const picker=KZC.openDialog({title:t('New message'),
    body:'<div class="kzc-field"><label class="kzc-label" for="kzc-pickq">'+esc(t('Client'))+'</label><input id="kzc-pickq" class="kzc-input" type="search" autocomplete="off" placeholder="'+esc(t('Search name or reference…'))+'"></div>'
    +'<div class="kzc-docpick__list kzc-list"></div><p class="kzc-docpick__err kzc-field-error" role="alert" hidden></p>',cancelLabel:t('Close'),hideSubmit:true,noDirtyGuard:true});
  const dlg=picker.dialog; // click-to-pick
  const list=dlg.querySelector('.kzc-docpick__list'),errEl=dlg.querySelector('.kzc-docpick__err'),q=dlg.querySelector('#kzc-pickq');
  let seq=0,timer=null;
  const load=async()=>{
    if(!dlg.open)return;
    clearTimeout(timer);timer=null;
    const my=++seq;errEl.hidden=true;
    list.setAttribute('aria-busy','true');
    list.innerHTML='<p class="kzc-muted kzc-docpick__loading">'+esc(t('Loading…'))+'</p>';
    const r=await get('/api/portal/orgs'+(q.value.trim()?'?q='+encodeURIComponent(q.value.trim()):''));
    if(my!==seq||!dlg.open)return;
    list.innerHTML='';
    list.setAttribute('aria-busy','false');
    if(!r.success){errEl.hidden=false;errEl.textContent=r.message||t('Could not load clients — try again.');list.appendChild(btn(t('Please try again.'),load));return;}
    const orgs=((r.data&&r.data.orgs)||[]).filter(o=>o.state==='active');
    if(!orgs.length){list.appendChild(h('<p class="kzc-muted kzc-docpick__loading">'+esc(t('No clients match.'))+'</p>').firstElementChild);return;}
    orgs.forEach(o=>list.appendChild(rowEl({icon:'users',title:o.name,sub:[o.ref,o.appOn?null:t('Portal off')].filter(Boolean).join(' · '),ariaLabel:o.name,onClick:()=>{picker.close();openConv(o.id,o.name);}})));
    if((r.data.total||0)>orgs.length)list.appendChild(h('<p class="kzc-muted" role="note">'+esc(t('More clients exist — refine the search to find them.'))+'</p>').firstElementChild);
  };
  q.addEventListener('input',()=>{clearTimeout(timer);seq++;list.setAttribute('aria-busy','true');list.innerHTML='<p class="kzc-muted kzc-docpick__loading">'+esc(t('Loading…'))+'</p>';timer=setTimeout(load,250);});
  q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(timer){load();return;}const first=list.querySelector('.kzc-row');if(first)first.click();}});
  dlg.addEventListener('close',()=>{clearTimeout(timer);seq++;dlg.remove();});
  load();q.focus();
}
async function vInbox(){
  VIEW_SEQ++;
  const body=chrome('inbox',t('Messages'),t('Client chats — replies go out as portal messages.'));
  pa([{label:t('New message'),icon:'plus',primary:true,onClick:pickChatOrg}]);
  /* §3.6c recipe B — two labelled pill bars (what to show, whose chats).
     pillGroup fires onSelect once on install, which runs the first load. */
  const flt=h('<div class="kzc-quick-filters">'
    +'<span id="kzc-inbox-show-l" class="kzc-quick-filters__label">'+esc(t('Show'))+'</span>'
    +'<div class="kzc-filter-bar" role="radiogroup" aria-labelledby="kzc-inbox-show-l">'
    +'<button type="button" class="kzc-filter" data-value="open"'+(INBOX_SHOW==='open'?' aria-pressed="true"':'')+'>'+esc(t('Open'))+'</button>'
    +'<button type="button" class="kzc-filter" data-value="archived"'+(INBOX_SHOW==='archived'?' aria-pressed="true"':'')+'>'+esc(t('Archived'))+'</button>'
    +'<button type="button" class="kzc-filter" data-value="all"'+(INBOX_SHOW==='all'?' aria-pressed="true"':'')+'>'+esc(t('All'))+'</button></div>'
    +'<span id="kzc-inbox-mine-l" class="kzc-quick-filters__label">'+esc(t('Clients'))+'</span>'
    +'<div class="kzc-filter-bar" role="radiogroup" aria-labelledby="kzc-inbox-mine-l">'
    +'<button type="button" class="kzc-filter" data-value=""'+(!INBOX_MINE?' aria-pressed="true"':'')+'>'+esc(t('All clients'))+'</button>'
    +'<button type="button" class="kzc-filter" data-value="mine"'+(INBOX_MINE?' aria-pressed="true"':'')+'>'+esc(t('Mine'))+'</button></div>'
    +'</div>').firstElementChild;
  body.appendChild(flt);
  const sgrid=h('<div class="kzc-filter-grid kzc-filter-grid--search"><div class="kzc-field"><label class="kzc-label" for="kzc-inbox-q">'+esc(t('Search'))+'</label><input type="search" id="kzc-inbox-q" class="kzc-input" autocomplete="off" placeholder="'+esc(t('Search name or client number…'))+'"></div></div>').firstElementChild;
  sgrid.querySelector('#kzc-inbox-q').value=INBOX_Q;
  body.appendChild(sgrid);
  const list=h('<div class="kzc-list"></div>').firstElementChild;
  body.appendChild(list);
  let loadSeq=0,qTimer=null;
  const load=async()=>{
    const seq=++loadSeq,vseq=VIEW_SEQ;
    list.setAttribute('aria-busy','true');
    list.innerHTML='<p class="kzc-muted kzc-docpick__loading">'+esc(t('Loading…'))+'</p>';
    const r=await get('/api/portal/inbox?'+(INBOX_MINE?'mine=1&':'')+(INBOX_Q.length>=2?'q='+encodeURIComponent(INBOX_Q):''));
    if(seq!==loadSeq||vseq!==VIEW_SEQ)return; // superseded — never paint stale
    list.innerHTML='';
    list.setAttribute('aria-busy','false');
    if(!r.success){const error=emptyErr(t('Could not load conversations.'),r.message||t('Please try again.')).firstElementChild;error.setAttribute('role','alert');error.appendChild(btn(t('Please try again.'),load));list.appendChild(error);return;}
    let convs=r.data.conversations||[];
    if(INBOX_SHOW!=='all')convs=convs.filter(cv=>(cv.state==='archived')===(INBOX_SHOW==='archived'));
    if(!convs.length){
      const searching=INBOX_Q.length>=2;
      const es=empty('inbox',
        searching?t('No chats match your search.'):(INBOX_SHOW==='archived'?t('No archived chats.'):t('No open chats.')),
        searching?t('Try different words, or check the other filters.'):t('Client messages land here once a portal user writes to you — or start one yourself.')).firstElementChild;
      if(searching||INBOX_MINE||INBOX_SHOW!=='open'){
        const cta=btn(t('Clear filters'),()=>{INBOX_Q='';INBOX_SHOW='open';INBOX_MINE=false;vInbox();});
        cta.classList.add('kzc-empty-state__cta');
        es.appendChild(cta);
      }
      list.appendChild(es);
      return;
    }
    convs.forEach(cv=>{
      const meta=[];
      if(cv.unread)meta.push(h(badge('info',String(cv.unread))));
      if(cv.state==='archived')meta.push(h(badge('neutral',t('Archived'))));
      const row=rowEl({icon:'inbox',title:cv.orgName,sub:(cv.lastAuthorName?cv.lastAuthorName+': ':'')+(cv.lastPreview||''),ariaLabel:cv.orgName+(cv.unread?', '+t('Unread messages')+': '+cv.unread:'')+(cv.state==='archived'?', '+t('archived'):''),meta,onClick:()=>openConv(cv.orgId,cv.orgName)});
      row.classList.add(cv.unread?'kzc-row--unread':'kzc-row--read');
      if(cv.state==='archived')row.classList.add('kzc-row--archived');
      list.appendChild(row);
    });
  };
  sgrid.querySelector('#kzc-inbox-q').addEventListener('input',e=>{clearTimeout(qTimer);loadSeq++;INBOX_Q=e.target.value.trim();list.setAttribute('aria-busy','true');list.innerHTML='<p class="kzc-muted kzc-docpick__loading">'+esc(t('Loading…'))+'</p>';qTimer=setTimeout(load,300);});
  const bars=flt.querySelectorAll('.kzc-filter-bar');
  window.CheckViewComponents.pillGroup(bars[0],v=>{INBOX_SHOW=v;load();});
  window.CheckViewComponents.pillGroup(bars[1],v=>{INBOX_MINE=(v==='mine');load();});
}
/* Exactly ONE self-rescheduling chain per conversation generation:
   - CONV_GEN invalidates orphan chains on re-open/view-switch (a stale
     chain must die, not keep polling into a detached or recycled box).
   - CONV_BUSY holds the generation currently in flight: a caller on the
     SAME generation coalesces via WANT (a send marks WANT and the
     finishing pull runs ONE fresh pull — never a second parallel chain,
     poller_chain_fork_duplicate_render); a NEWER generation always fetches
     immediately — the superseded response is dropped on arrival anyway.
   - the painted-org check (o!==CONV_ORG) drops cross-org responses before
     they can paint or corrupt CONV_LAST (stale_response_render_clobber). */
let CONV_ORG=null,CONV_LAST=0,CONV_TIMER=null,CONV_BUSY=0,CONV_WANT=false,CONV_GEN=0,CONV_MARKED=0;
/* TW-07 composer: the toolbar writes the whitelisted markers (*b*, _i_,
   `code`, bare URLs) into the textarea — source text stays plain, the
   server renders bodyHtml on read. Buttons + typed markers produce the
   same source, so both paths round-trip identically. */
function fmtToolbar(ta){
  const bar=h('<div class="kzc-fmt" role="toolbar"></div>').firstElementChild;
  bar.setAttribute('aria-label',t('Text formatting'));
  const wrap=(pre,post)=>()=>{
    const s=ta.selectionStart,e=ta.selectionEnd,v=ta.value,sel=v.slice(s,e);
    ta.value=v.slice(0,s)+pre+sel+post+v.slice(e);
    ta.dispatchEvent(new Event('input'));
    ta.focus();
    ta.setSelectionRange(sel?s+pre.length:s+pre.length,sel?s+pre.length+sel.length:s+pre.length);
  };
  const tb=(key,label,inner,fn)=>{const b=document.createElement('button');b.type='button';b.className='kzc-fmt__btn';b.dataset.fmt=key;b.setAttribute('aria-label',label);b.title=label;b.innerHTML=inner;b.addEventListener('click',fn);bar.appendChild(b);return b;};
  tb('bold',t('Bold'),'<b aria-hidden="true">B</b>',wrap('*','*'));
  tb('italic',t('Italic'),'<i aria-hidden="true">I</i>',wrap('_','_'));
  return bar;
}
/* TW-08 staff share: pick an org document by drilling through the live
   tree — same per-level API the org documents card uses (FM-02/FM-03
   confinement is server-side; the picker just browses). */
async function pickOrgDoc(orgId){return new Promise(res=>{
  let done=false;
  const dlg=dlgShell(t('Share a document'),'<div class="kzc-docpick"><div class="kzc-crumbs kzc-docpick__crumbs" aria-label="'+esc(t('Folders'))+'"></div><div class="kzc-docpick__list kzc-list"></div><p class="kzc-docpick__err kzc-field-error" role="alert" hidden></p></div>',t('Close'));
  const list=dlg.querySelector('.kzc-docpick__list'),crumbs=dlg.querySelector('.kzc-docpick__crumbs'),errEl=dlg.querySelector('.kzc-docpick__err');
  dlg.querySelector('.kzc-btn--primary').hidden=true; // click-to-pick — no confirm step
  dlg.querySelector('.kzc-dialog__cancel').textContent=t('Close');
  async function load(p){
    errEl.hidden=true;list.innerHTML='<p class="kzc-muted kzc-docpick__loading">'+esc(t('Loading…'))+'</p>';
    const r=await get('/api/portal/orgs/'+orgId+'/documents'+(p?'?path='+encodeURIComponent(p):''));
    if(!r.success){list.innerHTML='';errEl.hidden=false;errEl.textContent=r.message||t('Could not load the folder.');return;}
    crumbs.innerHTML='';
    const mk=(label,pp)=>{crumbs.appendChild(btn(label,()=>load(pp),{sm:true,variant:'ghost'}));};
    mk(t('All documents'),'');
    const segs=(p||'').split('/').filter(Boolean);
    segs.forEach((seg,i)=>{crumbs.appendChild(document.createTextNode(' / '));mk(seg,segs.slice(0,i+1).join('/'));});
    list.innerHTML='';
    (r.data.folders||[]).forEach(fo=>list.appendChild(rowEl({icon:'folder',title:fo.name,sub:t('Folder'),ariaLabel:fo.name,onClick:()=>load(fo.path)})));
    (r.data.files||[]).forEach(fl=>list.appendChild(rowEl({icon:'file-text',title:fl.name,ariaLabel:fl.name,onClick:()=>{done=true;res({nodeId:fl.id,name:fl.name});dlg.close('');}})));
    if(!list.children.length)list.appendChild(h('<p class="kzc-muted kzc-docpick__loading">'+esc(t('This folder is empty.'))+'</p>').firstElementChild);
  }
  dlg.addEventListener('close',()=>{if(!done)res(null);dlg.remove();});
  document.body.appendChild(dlg);dlg.showModal();load('');
});}
/* Task mention: staff picks a task, we insert the `task:{id}` token the
   server whitelist unfurls into a chip — the user never learns syntax. */
async function pickOrgTask(orgId,ta){
  const r=await get('/api/portal/board?orgId='+orgId).catch(()=>null);
  if(!r||!r.success){err(t('Could not load tasks — try again.'));return;}
  const cards=[];const cols=(r.data&&r.data.columns)||{};
  Object.keys(cols).forEach(st=>(cols[st].cards||[]).forEach(cd=>cards.push({cd,label:cols[st].label||st})));
  if(!cards.length){status(t('This client has no tasks yet.'));return;}
  const dlg=dlgShell(t('Mention a task'),'<div class="kzc-docpick__list kzc-list"></div>',t('Cancel'));
  const pk=dlg.querySelector('.kzc-btn--primary');if(pk)pk.hidden=true;
  const list=dlg.querySelector('.kzc-docpick__list');
  cards.forEach(({cd,label})=>list.appendChild(rowEl({icon:'clipboard-list',title:cd.title,sub:label,ariaLabel:cd.title,onClick:()=>{
    const s=ta.selectionStart,v=ta.value;
    ta.value=v.slice(0,s)+'task:'+cd.id+' '+v.slice(ta.selectionEnd);
    ta.dispatchEvent(new Event('input'));
    ta.focus();dlg.close('');dlg.remove();
  }})));
  dlg.addEventListener('close',()=>dlg.remove());
  document.body.appendChild(dlg);dlg.showModal();
}
/* ── UX-01..UX-06 staff chat furniture (mirror of the portal row builder) ── */
const SCONV_STATE={day:'',unreadDone:false,lastRead:0,windowed:false,pinnedCount:0,latestPinned:null,pinnedList:[],archived:false,lastMsg:null,serverLast:null,away:0,guestLastRead:0};
const STAFF_MSGS=new Map();
const SC_PREVIEW_MIMES=['image/png','image/jpeg','image/webp','image/gif'];
const sDayKey=iso=>{const d=new Date(iso);return isNaN(d)?'':d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const sDayLabel=iso=>{const d=new Date(iso);return sDayKey(iso)===sDayKey(new Date().toISOString())?t('Today'):d.toLocaleDateString(undefined,{weekday:'long',year:'numeric',month:'long',day:'numeric'});};
function sAttachCard(orgId,m){
  const meta=m.attach||{name:t('Attachment'),size:0,mime:''};
  const url=base+'/api/portal/orgs/'+orgId+'/chat/files/'+m.id;
  const card=h('<div class="kzc-msg__attachcard"></div>').firstElementChild;
  if(SC_PREVIEW_MIMES.indexOf(meta.mime)!==-1){const img=h('<img class="kzc-msg__attachimg" alt="" loading="lazy">').firstElementChild;img.alt=meta.name;img.src=url;card.appendChild(img);}
  const a=document.createElement('a');a.className='kzc-msg__attach';a.innerHTML=icon('paperclip');a.target='_blank';a.rel='noopener';a.href=url;
  const nm=document.createElement('span');nm.className='kzc-msg__attachname';nm.textContent=meta.name;
  // `Docs` only exists on the portal face — bare access throws here.
  const sz=document.createElement('span');sz.className='kzc-msg__attachsize kzc-muted';sz.textContent=meta.size?Math.ceil(meta.size/1024)+' KB':'';
  a.appendChild(nm);a.appendChild(sz);card.appendChild(a);
  return card;
}
function sOpenPhoto(url,name){
  const dlg=document.createElement('dialog');
  dlg.className='kzc-dialog kzc-photo';
  dlg.innerHTML='<form method="dialog" class="kzc-dialog__form"><div class="kzc-dialog__head"><h2 class="kzc-dialog__title"></h2><button type="button" class="kzc-dialog__close" aria-label="'+esc(t('Close'))+'">'+icon('x')+'</button></div><div class="kzc-dialog__body"></div><div class="kzc-dialog__actions"></div></form>';
  dlg.querySelector('.kzc-dialog__title').textContent=name||t('Attachment');
  const img=document.createElement('img');
  img.className='kzc-photo__img';
  img.alt=name||t('Attachment');
  img.src=url;
  dlg.querySelector('.kzc-dialog__body').appendChild(img);
  const a=document.createElement('a');
  a.className='kzc-btn kzc-btn--primary';
  a.href=url;
  a.textContent=t('Download');
  dlg.querySelector('.kzc-dialog__actions').appendChild(a);
  dlg.querySelector('.kzc-dialog__close').addEventListener('click',()=>dlg.close(''));
  dlg.addEventListener('close',()=>dlg.remove());
  document.body.appendChild(dlg);
  dlg.showModal();
}
function sPhotoButton(orgId,m){
  const meta=m.attach||{name:t('Attachment')};
  const url=base+'/api/portal/orgs/'+orgId+'/chat/files/'+m.id;
  const b=document.createElement('button');
  b.type='button';
  b.className='kzc-msg__photo';
  b.setAttribute('aria-label',meta.name||t('Attachment'));
  const img=document.createElement('img');
  img.alt='';
  img.loading='lazy';
  img.src=url;
  b.appendChild(img);
  b.addEventListener('click',()=>sOpenPhoto(url,meta.name||t('Attachment')));
  return b;
}
function sIsPhoto(m){
  return !!(m.attach&&SC_PREVIEW_MIMES.indexOf(m.attach.mime)!==-1);
}
function sMsgRow(orgId,m,opts){
  opts=opts||{};
  m.mine=m.kind==='staff';
  const mine=m.mine;
  const row=h('<div class="kzc-msg'+(mine?' kzc-msg--mine':'')+(m.kind==='system'?' kzc-msg--system':'')+(m.pinned?' kzc-msg--pinned':'')+'"><div class="kzc-msg__quote" hidden></div><div class="kzc-msg__body"></div><div class="kzc-msg__meta"></div></div>').firstElementChild;
  if(typeof m.id==='number'&&m.id>0)row.dataset.msgId=String(m.id);
  row.classList.add(opts.grouped?'kzc-msg--cont':'kzc-msg--run');
  if(opts.showName){
    const label=(window.KzcChatTranscript&&KzcChatTranscript.displayName(m))||m.authorName||t('Client');
    if(label){
      const who=document.createElement('span');
      who.className='kzc-msg__who';
      who.textContent=label;
      row.insertBefore(who,row.firstChild);
    }
  }
  if(m.reply_to){const q=row.querySelector('.kzc-msg__quote');q.hidden=false;const who=(m.reply_to.authorKind==='staff'?t('Office'):t('Client'))+': ';if(window.KZCChatPaint){q.innerHTML=esc(who)+KZCChatPaint.render(m.reply_to.preview||'');}else{q.textContent=who+(m.reply_to.preview||'');}}
  const bb=row.querySelector('.kzc-msg__body');
  const photo=sIsPhoto(m);
  if(photo)row.insertBefore(sPhotoButton(orgId,m),bb);
  if(m.bodyHtml){bb.innerHTML=m.bodyHtml;/* server whitelist render (TW-07) */}
  else if((m.body||'').trim())bb.textContent=m.body;
  else if(photo)bb.hidden=true;
  bb.querySelectorAll('.kzc-task-chip').forEach(chip=>{
    chip.style.cursor='pointer';chip.title=t('Open task');
    chip.onclick=()=>{const tid=+chip.dataset.taskId;if(tid&&typeof openTaskDetail==='function')openTaskDetail(tid);};
  });
  if((m.uploadId||m.fileId)&&!photo)bb.appendChild(sAttachCard(orgId,m));
  const meta=row.querySelector('.kzc-msg__meta');
  if(m.kind!=='system'){
    const d=new Date(m.createdAt);
    if(!isNaN(d.getTime())){
      const time=document.createElement('time');
      time.className='kzc-msg__time';
      time.dateTime=typeof m.createdAt==='string'?m.createdAt:'';
      const full=d.toLocaleString();
      time.textContent=d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});
      time.title=full;
      time.setAttribute('aria-label',full);
      meta.appendChild(time);
    }
    const receipt=document.createElement('span');
    receipt.className='kzc-msg__receipt';
    receipt.hidden=true;
    meta.appendChild(receipt);
    if(opts.tail!==false)row.classList.add('kzc-msg--tail');
  }
  if(m.pinned){
    const flag=document.createElement('div');
    flag.className='kzc-msg__pinned';
    flag.innerHTML=icon('pin');
    const lab=document.createElement('span');
    lab.textContent=t('Pinned');
    flag.appendChild(lab);
    row.insertBefore(flag,row.firstChild);
  }
  if(m.kind==='system')return row;
  const doReply=()=>{if(window.__KZC_SET_REPLY)window.__KZC_SET_REPLY({id:m.id,preview:(m.body||'').slice(0,80)});const ta=document.getElementById('kzc-cm');if(ta)ta.focus();};
  const msgItems=[
    {id:'reply',label:t('Reply'),onPick:doReply},
    {id:'copy',label:t('Copy text'),onPick:async()=>{try{await navigator.clipboard.writeText(m.body||'');status(t('Copied'));}catch(e){status(t('Could not copy — select the text and copy it yourself.'));}}},
  ];
  if(m.uploadId||m.fileId){
    const fileUrl=base+'/api/portal/orgs/'+orgId+'/chat/files/'+m.id;
    msgItems.push({id:'download',label:t('Download'),onPick:()=>{const a=document.createElement('a');a.href=fileUrl;a.rel='noopener';document.body.appendChild(a);a.click();a.remove();}});
  }
  msgItems.push({id:'pin',label:m.pinned?t('Unpin'):t('Pin'),onPick:async()=>{
        const r=await put('/api/portal/orgs/'+orgId+'/messages/'+m.id+'/pin',{pinned:m.pinned?0:1}).catch(()=>({success:false}));
        if(!r.success){err(t('Could not save — try again.'));return;}
        m.pinned=!m.pinned;
        const kept=(SCONV_STATE.pinnedList||[]).filter(x=>x&&x.id!==m.id);
        if(m.pinned)kept.unshift({id:m.id,body:m.body||''});
        SCONV_STATE.pinnedList=kept;
        SCONV_STATE.pinnedCount=kept.length;
        SCONV_STATE.latestPinned=kept[0]||null;
        sPaintPins(orgId);
        const time=row.querySelector('time');
        row.replaceWith(sMsgRow(orgId,m,{grouped:row.classList.contains('kzc-msg--cont'),showName:!!row.querySelector('.kzc-msg__who'),tail:!time||!time.hidden}));
        pullConv(CONV_GEN);
      }});
  const kb=window.CheckViewComponents.kebabMenu({
    className:'kzc-kebab',label:t('Message actions'),
    items:msgItems});
  kb.el.querySelector('button').addEventListener('click',()=>{
    const menu=kb.el.querySelector('.kzc-kebab-menu');
    if(!menu||menu.hidden)return;
    requestAnimationFrame(()=>{
      menu.classList.remove('kzc-kebab-menu--up');
      const box=document.getElementById('kzc-msgs');
      const limit=box?box.getBoundingClientRect().bottom:window.innerHeight;
      if(menu.getBoundingClientRect().bottom>Math.min(window.innerHeight,limit)-8)menu.classList.add('kzc-kebab-menu--up');
    });
  });
  row.appendChild(kb.el);
  return row;
}
function sPrevBubble(box){
  let n=box.lastElementChild;
  while(n&&!n.classList.contains('kzc-msg'))n=n.previousElementSibling;
  return n;
}
function sPaintMsg(box,orgId,m){
  m.mine=m.kind==='staff';
  const k=window.KzcChatTranscript?KzcChatTranscript.dayKey(m.createdAt):sDayKey(m.createdAt);
  const dayBreak=!!(k&&SCONV_STATE.day!==k);
  if(dayBreak){SCONV_STATE.day=k;box.appendChild(h('<div class="kzc-daysep" role="separator"><span class="kzc-daysep__label">'+esc(sDayLabel(m.createdAt))+'</span></div>').firstElementChild);}
  let unreadBreak=false;
  if(!SCONV_STATE.unreadDone&&SCONV_STATE.lastRead&&m.id>SCONV_STATE.lastRead&&m.kind!=='staff'){
    unreadBreak=true;
    SCONV_STATE.unreadDone=true;
    box.appendChild(h('<div class="kzc-unread" role="separator"><span class="kzc-unread__label">'+esc(t('New messages'))+'</span></div>').firstElementChild);
  }
  const plan=window.KzcChatTranscript?KzcChatTranscript.step(SCONV_STATE.lastMsg,m,{dayBreak:dayBreak,unreadBreak:unreadBreak}):{grouped:false,showName:!m.mine&&m.kind!=='system',clearPrevTime:false};
  if(plan.clearPrevTime){
    const prev=sPrevBubble(box);
    if(prev)prev.classList.remove('kzc-msg--tail');
  }
  if(typeof m.id==='number'&&m.id>0)STAFF_MSGS.set(m.id,m);
  box.appendChild(sMsgRow(orgId,m,{grouped:plan.grouped,showName:plan.showName,tail:true}));
  SCONV_STATE.lastMsg=m;
  SCONV_STATE.serverLast=m;
}
function sPaintReceipts(box){
  if(!box||!window.KzcChatTranscript)return;
  box.querySelectorAll('.kzc-msg__receipt').forEach(el=>{el.hidden=true;el.textContent='';});
  box.querySelectorAll('.kzc-msg--mine.kzc-msg--tail').forEach(row=>{
    const slot=row.querySelector('.kzc-msg__receipt');
    if(!slot)return;
    const kind=KzcChatTranscript.receipt(row.dataset.msgId,SCONV_STATE.guestLastRead,false);
    if(kind==='read'){slot.hidden=false;slot.textContent=t('Read');}
  });
}
async function sJumpToMsg(box,orgId,msgId){
  const r=await get('/api/portal/orgs/'+orgId+'/messages?around='+msgId).catch(()=>null);
  if(!r||!r.success||!r.data||!r.data.messages){status(t('Could not open that message — it may have been removed.'));return;}
  box.innerHTML='';SCONV_STATE.day='';SCONV_STATE.unreadDone=true;SCONV_STATE.windowed=true;SCONV_STATE.lastMsg=null;SCONV_STATE.serverLast=null;
  r.data.messages.forEach(m=>sPaintMsg(box,orgId,m));
  sPaintReceipts(box);
  const anchor=box.querySelector('[data-msg-id="'+CSS.escape(String(msgId))+'"]');
  if(anchor){anchor.classList.add('kzc-msg--hl');anchor.scrollIntoView({block:'center'});setTimeout(()=>anchor.classList.remove('kzc-msg--hl'),2400);}
  const pill=document.getElementById('kzc-latest');if(pill){pill.hidden=false;pill.textContent=t('↓ Latest');}
}
function sPinPreview(m){
  return m&&typeof m.body==='string'?m.body.replace(/\s+/g,' ').trim():'';
}
function sPaintPins(orgId){
  const bar=document.getElementById('kzc-pinbar');
  if(!bar)return;
  const list=(SCONV_STATE.pinnedList||[]).filter(m=>m&&typeof m.id==='number'&&m.id>0);
  bar.replaceChildren();
  bar.hidden=list.length<1;
  if(bar.hidden)return;
  list.forEach(m=>{
    const raw=sPinPreview(m);
    const text=(raw||t('Pinned')).slice(0,120);
    const row=document.createElement('div');
    row.className='kzc-pinbar__row';
    row.dataset.msgId=String(m.id);
    const jump=document.createElement('button');
    jump.type='button';
    jump.className='kzc-pinbar__jump';
    const ic=document.createElement('span');
    ic.className='kzc-pinbar__ic';
    ic.setAttribute('aria-hidden','true');
    ic.innerHTML=icon('pin');
    const txt=document.createElement('span');
    txt.className='kzc-pinbar__txt';
    txt.textContent=text;
    jump.appendChild(ic);
    jump.appendChild(txt);
    jump.setAttribute('aria-label',t('Pinned')+(raw?': '+raw.slice(0,120):''));
    const x=document.createElement('button');
    x.type='button';
    x.className='kzc-pinbar__unpin';
    x.setAttribute('aria-label',t('Unpin'));
    x.innerHTML=icon('x');
    x.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();sUnpin(orgId,m.id);});
    row.appendChild(jump);
    row.appendChild(x);
    bar.appendChild(row);
  });
}
async function sUnpin(orgId,id){
  const r=await put('/api/portal/orgs/'+orgId+'/messages/'+id+'/pin',{pinned:0}).catch(()=>({success:false}));
  if(!r.success){err(t('Could not save — try again.'));return;}
  const kept=(SCONV_STATE.pinnedList||[]).filter(x=>x&&x.id!==id);
  SCONV_STATE.pinnedList=kept;
  SCONV_STATE.pinnedCount=kept.length;
  SCONV_STATE.latestPinned=kept[0]||null;
  sPaintPins(orgId);
  const row=document.querySelector('#kzc-msgs [data-msg-id="'+CSS.escape(String(id))+'"]');
  const m=STAFF_MSGS.get(id);
  if(m&&row){
    m.pinned=false;
    const time=row.querySelector('time');
    row.replaceWith(sMsgRow(orgId,m,{grouped:row.classList.contains('kzc-msg--cont'),showName:!!row.querySelector('.kzc-msg__who'),tail:!time||!time.hidden}));
  }
  pullConv(CONV_GEN);
}
async function openConv(orgId,name){
  VIEW_SEQ++;
  if(CONV_TIMER){clearTimeout(CONV_TIMER);CONV_TIMER=null;}
  CONV_ORG=orgId;CONV_LAST=0;CONV_MARKED=0;
  STAFF_MSGS.clear();
  SCONV_STATE.day='';SCONV_STATE.unreadDone=false;SCONV_STATE.lastRead=0;SCONV_STATE.windowed=false;SCONV_STATE.pinnedCount=0;SCONV_STATE.latestPinned=null;SCONV_STATE.pinnedList=[];SCONV_STATE.archived=false;SCONV_STATE.lastMsg=null;SCONV_STATE.serverLast=null;SCONV_STATE.away=0;SCONV_STATE.guestLastRead=0;
  const gen=++CONV_GEN;
  const body=chrome('inbox',t('Chat')+' - '+name,t('The conversation with this client. They read it in the portal.'));
  // Search and download share the heading row with All messages.
  pa([{label:t('All messages'),icon:'arrow-left',onClick:()=>{history.pushState({},'',INDEX_PATH+'?view=inbox');VIEWS.inbox();}}]);
  document.getElementById('app-content')?.classList.add('kzc-staff--chat');
  const col=document.createElement('div');
  col.className='kzc-staffchat kzc-card--chat';
  const dl=document.createElement('a');
  dl.className='kzc-chathead__icon';
  dl.id='kzc-download';
  dl.href=base+'/api/portal/orgs/'+orgId+'/transcript';
  dl.innerHTML=icon('download');
  dl.setAttribute('aria-label',t('Download conversation'));
  dl.title=t('Download conversation');
  const searchBtn=document.createElement('button');
  searchBtn.type='button';
  searchBtn.className='kzc-chathead__icon';
  searchBtn.id='kzc-search-toggle';
  searchBtn.innerHTML=icon('search');
  searchBtn.setAttribute('aria-label',t('Search'));
  searchBtn.title=t('Search');
  searchBtn.setAttribute('aria-expanded','false');
  searchBtn.setAttribute('aria-controls','kzc-msgsearch');
  const host=document.getElementById('kzc-page-actions');
  const back=host?host.firstChild:null;
  if(host){host.insertBefore(searchBtn,back);host.insertBefore(dl,searchBtn);}
  const thread=h('<div class="kzc-thread"></div>').firstElementChild;
  const sform=h('<form id="kzc-msgsearch" class="kzc-msgsearch" role="search" hidden><span class="kzc-msgsearch__icon" aria-hidden="true">'+icon('search')+'</span><label class="kzc-sr-only" for="kzc-msgq">'+esc(t('Search'))+'</label><input id="kzc-msgq" class="kzc-input" type="search" minlength="2" placeholder="'+esc(t('Search'))+'" enterkeyhint="search"><button type="submit" class="kzc-sr-only">'+esc(t('Search'))+'</button></form>').firstElementChild;
  const hitsBox=document.createElement('div');
  hitsBox.id='kzc-hits';hitsBox.className='kzc-hits';hitsBox.hidden=true;
  hitsBox.setAttribute('role','region');hitsBox.setAttribute('aria-label',t('Search messages'));
  const pinBar=document.createElement('div');
  pinBar.id='kzc-pinbar';pinBar.className='kzc-pinbar';pinBar.hidden=true;
  thread.appendChild(sform);
  thread.appendChild(hitsBox);
  thread.appendChild(pinBar);
  thread.appendChild(h('<div class="kzc-msgs__wrap"><div id="kzc-msgs" class="kzc-msgs" aria-label="'+esc(t('Chat'))+'"></div><button id="kzc-latest" type="button" class="kzc-latest" hidden>'+esc(t('↓ Latest'))+'</button></div>'));
  const form=h('<form id="kzc-cf" class="kzc-composer"><p id="kzc-replyto" class="kzc-replyto" hidden></p><p id="kzc-atchip" class="kzc-atchip" hidden></p><div class="kzc-composer__row"><label class="kzc-sr-only" for="kzc-cm">'+esc(t('Write a reply…'))+'</label><textarea id="kzc-cm" class="kzc-textarea" rows="1" maxlength="4000" autocomplete="off" placeholder="'+esc(t('Write a reply…'))+'"></textarea><button class="kzc-btn kzc-btn--primary kzc-composer__send" type="submit" disabled>'+icon('send')+'</button></div></form>').firstElementChild;
  const sendBtn=form.querySelector('.kzc-composer__send');
  sendBtn.setAttribute('aria-label',t('Send'));
  thread.appendChild(form);
  col.appendChild(thread);
  body.appendChild(col);
  const ta=form.querySelector('#kzc-cm');
  if(window.KZCChatPaint)KZCChatPaint.attach(ta);
  const stack=ta.closest('.kzc-cm-stack')||ta;
  const pill=document.createElement('div');
  pill.className='kzc-fieldpill';
  stack.parentNode.insertBefore(pill,stack);
  pill.appendChild(stack);
  const fmt=fmtToolbar(ta);
  pill.appendChild(fmt);
  const fileInp=h('<input type="file" hidden>').firstElementChild;
  form.appendChild(fileInp);
  const phone=window.matchMedia('(pointer: coarse)').matches||window.matchMedia('(max-width: 768px)').matches;
  const camInp=phone?h('<input type="file" accept="image/*" capture="environment" hidden>').firstElementChild:null;
  if(camInp)form.appendChild(camInp);
  /* One paperclip, three honest choices — upload, share a document already
     in the client folder, or mention a task (inserts the task: token that
     ChatRender unfurls into a clickable chip). A phone also gets the camera. */
  const attachMenu=window.CheckViewComponents.kebabMenu({className:'kzc-kebab',label:t('Attach'),items:[
    {id:'upload',label:t('A file from this computer'),onPick:()=>fileInp.click()},
    ...(phone?[{id:'camera',label:t('Take a photo'),onPick:()=>camInp.click()}]:[]),
    {id:'doc',label:t('A document from the client folder'),onPick:async()=>{const doc=await pickOrgDoc(orgId);if(doc)setAttach({fileRef:doc.nodeId,name:doc.name});}},
    {id:'task',label:t('A task'),onPick:()=>pickOrgTask(orgId,ta)},
  ]});
  const atBtn=attachMenu.el.querySelector('button');
  atBtn.innerHTML=icon('paperclip');
  atBtn.classList.add('kzc-composer__attach');
  atBtn.title=t('Attach');
  attachMenu.el.classList.add('kzc-composer__attachmenu');
  fmt.insertBefore(attachMenu.el,fmt.firstChild);
  atBtn.addEventListener('click',()=>{
    const menu=attachMenu.el.querySelector('.kzc-kebab-menu');
    if(!menu||menu.hidden)return;
    requestAnimationFrame(()=>{
      menu.classList.add('kzc-kebab-menu--up');
      menu.style.insetInlineStart='0px';
      menu.style.insetInlineEnd='auto';
      const edge=8;
      const box=thread.getBoundingClientRect();
      const r=menu.getBoundingClientRect();
      if(r.left<box.left+edge)menu.style.insetInlineStart=(box.left+edge-r.left)+'px';
      const again=menu.getBoundingClientRect();
      if(again.right>box.right-edge){
        menu.style.insetInlineStart='auto';
        menu.style.insetInlineEnd='0px';
      }
    });
  });
  const replyChip=form.querySelector('#kzc-replyto');
  const atChip=form.querySelector('#kzc-atchip');
  const chipX=(box,cleanup)=>{const x=btn(t('Remove'),null,{iconOnly:true,variant:'ghost',sm:true});x.innerHTML=icon('x');x.classList.add('kzc-chip__x');x.addEventListener('click',()=>{if(cleanup)cleanup();box.hidden=true;box.innerHTML='';syncSend();});return x;};
  const setReplyTo=m=>{
    if(!m){window.__KZC_CONV_REPLY=null;replyChip.hidden=true;return;}
    window.__KZC_CONV_REPLY={id:m.id};
    replyChip.innerHTML='<span class="kzc-replyto__text"></span>';
    const rtxt=replyChip.querySelector('.kzc-replyto__text');if(window.KZCChatPaint){rtxt.innerHTML=esc(t('Reply to')+': ')+KZCChatPaint.render(m.preview||'');}else{rtxt.textContent=t('Reply to')+': '+(m.preview||'');}
    replyChip.appendChild(chipX(replyChip,()=>{window.__KZC_CONV_REPLY=null;}));replyChip.hidden=false;
  };
  window.__KZC_SET_REPLY=setReplyTo;
  const msgsBox=thread.querySelector('#kzc-msgs');
  thread.querySelector('#kzc-latest').addEventListener('click',()=>{
    const pill=document.getElementById('kzc-latest');
    if(pill){pill.hidden=true;pill.textContent=t('↓ Latest');}
    SCONV_STATE.away=0;
    if(SCONV_STATE.windowed){
      SCONV_STATE.windowed=false;CONV_LAST=0;msgsBox.innerHTML='';SCONV_STATE.day='';SCONV_STATE.unreadDone=false;SCONV_STATE.lastMsg=null;SCONV_STATE.serverLast=null;
      pullConv(gen);
      return;
    }
    msgsBox.scrollTop=msgsBox.scrollHeight;
    if(CONV_LAST>CONV_MARKED){
      const mark=CONV_LAST;
      post('/api/portal/orgs/'+orgId+'/read',{lastReadId:mark}).then(rr=>{if(rr&&rr.success&&orgId===CONV_ORG&&mark>CONV_MARKED)CONV_MARKED=mark;}).catch(()=>{});
    }
  });
  msgsBox.addEventListener('scroll',()=>{
    if(gen!==CONV_GEN||orgId!==CONV_ORG||SCONV_STATE.windowed)return;
    const dist=msgsBox.scrollHeight-msgsBox.scrollTop-msgsBox.clientHeight;
    const stick=window.KzcChatTranscript?KzcChatTranscript.stickToTail(dist,false):dist<80;
    if(!stick)return;
    SCONV_STATE.away=0;
    const pill=document.getElementById('kzc-latest');
    if(pill){pill.hidden=true;pill.textContent=t('↓ Latest');}
    if(CONV_LAST>CONV_MARKED){
      const mark=CONV_LAST;
      post('/api/portal/orgs/'+orgId+'/read',{lastReadId:mark}).then(rr=>{if(rr&&rr.success&&orgId===CONV_ORG&&mark>CONV_MARKED)CONV_MARKED=mark;}).catch(()=>{});
    }
  });
  pinBar.addEventListener('click',e=>{
    if(e.target.closest('.kzc-pinbar__unpin'))return;
    const rowEl=e.target.closest('.kzc-pinbar__row');
    const id=rowEl?Number(rowEl.dataset.msgId):0;
    if(!id)return;
    const anchor=msgsBox.querySelector('[data-msg-id="'+CSS.escape(String(id))+'"]');
    if(anchor){anchor.classList.add('kzc-msg--hl');anchor.scrollIntoView({block:'center'});setTimeout(()=>anchor.classList.remove('kzc-msg--hl'),2400);return;}
    sJumpToMsg(msgsBox,orgId,id);
  });
  const sq=sform.querySelector('#kzc-msgq');
  const closeSearch=()=>{
    sform.hidden=true;hitsBox.hidden=true;hitsBox.replaceChildren();
    searchBtn.setAttribute('aria-expanded','false');
  };
  searchBtn.addEventListener('click',()=>{
    const open=sform.hidden;
    sform.hidden=!open;
    searchBtn.setAttribute('aria-expanded',open?'true':'false');
    if(open)sq.focus();
    else closeSearch();
  });
  sq.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    e.preventDefault();
    closeSearch();
    searchBtn.focus();
  });
  sform.addEventListener('submit',async e=>{
    e.preventDefault();
    const q=sq.value.trim();
    if(q.length<2){status(t('Type at least 2 characters.'));return;}
    const r=await get('/api/portal/orgs/'+orgId+'/messages?q='+encodeURIComponent(q)).catch(()=>null);
    if(gen!==CONV_GEN||orgId!==CONV_ORG)return;
    if(!r||!r.success){status(t('Search failed — try again.'));return;}
    const hits=(r.data&&r.data.hits)||[];
    hitsBox.replaceChildren();
    hitsBox.hidden=false;
    if(!hits.length){
      const p=document.createElement('p');
      p.className='kzc-muted kzc-hits__empty';
      p.textContent=t('No matches');
      hitsBox.appendChild(p);
      status(t('No matches'));
      return;
    }
    hits.forEach(hit=>{
      const b=h('<button type="button" class="kzc-hit"><span class="kzc-hit__who"></span><span class="kzc-hit__body"></span></button>').firstElementChild;
      b.querySelector('.kzc-hit__who').textContent=(hit.authorKind==='staff'?t('Office'):t('Client'))+' · '+new Date(hit.createdAt).toLocaleString();
      b.querySelector('.kzc-hit__body').textContent=hit.preview||'';
      b.addEventListener('click',()=>{hitsBox.hidden=true;sJumpToMsg(msgsBox,orgId,hit.id);});
      hitsBox.appendChild(b);
    });
  });
  let pendingFile=null; // {fileRef,name} — consumed on send (TW-08 fileRef slot)
  function syncSend(){
    const can=window.KzcChatTranscript?KzcChatTranscript.composerCanSend(ta.value,!!pendingFile):(ta.value.trim()!==''||!!pendingFile);
    sendBtn.disabled=!can;
    if(!window.KzcChatTranscript)return;
    ta.style.height='auto';
    const cs=getComputedStyle(ta);
    const line=parseFloat(cs.lineHeight);
    const pad=(parseFloat(cs.paddingTop)||0)+(parseFloat(cs.paddingBottom)||0);
    const border=(parseFloat(cs.borderTopWidth)||0)+(parseFloat(cs.borderBottomWidth)||0);
    const max=(isFinite(line)?line:22)*6+pad+border;
    const hgt=KzcChatTranscript.composerHeight(ta.scrollHeight,max);
    if(hgt>0)ta.style.height=Math.max(48,hgt)+'px';
  }
  const setAttach=f=>{
    pendingFile=f;
    if(!f){atChip.hidden=true;atChip.innerHTML='';syncSend();return;}
    atChip.innerHTML='<span class="kzc-atchip__ic" aria-hidden="true">'+icon('paperclip')+'</span><span class="kzc-atchip__name"></span>';
    atChip.querySelector('.kzc-atchip__name').textContent=f.name;
    atChip.appendChild(chipX(atChip,()=>{pendingFile=null;}));atChip.hidden=false;
    syncSend();
  };
  /* Staff upload → chat-only area; paste/drop take the same path (portal
     parity — the placement choice only exists on the client face). */
  const attachFile=async f=>{
    status(t('Uploading…'));
    const fd=new FormData();fd.append('file',f,f.name);
    const r=await fetch(base+'/api/portal/orgs/'+orgId+'/chat-upload',{method:'POST',body:fd,headers:{'requesttoken':OC.requestToken}}).then(x=>x.json()).catch(()=>({success:false}));
    status('');
    if(!r||!r.success){err((r&&r.message)||t('Could not upload the file — try again.'));return;}
    setAttach({uploadId:r.data.id,name:f.name});
  };
  fileInp.addEventListener('change',()=>{const f=fileInp.files&&fileInp.files[0];fileInp.value='';if(f)attachFile(f);});
  if(camInp)camInp.addEventListener('change',()=>{const f=camInp.files&&camInp.files[0];camInp.value='';if(f)attachFile(f);});
  ta.addEventListener('paste',e=>{const items=(e.clipboardData&&e.clipboardData.items)||[];for(const it of items){if(it.kind==='file'){e.preventDefault();const f=it.getAsFile();if(f)attachFile(f);return;}}});
  thread.addEventListener('dragover',e=>{e.preventDefault();thread.classList.add('kzc-thread--drop');});
  thread.addEventListener('dragleave',e=>{if(!thread.contains(e.relatedTarget))thread.classList.remove('kzc-thread--drop');});
  thread.addEventListener('drop',e=>{
    e.preventDefault();thread.classList.remove('kzc-thread--drop');
    const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
    if(f)attachFile(f);
  });
  /* textarea: Enter sends, Shift+Enter = newline, IME Enter must not send. */
  ta.addEventListener('input',syncSend);
  ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!sendBtn.disabled)e.target.form.requestSubmit();}});
  syncSend();
  const sendBusy=KZC.busyGuard(sendBtn);
  form.addEventListener('submit',async e=>{
    e.preventDefault();const inp=ta,draft=inp.value,v=draft.trim();
    if(!window.KzcChatTranscript?(!v&&!pendingFile):!KzcChatTranscript.composerCanSend(draft,!!pendingFile))return;
    if(!sendBusy.tryStart())return;
    const reply=window.__KZC_CONV_REPLY,attachment=pendingFile;
    const payload={body:v,clientUuid:crypto.randomUUID()};
    if(reply)payload.replyToId=reply.id;
    if(attachment){if(attachment.uploadId)payload.uploadId=attachment.uploadId;else payload.fileRef=attachment.fileRef;}
    const r=await post('/api/portal/orgs/'+orgId+'/messages',payload);
    sendBusy.end();
    // send triggers the pending poll EARLY on the same chain — clear the
    // armed timer first, never invoke a second self-rescheduling chain.
    if(r.success){if(inp.value===draft){inp.value='';inp.dispatchEvent(new Event('input'));}if(pendingFile===attachment)setAttach(null);if(gen!==CONV_GEN)return;if(window.__KZC_CONV_REPLY===reply)setReplyTo(null);if(CONV_TIMER){clearTimeout(CONV_TIMER);CONV_TIMER=null;}pullConv(gen);}else err(r.message||t('Error'));
  });
  pullConv(gen);
}
async function pullConv(gen){
  const o=CONV_ORG;
  if(o===null||gen!==CONV_GEN)return;
  if(CONV_BUSY===gen){CONV_WANT=true;return;} // same chain already in flight — coalesce
  CONV_BUSY=gen;
  const r=await get('/api/portal/orgs/'+o+'/messages?after='+CONV_LAST).catch(()=>null);
  if(CONV_BUSY===gen)CONV_BUSY=0;
  if(CONV_WANT){CONV_WANT=false;pullConv(CONV_GEN);return;} // coalesced — one fresh pull under current gen/org
  const box=document.getElementById('kzc-msgs');
  if(!box||o!==CONV_ORG||gen!==CONV_GEN)return; // view/org switched mid-flight — drop, stop chain
  let stick=false;
  if(r&&r.success&&r.data){
    if(r.data.lastRead!==undefined)SCONV_STATE.lastRead=r.data.lastRead;
    if(typeof r.data.counterpartRead==='number'&&r.data.counterpartRead>SCONV_STATE.guestLastRead)SCONV_STATE.guestLastRead=r.data.counterpartRead;
    if(Array.isArray(r.data.pinned)){
      SCONV_STATE.pinnedList=r.data.pinned.filter(m=>m&&typeof m.id==='number'&&m.id>0).map(m=>({id:m.id,body:typeof m.body==='string'?m.body:''}));
      SCONV_STATE.pinnedCount=SCONV_STATE.pinnedList.length;
      SCONV_STATE.latestPinned=SCONV_STATE.pinnedList[0]||null;
      sPaintPins(o);
    }
    const dist=box.scrollHeight-box.scrollTop-box.clientHeight;
    stick=window.KzcChatTranscript?KzcChatTranscript.stickToTail(dist,SCONV_STATE.windowed===true):(dist<80&&!SCONV_STATE.windowed);
    let added=0;
    (r.data.messages||[]).forEach(m=>{
      if(m.id<=CONV_LAST)return; // already painted — belt dedupe vs overlapping fetches
      CONV_LAST=m.id;
      added++;
      sPaintMsg(box,o,m);
    });
    sPaintReceipts(box);
    if(added){
      box.querySelector('.kzc-conv-empty')?.remove();
      const pill=document.getElementById('kzc-latest');
      if(stick){
        box.scrollTop=box.scrollHeight;
        SCONV_STATE.away=0;
        if(pill){pill.hidden=true;pill.textContent=t('↓ Latest');}
      }else{
        SCONV_STATE.away=window.KzcChatTranscript?KzcChatTranscript.awayCount(SCONV_STATE.away,added,false):added;
        if(pill){
          pill.hidden=false;
          pill.textContent=(!SCONV_STATE.windowed&&SCONV_STATE.away)?('↓ '+t('%s new',[SCONV_STATE.away])):t('↓ Latest');
        }
      }
    }
    if(r.data.state==='archived'){
      /* Archived is terminal (sends are 409 server-side): swap the composer
         for an in-place read-only notice where the input was (role=status
         announces it), correct the polling lead, don't re-arm the chain. */
      SCONV_STATE.archived=true;
      const cf=document.getElementById('kzc-cf');
      if(cf)cf.replaceWith(h('<div class="kzc-callout kzc-conv-archived" role="status"><strong>'+esc(t('This chat is archived'))+'</strong> — '+esc(t('you can read the history, but replies are turned off.'))+'</div>').firstElementChild);
      const ep=box.querySelector('.kzc-conv-empty');if(ep)ep.textContent=t('No messages.');
    }else if(!box.childElementCount&&!SCONV_STATE.windowed){
      box.appendChild(h('<p class="kzc-conv-empty kzc-muted">'+esc(t('No messages yet — write the first one below.'))+'</p>').firstElementChild);
    }
  }
  /* Unread badge advances only while the reader is on the live tail.
     A history window or a scroll-up must not clear it. */
  if(stick&&!SCONV_STATE.windowed&&CONV_LAST>CONV_MARKED){
    const mark=CONV_LAST;
    post('/api/portal/orgs/'+o+'/read',{lastReadId:mark}).then(rr=>{if(rr&&rr.success&&o===CONV_ORG&&mark>CONV_MARKED)CONV_MARKED=mark;}).catch(()=>{});
  }
  if(!SCONV_STATE.archived)CONV_TIMER=setTimeout(()=>{CONV_TIMER=null;pullConv(gen);},15000);
}

/* ── Task board ── */
let BOARD_MOVE_IN_FLIGHT=false; // one CAS move at a time — drop/select during a write is ignored
let BOARD_DRAG=null;            // card element mid-drag (may outlive its column if the board re-renders)
let BOARD_FILTER={};
let BOARD_SORT='';              // 'col:dir' — the ?sort=&dir= contract pair, encoded in one select value
let BOARD_FILTER_FOCUS=null;    // id of the filter control last touched — refocused after a filter edit only
let BOARD_REFOCUS_COMBO=false; // true only for the rebuild that committed a client
let BOARD_SWALLOW_CLICK=false;  // the click a browser fires after dragend must not open the client list
let BOARD_SWALLOW_TIMER=0;
function boardFocus(reason){
  const api=window.KzcBoardFilter;
  if(api&&typeof api.boardRebuildFocus==='function') return api.boardRebuildFocus(reason);
  return reason==='filter'?{restoreFilter:true,parkFocus:false}:{restoreFilter:false,parkFocus:true};
}
function boardPaint(plan,focusId,orgId,armed){
  const api=window.KzcBoardFilter;
  if(api&&typeof api.boardPaintFocus==='function') return api.boardPaintFocus(plan,focusId,orgId,armed);
  if(!plan||plan.restoreFilter!==true) return {park:true,focusId:null};
  if(focusId==='kzc-bf-orgId') return (armed===true&&!!orgId)?{park:false,focusId:focusId}:{park:true,focusId:null};
  if(focusId) return {park:false,focusId:focusId};
  return {park:true,focusId:null};
}
function parkBoardFocus(){
  const main=document.getElementById('kzc-main-content');
  if(!main)return;
  const active=document.activeElement;
  if(active===main)return;
  const view=document.getElementById('kzc-body');
  const inside=!!(view&&active&&view.contains(active));
  const lost=!active||active===document.body||active===document.documentElement;
  if(inside||lost) main.focus({preventScroll:true});
}
/* A card repaint must leave the client combobox closed. Focus rescue and a
   search that returns late both open it; parking focus before the swap
   stops the rescue, and this closes anything that still slipped through. */
function sealBoardClientList(){
  const inp=document.getElementById('kzc-bf-orgId');
  const list=document.getElementById('kzc-bf-orgId-results');
  if(list) list.hidden=true;
  if(!inp)return;
  inp.setAttribute('aria-expanded','false');
  if(document.activeElement===inp){
    const main=document.getElementById('kzc-main-content');
    if(main) main.focus({preventScroll:true});
  }
}
function armBoardClickSwallow(){
  const api=window.KzcBoardFilter;
  if(!api||typeof api.swallowDragClick!=='function'||!api.swallowDragClick(true))return;
  BOARD_SWALLOW_CLICK=true;
  clearTimeout(BOARD_SWALLOW_TIMER);
  // The post-drag click can arrive in this turn or the next. A dialog
  // confirm is later and is not the client field, so it is left alone.
  BOARD_SWALLOW_TIMER=setTimeout(()=>{BOARD_SWALLOW_CLICK=false;},400);
}
document.addEventListener('click',e=>{
  if(!BOARD_SWALLOW_CLICK)return;
  const api=window.KzcBoardFilter;
  if(!api||typeof api.swallowDragClick!=='function'||!api.swallowDragClick(true))return;
  const hit=e.target&&e.target.closest&&e.target.closest('#kzc-bf-orgId, #kzc-bf-orgId-results, .kzc-card2__drag');
  if(!hit)return;
  BOARD_SWALLOW_CLICK=false;
  clearTimeout(BOARD_SWALLOW_TIMER);
  e.preventDefault();
  e.stopPropagation();
},true);
async function vBoard(quiet, reason){
  const focusPlan=boardFocus(reason);
  const seq=++VIEW_SEQ;
  function commitBoard(body,seq){
    if(seq!==VIEW_SEQ)return;
    const paint=boardPaint(focusPlan,BOARD_FILTER_FOCUS,BOARD_FILTER.orgId||'',BOARD_REFOCUS_COMBO);
    if(quiet&&paint.park) parkBoardFocus();
    commitBody(body,seq);
    if(seq!==VIEW_SEQ)return;
    BOARD_REFOCUS_COMBO=false;
    if(paint.focusId){
      const foc=document.getElementById(paint.focusId);
      if(foc) foc.focus();
    }
    if(quiet&&paint.focusId!=='kzc-bf-orgId'){
      sealBoardClientList();
      requestAnimationFrame(sealBoardClientList);
    }
  }
  const [sortCol,sortDir]=(BOARD_SORT||'').split(':');
  const qs=Object.entries(BOARD_FILTER).map(([k,v])=>'filter['+k+']='+encodeURIComponent(v))
    .concat(sortCol?['sort='+sortCol,'dir='+(sortDir||'asc')]:[]).join('&');
  const r=await get('/api/portal/board'+(qs?'?'+qs:''));
  if(seq!==VIEW_SEQ)return; // superseded — never chrome() over a newer view
  const body=chrome('board',t('Tasks'),t('Everything still to do, in the office and with the client.'),null,quiet);
  pa([{label:t('New task'),icon:'plus',primary:true,onClick:async()=>{
    const orgs=(await get('/api/portal/orgs')).data.orgs;
    // UX-09: org picked first — its enabled templates (org ∪ global,
    // uniform-404 handled server-side) then drive the create endpoint.
    const orgPick=await ask(t('New task'),null,t('Continue'),[
      {name:'orgId',label:t('Client'),type:'combo',required:true,options:orgs.map(o=>[o.id,o.name])},
    ]);
    if(!orgPick)return;
    const oid=+orgPick.orgId;
    const tpl=(await get('/api/portal/orgs/'+oid+'/series').catch(()=>null));
    const tplOpts=[['',t('Blank task')]].concat(((tpl&&tpl.success&&tpl.data&&tpl.data.templates)||[]).filter(tp=>tp.enabled!==false&&tp.kind==='task').map(tp=>[String(tp.id),tp.title||('#'+tp.id)]));
    const f=await ask(t('New task'),null,t('Create'),[
      {name:'templateId',label:t('Template'),type:'select',options:tplOpts},
      {name:'title',label:t('Title'),required:true},
      {name:'note',label:t('Note'),type:'textarea'},
      {name:'priority',label:t('Priority'),type:'select',options:[['low',t('Low')],['normal',t('Normal')],['high',t('High')],['urgent',t('Urgent')]]},
      {name:'dueDate',label:t('Due'),type:'date'},
    ]);
    if(!f)return;
    const rr=f.templateId
      ?await post('/api/portal/orgs/'+oid+'/tasks',{templateId:+f.templateId,title:f.title,note:f.note||null,priority:f.priority,dueDate:f.dueDate||null})
      :await post('/api/portal/tasks',{orgId:oid,title:f.title,note:f.note||null,priority:f.priority,dueDate:f.dueDate||null});
    rr.success?ok(t('Created.')):err(rr.message||t('Error'));if(rr.success)vBoard(true,'create');
  }},{label:t('Recurring tasks'),icon:'refresh-cw',onClick:()=>vSeries()},
   {label:t('Rules'),icon:'lightbulb',onClick:()=>vRules()},
   {label:t('Task templates'),icon:'check-square',onClick:()=>vTemplates()}]);
  if(!r.success){body.appendChild(emptyErr(t('Could not load the board.'),r.message||t('Please try again.')));commitBoard(body,seq);return;}
  const cols=r.data.columns||{};
  // Recipe-A fields, no grey heading and no Apply: every control commits
  // on change. Clear is an icon button. Requests use the same chrome.
  if(!window.__KZC_BOARD_ORGS){const or=await get('/api/portal/orgs').catch(()=>null);window.__KZC_BOARD_ORGS=(or&&or.success&&or.data&&or.data.orgs)||[];}
  if(seq!==VIEW_SEQ)return;
  const orgRows=window.__KZC_BOARD_ORGS;
  const panel=filterPanelShell('kzc-board-filter-title',t('Filters'),t('Narrow the board — it updates as you choose.'),t('Filter tasks'),{head:false});
  panel.classList.add('kzc-filter-panel--board');
  const grid=panel.querySelector('.kzc-filter-grid');
  const clientF=filterFieldEl('kzc-bf-orgId',t('Client'));
  clientF.control.appendChild(comboFieldEl('kzc-bf-orgId','orgId',t('All clients')));
  if(BOARD_FILTER.orgId&&!(await orgKnown(BOARD_FILTER.orgId,orgRows))){delete BOARD_FILTER.orgId;vBoard(true,'filter');return;} // selected client vanished — refire unfiltered once
  grid.appendChild(clientF.f);
  orgCombo(clientF.f.querySelector('.kzc-picker'),orgRows,BOARD_FILTER.orgId,null,true);
  const due=filterSelectEl('kzc-bf-due','due',t('Due'),[['',t('Any due date')],['overdue',t('Overdue')],['7d',t('Due in 7 days')],['30d',t('Due in 30 days')],['none',t('No due date')]]);
  due.sel.value=BOARD_FILTER.due||'';
  grid.appendChild(due.f);
  const prio=filterSelectEl('kzc-bf-priority','priority',t('Priority'),[['',t('Any priority')],['low',t('Low')],['normal',t('Normal')],['high',t('High')],['urgent',t('Urgent')]]);
  prio.sel.value=BOARD_FILTER.priority||'';
  grid.appendChild(prio.f);
  const who=filterSelectEl('kzc-bf-assignee','assignee',t('Assignee'),[['',t('Anyone')],['mine',t('Assigned to me')]]);
  who.sel.value=BOARD_FILTER.assignee||'';
  grid.appendChild(who.f);
  const kind=filterSelectEl('kzc-bf-series','series',t('Task type'),[['',t('All tasks')],['1',t('Recurring only')]]);
  kind.sel.value=BOARD_FILTER.series||'';
  grid.appendChild(kind.f);
  /* Sort shares the panel chrome — one select encoding the natural direction
     per column (server ?sort=&dir= contract, TW-01). 'status' is excluded:
     the kanban IS the status grouping, sorting by it inside a column is a
     no-op for the eye. */
  const srt=filterSelectEl('kzc-bf-sort','sort',t('Sort'),[['',t('Default order')],['due:asc',t('Due date — soonest first')],['priority:asc',t('Priority — most urgent first')],['title:asc',t('Title A–Z')],['created:desc',t('Newest first')]]);
  srt.sel.value=BOARD_SORT||'';
  grid.appendChild(srt.f);
  grid.appendChild(filterActionsEl({submit:false,iconClear:true}));
  // Remember which control fired so the rebuilt panel can hand focus back —
  // selects are swapped wholesale on every quiet reload (same pattern as
  // the requests filter; CheckFocusPreservation is the backstop).
  panel.querySelector('form').addEventListener('change',e=>{
    if(!e.target||!e.target.id)return;
    if(e.target.id==='kzc-bf-orgId'){
      if(e.target.value){BOARD_FILTER_FOCUS=e.target.id;BOARD_REFOCUS_COMBO=true;}
      else{BOARD_REFOCUS_COMBO=false;if(BOARD_FILTER_FOCUS==='kzc-bf-orgId')BOARD_FILTER_FOCUS=null;}
      return;
    }
    BOARD_FILTER_FOCUS=e.target.id;
    BOARD_REFOCUS_COMBO=false;
  });
  // Clear all, the X, and a chip are clicks. Disarm the client refocus
  // before the rebuild, or a fast response paints the list open.
  panel.addEventListener('click',e=>{
    const hit=e.target&&e.target.closest&&e.target.closest('[data-filter-clear], .kzc-filter-summary button');
    if(!hit)return;
    BOARD_REFOCUS_COMBO=false;
    if(BOARD_FILTER_FOCUS==='kzc-bf-orgId')BOARD_FILTER_FOCUS=null;
  },true);
  body.appendChild(panel);
  KZC.initFilterPanel({form:panel.querySelector('form'),deepLink:false,onApply:params=>{
    const next={};
    ['orgId','due','priority','assignee','series'].forEach(k=>{const v=params.get(k);if(v)next[k]=v;});
    const sv=params.get('sort')||'';
    if(JSON.stringify(next)!==JSON.stringify(BOARD_FILTER)||sv!==BOARD_SORT){BOARD_FILTER=next;BOARD_SORT=sv;vBoard(true,'filter');}
  }});
  const totalCards=Object.values(cols).reduce((a,c)=>a+c.cards.length,0);
  if(totalCards===0&&Object.keys(BOARD_FILTER).length){
    const es=empty('search',t('No tasks match these filters.'),t('Try widening them or clear everything.'));
    es.firstElementChild.appendChild(btn(t('Clear filters'),()=>{BOARD_FILTER={};BOARD_REFOCUS_COMBO=false;BOARD_FILTER_FOCUS=null;vBoard(true,'filter');},{variant:'primary'}));
    body.appendChild(es);
    commitBoard(body,seq);
    return;
  }
  const wrap=h('<div class="kzc-board"></div>').firstElementChild;
  Object.entries(cols).forEach(([key,col])=>{
    const c=h('<div class="kzc-col"><div class="kzc-col__head"><span class="kzc-col__marker" aria-hidden="true"></span><h2></h2><span class="kzc-col__count"></span></div><div class="kzc-col__cards"></div></div>').firstElementChild;
    c.dataset.status=key;
    const COL_MOD={in_progress:'kzc-col--in-progress',waiting:'kzc-col--waiting',done:'kzc-col--done'};
    if(COL_MOD[key])c.classList.add(COL_MOD[key]);
    c.querySelector('h2').textContent=col.label;
    c.querySelector('.kzc-col__count').appendChild(h(badge('neutral',String(col.cards.length))));
    const cardsEl=c.querySelector('.kzc-col__cards');
    col.cards.forEach(cd=>cardsEl.appendChild(taskCard(cd,key,cols)));
    if(!col.cards.length)cardsEl.appendChild(h('<p class="kzc-muted kzc-col__empty">'+esc(t('Nothing here.'))+'</p>'));
    wrap.appendChild(c);
  });
  wireBoardDnd(wrap);
  body.appendChild(wrap);
  commitBoard(body,seq);
}
function taskCard(it,status,cols){
  const c=h('<div class="kzc-card2" data-task-id="" data-status="" data-revision=""><div class="kzc-card2__head"><span class="kzc-card2__statuswrap"></span><span class="kzc-card2__tools"><button type="button" class="kzc-card2__vis" data-kzc-visibility-toggle></button><button type="button" class="kzc-card2__drag" draggable="true"></button></span></div><button type="button" class="kzc-card2__title"></button><div class="kzc-muted kzc-card2__org"></div><div class="kzc-cardmeta"></div></div>').firstElementChild;
  c.dataset.taskId=it.id;c.dataset.status=status;c.dataset.revision=it.revision;
  const titleBtn=c.querySelector('.kzc-card2__title');
  titleBtn.textContent=it.title;
  titleBtn.title=t('Open details');
  titleBtn.addEventListener('click',()=>openTaskDetail(it.id));
  c.querySelector('.kzc-card2__org').textContent=it.orgName;
  const handle=c.querySelector('.kzc-card2__drag');
  handle.innerHTML=icon('grip-vertical');
  handle.setAttribute('aria-label',t('Move')+': '+it.title);
  handle.title=t('Drag to another column or use the status selector.');
  const vis=c.querySelector('.kzc-card2__vis');
  const visOn=it.visibility==='status';
  vis.innerHTML=icon(visOn?'eye':'eye-off');
  const visLabel=visOn?t('Clients see title, status and note'):t('Hidden from clients');
  vis.setAttribute('aria-label',visLabel+': '+it.title);
  vis.setAttribute('aria-pressed',visOn?'true':'false');
  vis.title=visLabel;
  if(!visOn)vis.classList.add('kzc-card2__vis--off');
  vis.addEventListener('click',async()=>{
    vis.disabled=true;
    const r=await put('/api/portal/tasks/'+it.id,{portalVisibility:visOn?'none':'status',revision:+c.dataset.revision||0});
    const repaint=async()=>{await vBoard(true,'visibility');document.querySelector('[data-task-id="'+it.id+'"] [data-kzc-visibility-toggle]')?.focus({preventScroll:true});};
    if(r.success)await repaint();else{vis.disabled=false;if(r.error==='CONFLICT')await repaint();else err(r.message||t('Error'));}
  });
  const meta=c.querySelector('.kzc-cardmeta');
  const pv={low:'neutral',normal:'info',high:'warning',urgent:'danger'}[it.priority]||'neutral';
  meta.appendChild(h(badge(pv,it.priorityLabel||it.priority)));
  if(it.dueDate)meta.appendChild(h(badge(it.overdue?'danger':'neutral',it.dueDate+(it.overdue?' '+t('(overdue)'):''))));
  if(it.checklist)meta.appendChild(h(badge(it.checklist[0]>=it.checklist[1]?'success':'neutral',icon('check-square')+' '+it.checklist[0]+'/'+it.checklist[1])));
  if(it.linkedDocs)meta.appendChild(h(badge('info',icon('paperclip')+' '+it.linkedDocs)));
  if(it.series)meta.appendChild(h(badge('info',icon('refresh-cw')+' '+t('Recurring'))));
  const sel=h('<select class="kzc-card2__status" data-kzc-status-select>'+Object.entries(cols).map(([k,cl])=>'<option value="'+esc(k)+'"'+(k===status?' selected':'')+'>'+esc(cl.label)+'</option>').join('')+'</select>').firstElementChild;
  sel.setAttribute('aria-label',t('Status')+': '+it.title);
  sel.addEventListener('change',()=>boardMove(c,sel.value,sel));
  handle.addEventListener('click',()=>{if(BOARD_SWALLOW_CLICK)return;sel.focus();}); // activating the grip without dragging hands keyboard users the select
  c.querySelector('.kzc-card2__statuswrap').appendChild(sel);
  return c;
}
/* Card move — the single write path shared by drag-drop and the status
 * select. Server stays the source of truth: the card only moves after the
 * CAS write succeeds; the board then re-renders so counts and empty-column
 * labels stay honest. CONFLICT (a colleague touched the task) reloads
 * instead of silently diverging — same semantics the Move… dialog had. */
async function boardMove(card,newStatus,focusEl){
  const taskId=+card.dataset.taskId||0,prev=card.dataset.status||'';
  const sel=card.querySelector('[data-kzc-status-select]');
  if(!taskId||!newStatus||newStatus===prev||BOARD_MOVE_IN_FLIGHT){if(sel)sel.value=prev;return;}
  let doneOpts=null;
  if(newStatus==='done'){
    // TW-05: dialog abort = no write. Notify suppressed when a matching
    // enabled rule covers it (doneNotifiesByRule flag drives the option).
    const det=await get('/api/portal/tasks/'+taskId);
    if(!det.success){err(t('Could not open the task.'));if(sel)sel.value=prev;return;}
    const byRule=!!(det.data.task&&det.data.task.doneNotifiesByRule);
    const openItems=(det.data.task&&det.data.task.checklist?det.data.task.checklist.filter(c=>!c.done).length:0);
    const fields=(byRule?[]:[
      {name:'notifyClient',label:t('Notify the client in chat'),type:'checkbox'},
      {name:'notifyBody',label:t('Message'),type:'textarea'},
    ]).concat([
      {name:'fuTitle',label:t('Follow-up task (optional)')},
      {name:'fuDays',label:t('Follow-up due in days'),type:'number',min:0,max:365},
    ]);
    const hintTxt=(openItems>0?t('{n} checklist items still open — mark done anyway?').replace('{n}',openItems):null)||(byRule?t('A rule already sends the done notification.'):null);
    const f=await ask(t('Mark as done'),hintTxt,t('Done'),fields);
    if(!f){if(sel)sel.value=prev;return;}
    doneOpts={notifyClient:!!f.notifyClient&&!byRule,notifyBody:(f.notifyBody||'').trim()};
    if((f.fuTitle||'').trim())doneOpts.followUp={title:f.fuTitle.trim(),dueOffsetDays:Math.min(365,Math.max(0,+f.fuDays||0))};
  }
  BOARD_MOVE_IN_FLIGHT=true;
  card.classList.add('kzc-card2--saving');card.setAttribute('aria-busy','true');
  if(sel)sel.disabled=true;
  try{
    const r=await put('/api/portal/tasks/'+taskId+'/move',{status:newStatus,revision:+card.dataset.revision||0,...(doneOpts||{})});
    if(r.success){ok(t('Saved.'));await vBoard(true,'move');}
    else if(r.error==='CONFLICT'){warnT(t('Changed in the meantime — reloaded.'));await vBoard(true,'move');}
    else{err(r.message||t('Error'));if(sel)sel.value=prev;if(focusEl)focusEl.focus();}
    if(r.success||r.error==='CONFLICT')document.querySelector('[data-task-id="'+taskId+'"] [data-kzc-status-select]')?.focus();
  }finally{
    // Always release the in-flight guard and the saving state — a failed
    // vBoard() reload must not strand a disabled select or wedge the board.
    BOARD_MOVE_IN_FLIGHT=false;
    card.classList.remove('kzc-card2--saving');card.removeAttribute('aria-busy');
    if(sel&&sel.isConnected&&sel.disabled){sel.disabled=false;sel.value=prev;}
  }
}
/* Task detail dialog — the board payload stays lean (no note/assignee), so
 * the dialog fetches the full row on open; that fetch also hands back a
 * fresh CAS revision. CONFLICT on save refetches + repopulates instead of
 * clobbering the colleague's write; NOT_FOUND means the task is gone →
 * close + reload. Field errors render via the shared pack (name= hooks). */
/* Re-render the current view keeping the reader's scroll — #app-content is
 * the scroll container, and chrome()'s Loading skeleton would collapse the
 * height, clamp the scroll, and strand the user at a wrong offset after the
 * repaint. Fresh navigations (list -> detail) keep the natural top-of-page. */
async function refreshView(fn,keepTop){const sc=document.getElementById('app-content');const top=keepTop!==undefined?keepTop:(sc?sc.scrollTop:0);await fn();if(sc)sc.scrollTop=top;}
/* Shared client scope for series/rules/templates: one inline select in the
   page (never a blocking pick-a-client modal). SCOPE_ORG persists across
   the three tools so switching keeps the same client in context. */
let SCOPE_ORG=null;
async function orgScope(body,reload){
  const or=(await get('/api/portal/orgs')).data;
  const orgs=(or&&or.orgs)||[];
  if(!orgs.length){body.appendChild(empty('users',t('No clients yet'),t('Add a client first — this feature works per client.')));return null;}
  if(SCOPE_ORG&&!(await orgKnown(SCOPE_ORG,orgs)))SCOPE_ORG=null;
  const bar=h('<div class="kzc-field kzc-scope"><label class="kzc-label" for="kzc-scope">'+esc(t('Client'))+'</label><span id="kzc-scope-host"></span></div>').firstElementChild;
  bar.querySelector('#kzc-scope-host').appendChild(comboFieldEl('kzc-scope',null,t('Choose a client…')));
  orgCombo(bar.querySelector('.kzc-picker'),orgs,SCOPE_ORG,item=>{SCOPE_ORG=item?+item.id:null;reload();},true);
  body.appendChild(bar);
  if(!SCOPE_ORG)body.appendChild(empty('users',t('Pick a client above'),t('Series, rules and templates live with a client.')));
  return SCOPE_ORG;
}
/* TW-02 create: two primary fields (title + repeat) up front, schedule
   details condition on the frequency, rare options behind disclosure —
   §12: a create dialog earns ≤2 primary fields, not a 9-field schema dump. */
/* UX-07/08: the dialog doubles as create AND schedule-edit (seed=existing
   series prefills every field); the preview line recomputes the next three
   occurrences on every control change — a JS port of TaskSeriesService
   ::advance so what staff sees is what the scheduler will do. */
const SERIES_WEEKDAY={1:'Monday',2:'Tuesday',3:'Wednesday',4:'Thursday',5:'Friday',6:'Saturday',7:'Sunday'};
function seriesNextDates(rule,startIso,endKind,endValue,n){
  const out=[];let from=new Date(startIso+'T00:00:00');
  if(isNaN(from))return out;
  const end=endKind==='until'&&endValue?new Date(endValue+'T23:59:59'):null;
  const iv=Math.max(1,rule.interval||1);
  for(let i=0;i<n;i++){
    let d;
    if(rule.freq==='weekly'){
      const want=rule.byDay||((from.getDay()+6)%7+1);
      d=new Date(from);d.setDate(d.getDate()+1);
      while(((d.getDay()+6)%7+1)!==want)d.setDate(d.getDate()+1);
      d.setDate(d.getDate()+(iv-1)*7);
    }else{
      const months=rule.freq==='monthly'?iv:(rule.freq==='quarterly'?3*iv:12*iv);
      const base=new Date(from.getFullYear(),from.getMonth()+months,1);
      const last=new Date(base.getFullYear(),base.getMonth()+1,0).getDate();
      const day=Math.min(rule.byMonthDay||from.getDate(),last);
      d=new Date(base.getFullYear(),base.getMonth(),day);
    }
    if(end&&d>end)break;
    if(endKind==='count'&&+endValue>0&&i>=+endValue)break;
    out.push(d);from=d;
  }
  return out;
}
function seriesDialog(seed){return new Promise(res=>{
  seed=seed||{};
  const days=[t('Monday'),t('Tuesday'),t('Wednesday'),t('Thursday'),t('Friday'),t('Saturday'),t('Sunday')];
  const rule=seed.rule||{};
  const bodyHtml='<div class="kzc-field"><label class="kzc-label" for="sf-title">'+esc(t('Title'))+'</label><input id="sf-title" name="title" class="kzc-input" required maxlength="190" value="'+esc(seed.title||'')+'"></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="sf-freq">'+esc(t('Repeat'))+'</label><select id="sf-freq" name="freq" class="kzc-input"><option value="weekly">'+esc(t('Weekly'))+'</option><option value="monthly">'+esc(t('Monthly'))+'</option><option value="quarterly">'+esc(t('Quarterly'))+'</option><option value="yearly">'+esc(t('Yearly'))+'</option></select></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="sf-interval">'+esc(t('Every'))+'</label><div class="kzc-inline"><input id="sf-interval" name="interval" class="kzc-input kzc-inline__num" type="number" min="1" max="52" value="'+(rule.interval||1)+'"><span id="sf-unit" class="kzc-muted"></span></div></div>'
    +'<div class="kzc-field" data-freq="weekly"><label class="kzc-label" for="sf-byday">'+esc(t('On weekday'))+'</label><select id="sf-byday" name="byDay" class="kzc-input">'+days.map((d,i)=>'<option value="'+(i+1)+'"'+((rule.byDay||1)===i+1?' selected':'')+'>'+esc(d)+'</option>').join('')+'</select></div>'
    +'<div class="kzc-field" data-freq="longer" hidden><label class="kzc-label" for="sf-bymonthday">'+esc(t('On day of month'))+'</label><input id="sf-bymonthday" name="byMonthDay" class="kzc-input" type="number" min="1" max="28" value="'+(rule.byMonthDay||1)+'"><p class="kzc-field__hint kzc-muted">'+esc(t('1–28 so every month has this day.'))+'</p></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="sf-start">'+esc(t('First occurrence'))+'</label><input id="sf-start" name="startDate" class="kzc-input" type="date" required value="'+esc(seed.startDate||seed.nextRun||'')+'"></div>'
    +'<p class="kzc-field__hint kzc-muted" id="sf-preview" aria-live="polite"></p>'
    +'<details class="kzc-details"><summary>'+esc(t('More options'))+'</summary>'
    +'<div class="kzc-field"><label class="kzc-label" for="sf-dueoff">'+esc(t('Task duration in days'))+'</label><input id="sf-dueoff" name="dueOffsetDays" class="kzc-input" type="number" min="0" max="365" value="'+(seed.dueOffsetDays??'')+'"><p class="kzc-field__hint kzc-muted">'+esc(t('Empty = no due date on spawned tasks.'))+'</p></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="sf-checklist">'+esc(t('Checklist items (one per line)'))+'</label><textarea id="sf-checklist" name="checklist" class="kzc-input" rows="3" maxlength="4000">'+esc((seed.checklist||[]).join('\n'))+'</textarea><p class="kzc-field__hint kzc-muted">'+esc(t('Applied to newly spawned tasks; existing tasks keep their list.'))+'</p></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="sf-endkind">'+esc(t('Ends'))+'</label><select id="sf-endkind" name="endKind" class="kzc-input"><option value="never">'+esc(t('Never'))+'</option><option value="until">'+esc(t('On date'))+'</option><option value="count">'+esc(t('After N occurrences'))+'</option></select></div>'
    +'<div class="kzc-field" data-end="until" hidden><label class="kzc-label" for="sf-enddate">'+esc(t('End date'))+'</label><input id="sf-enddate" name="endDate" class="kzc-input" type="date" value="'+esc(seed.endKind==='until'?(seed.endValue||''):'')+'"></div>'
    +'<div class="kzc-field" data-end="count" hidden><label class="kzc-label" for="sf-endcount">'+esc(t('Occurrences'))+'</label><input id="sf-endcount" name="endCount" class="kzc-input" type="number" min="1" max="365" value="'+(seed.endKind==='count'?(+seed.endValue||12):12)+'"></div>'
    +'</details>';
  const dlg=dlgShell(seed.id?t('Edit series schedule'):t('New series'),bodyHtml,seed.id?t('Save'):t('Create'));
  window.KanzleiCheckDates&&window.KanzleiCheckDates.applyLocaleToTemporalInputs(dlg);
  const g=s=>dlg.querySelector(s);
  const UNITS={weekly:()=>t('week(s)'),monthly:()=>t('month(s)'),quarterly:()=>t('quarter(s)'),yearly:()=>t('year(s)')};
  g('#sf-freq').value=rule.freq||'weekly';
  g('#sf-endkind').value=seed.endKind||'never';
  const readRule=()=>{const f=g('#sf-freq').value,r={freq:f,interval:Math.max(1,+g('#sf-interval').value||1),anchor:'created'};if(f==='weekly')r.byDay=+g('#sf-byday').value;else r.byMonthDay=Math.min(28,Math.max(1,+g('#sf-bymonthday').value||1));return r;};
  const readEnd=()=>{const ek=g('#sf-endkind').value;return[ek,ek==='until'?g('#sf-enddate').value:(ek==='count'?String(+g('#sf-endcount').value||1):null)];};
  const preview=()=>{
    const [ek,ev]=readEnd();
    const next=seriesNextDates(readRule(),g('#sf-start').value,ek,ev,3);
    g('#sf-preview').textContent=next.length?t('Next')+': '+next.map(d=>d.toLocaleDateString()).join(' · '):t('No future occurrences.');
  };
  const sync=()=>{
    const f=g('#sf-freq').value;
    g('[data-freq="weekly"]').hidden=f!=='weekly';
    g('[data-freq="longer"]').hidden=f==='weekly';
    g('#sf-unit').textContent=(UNITS[f]||UNITS.weekly)();
    const ek=g('#sf-endkind').value;
    g('[data-end="until"]').hidden=ek!=='until';
    g('[data-end="count"]').hidden=ek!=='count';
    g('[data-end="until"] input').required=ek==='until';
    preview();
  };
  dlg.addEventListener('input',preview);
  dlg.addEventListener('change',sync);
  sync();
  dlg.addEventListener('close',()=>{
    if(dlg.returnValue!=='ok'){res(null);dlg.remove();return;}
    const [ek,ev]=readEnd();
    res({title:g('#sf-title').value.trim(),rule:readRule(),startDate:g('#sf-start').value,
      dueOffsetDays:g('#sf-dueoff').value===''?null:+g('#sf-dueoff').value,
      checklist:g('#sf-checklist').value.split('\n').map(s=>s.trim()).filter(Boolean),
      endKind:ek,endValue:ev});
    dlg.remove();
  });
  document.body.appendChild(dlg);dlg.showModal();g('#sf-title').focus();
});}
async function vSeries(){
  const body=chrome('board',t('Recurring tasks'),t('A series spawns a dated task per schedule — history is never rewritten.'));
  pa([{label:t('Tasks'),icon:'arrow-left',onClick:()=>{history.pushState({},'',INDEX_PATH+'?view=board');VIEWS.board();}}]);
  const orgId=await orgScope(body,vSeries);
  if(!orgId){commitBody(body,++VIEW_SEQ);return;}
  const r=await get('/api/portal/orgs/'+orgId+'/series');
  const list=h('<div class="kzc-list"></div>').firstElementChild;
  if(r.success)(r.data.series||[]).forEach(sr=>{
    const row=rowEl({icon:'refresh-cw',title:sr.title+(sr.enabled?'':' ('+t('paused')+')'),sub:(sr.rule&&sr.rule.freq?sr.rule.freq:'')+(sr.nextRun?' · '+t('next')+' '+sr.nextRun:''),ariaLabel:sr.title,meta:[],onClick:async()=>{
      const f=await ask(t('Edit series'),null,t('Save'),[
        {name:'title',label:t('Title'),value:sr.title,required:true},
        {name:'enabled',label:t('Active'),type:'checkbox',value:sr.enabled},
      ]);
      if(!f)return;
      const rr=await post('/api/portal/series/'+sr.id,{title:f.title,enabled:f.enabled?'1':'0',revision:sr.revision});
      rr.success?vSeries():err(rr.message||t('Error'));
    }});
    /* UX-08: schedule edit + delete live behind the row kebab — the click
       keeps the cheap title/pause edit, the destructive path is one
       explicit menu pick + native-dialog confirm. */
    const kb=window.CheckViewComponents.kebabMenu({className:'kzc-kebab',label:t('Series actions'),items:[
      {id:'schedule',label:t('Edit schedule'),onPick:async()=>{
        const f=await seriesDialog({id:sr.id,title:sr.title,rule:sr.rule||{},nextRun:sr.nextRun,dueOffsetDays:sr.dueOffsetDays,endKind:sr.endKind,endValue:sr.endValue,checklist:sr.checklist||[]});
        if(!f)return;
        const rr=await post('/api/portal/series/'+sr.id,{title:f.title,rule:f.rule,startDate:f.startDate,dueOffsetDays:f.dueOffsetDays,endKind:f.endKind,endValue:f.endValue,checklist:f.checklist,revision:sr.revision});
        rr.success?vSeries():(rr.error==='CONFLICT'?(err(t('Changed in the meantime — reloading.')),vSeries()):err(rr.message||t('Error')));
      }},
      {id:'delete',label:t('Delete series'),danger:true,onPick:async()=>{
        const cf=document.createElement('dialog');cf.className='kzc-dialog';
        cf.innerHTML='<form method="dialog" class="kzc-dialog__form"><div class="kzc-dialog__head"><h2 class="kzc-dialog__title"></h2></div><div class="kzc-dialog__body"><p></p></div><div class="kzc-dialog__foot"><button class="kzc-btn" value="no"></button><button class="kzc-btn kzc-btn--danger" value="yes"></button></div></form>';
        cf.querySelector('.kzc-dialog__title').textContent=t('Delete this series?');
        cf.querySelector('.kzc-dialog__body p').textContent=t('Already-spawned tasks stay untouched — only the schedule is removed.');
        cf.querySelector('[value="no"]').textContent=t('Cancel');
        cf.querySelector('[value="yes"]').textContent=t('Delete');
        cf.addEventListener('close',async()=>{if(cf.returnValue==='yes'){const rr=await del('/api/portal/series/'+sr.id);if(rr.status===204||rr.success!==false)vSeries();else err(rr.message||t('Error'));}cf.remove();});
        document.body.appendChild(cf);cf.showModal();
      }},
    ]});
    row.appendChild(kb.el);
    list.appendChild(row);
  });
  body.appendChild(list);
  body.appendChild(h('<div class="kzc-actions"></div>'));
  body.querySelector('.kzc-actions').appendChild(btn(t('New series'),async()=>{
    const f=await seriesDialog();
    if(!f)return;
    const rr=await post('/api/portal/orgs/'+orgId+'/series',{title:f.title,rule:f.rule,startDate:f.startDate,dueOffsetDays:f.dueOffsetDays,endKind:f.endKind,endValue:f.endValue,checklist:f.checklist});
    rr.success?vSeries():err(rr.message||t('Error'));
  },{icon:'plus'}));
  commitBody(body,++VIEW_SEQ);
}
async function openTaskDetail(taskId,afterSave){
  // exit destination: board by default; callers embedding the dialog in
  // another view (org summary) pass their own re-render to keep context.
  // pageScroll is captured at open time — the modal page cannot scroll, but
  // Chrome's focus-restoration can move it between close() and back(), so a
  // capture taken at exit time would restore a wrong offset.
  const pageScroll=document.getElementById('app-content')?.scrollTop??0;
  const back=typeof afterSave==='function'?afterSave:(top)=>refreshView(()=>vBoard(true,'other'),top);
  const r=await get('/api/portal/tasks/'+taskId);
  if(!r.success||!r.data||!r.data.task){
    if(r.error==='NOT_FOUND'){err(t('This task no longer exists.'));back(pageScroll);return;}
    err(r.message||t('Error'));return;
  }
  const body='<p class="kzc-muted" data-kzc-td-meta></p>'
    +'<div class="kzc-field"><label class="kzc-label" for="td-title">'+esc(t('Title'))+'</label><input id="td-title" name="title" class="kzc-input" type="text" required maxlength="190"></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="td-note">'+esc(t('Note'))+'</label><textarea id="td-note" name="note" class="kzc-input" rows="4" maxlength="5000"></textarea></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="td-priority">'+esc(t('Priority'))+'</label><select id="td-priority" name="priority" class="kzc-input">'+[['low',t('Low')],['normal',t('Normal')],['high',t('High')],['urgent',t('Urgent')]].map(o=>'<option value="'+o[0]+'">'+esc(o[1])+'</option>').join('')+'</select></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="td-due">'+esc(t('Due'))+'</label><input id="td-due" name="dueDate" class="kzc-input" type="date"></div>'
    +'<div class="kzc-field"><label class="kzc-label" for="td-assignee">'+esc(t('Assignee'))+'</label><input id="td-assignee" name="assignee" class="kzc-input" type="text" maxlength="64"></div>'
    +'<fieldset class="kzc-field"><legend class="kzc-label">'+esc(t('Checklist'))+'</legend><ul class="kzc-checklist" data-kzc-td-checks></ul><div class="kzc-itemadd"><input id="td-checktext" class="kzc-input" type="text" maxlength="500" placeholder="'+esc(t('Add checklist item…'))+'"><button type="button" class="kzc-btn" id="td-checkadd">'+esc(t('Add'))+'</button></div></fieldset>'
    +'<fieldset class="kzc-field"><legend class="kzc-label">'+esc(t('Linked documents'))+'</legend><ul class="kzc-tlinks" data-kzc-td-links></ul><div class="kzc-itemadd"><input id="td-linknode" class="kzc-input" type="number" min="1" placeholder="'+esc(t('Document node id…'))+'"><button type="button" class="kzc-btn" id="td-linkadd">'+esc(t('Link'))+'</button></div></fieldset>'
    +'<p class="kzc-muted" data-kzc-td-audit></p>';
  const dlg=dlgShell(t('Task'),body,t('Save'));
  window.KanzleiCheckDates&&window.KanzleiCheckDates.applyLocaleToTemporalInputs(dlg);
  let rev=0;
  const fmt=iso=>iso?new Date(iso).toLocaleString():'—';
  function fill(d){
    dlg.querySelector('#td-title').value=d.title||'';
    dlg.querySelector('#td-note').value=d.note||'';
    dlg.querySelector('#td-priority').value=d.priority||'normal';
    dlg.querySelector('#td-due').value=d.dueDate||'';
    dlg.querySelector('#td-assignee').value=d.assignee||'';
    dlg.querySelector('[data-kzc-td-meta]').textContent=(d.orgName?d.orgName+' — ':'')+(d.statusLabel||d.status)+(d.overdue?' '+t('(overdue)'):'');
    const bits=[t('Created')+': '+fmt(d.createdAt)+(d.createdBy?' ('+d.createdBy+')':''),t('Updated')+': '+fmt(d.updatedAt)];
    if(d.doneAt)bits.push(t('Done')+': '+fmt(d.doneAt));
    bits.push(d.visibility==='status'?t('Visible to clients'):t('Hidden from clients'));
    dlg.querySelector('[data-kzc-td-audit]').textContent=bits.join(' · ');
    rev=+d.revision||0;
  }
  function fillChecks(d){
    const ul=dlg.querySelector('[data-kzc-td-checks]');
    ul.innerHTML='';
    (d.checklist||[]).forEach(c=>{
      const li=h('<li class="kzc-checklist__row"><label class="kzc-checkbox-row"><input type="checkbox"> <span class="kzc-checklist__text"></span></label><button type="button" class="kzc-btn kzc-btn--small" aria-label="'+esc(t('Remove item'))+'">'+icon('x')+'</button></li>').firstElementChild;
      const cb=li.querySelector('input');
      cb.checked=!!c.done;
      cb.setAttribute('aria-label',c.text);
      li.querySelector('.kzc-checklist__text').textContent=c.text;
      cb.addEventListener('change',async()=>{
        cb.disabled=true;
        const rr=await post('/api/portal/tasks/'+taskId+'/check/'+c.id,{done:cb.checked?'1':'0'});
        if(!rr.success){cb.checked=!cb.checked;err(t('Could not save the item.'));}
        cb.disabled=false;
      });
      li.querySelector('button').addEventListener('click',async()=>{
        const rr=await del('/api/portal/tasks/'+taskId+'/check/'+c.id);
        if(rr.success){li.remove();}else err(t('Could not remove the item.'));
      });
      ul.appendChild(li);
    });
    const lu=dlg.querySelector('[data-kzc-td-links]');
    lu.innerHTML='';
    (d.linkedDocs||[]).forEach(l=>{
      const li=h('<li class="kzc-checklist__row"><span class="kzc-checklist__text"></span><button type="button" class="kzc-btn kzc-btn--small" aria-label="'+esc(t('Remove link'))+'">'+icon('x')+'</button></li>').firstElementChild;
      li.querySelector('.kzc-checklist__text').textContent=t('Document')+' #'+l.nodeId;
      li.querySelector('button').addEventListener('click',async()=>{
        const rr=await fetch(location.origin+OC.generateUrl('/apps/kanzleicheck/api/portal/tasks/'+taskId+'/links/'+l.nodeId),{method:'DELETE',headers:{'requesttoken':OC.requestToken}}).then(x=>x.json()).catch(()=>({success:false}));
        if(rr.success!==false)li.remove();else err(t('Could not remove the link.'));
      });
      lu.appendChild(li);
    });
    if(!(d.linkedDocs||[]).length)lu.appendChild(h('<li class="kzc-muted"></li>').firstElementChild).textContent=t('No linked documents.');
  }
  const refetchDetail=async()=>{const f=await get('/api/portal/tasks/'+taskId);if(f.success&&f.data&&f.data.task){fill(f.data.task);fillChecks(f.data.task);}};
  dlg.querySelector('#td-checkadd').addEventListener('click',async()=>{
    const inp=dlg.querySelector('#td-checktext'),txt=inp.value.trim();
    if(!txt)return;
    const rr=await post('/api/portal/tasks/'+taskId+'/check',{text:txt});
    if(rr.success){inp.value='';refetchDetail();}else err(rr.message||t('Could not add the item.'));
  });
  dlg.querySelector('#td-linkadd').addEventListener('click',async()=>{
    const inp=dlg.querySelector('#td-linknode'),nid=+inp.value||0;
    if(!nid)return;
    const rr=await post('/api/portal/tasks/'+taskId+'/links',{nodeId:nid});
    if(rr.success){inp.value='';refetchDetail();}else err(rr.message||t('Could not link that document.'));
  });
  fill(r.data.task);
  fillChecks(r.data.task);
  const okBtn=dlg.querySelector('.kzc-btn--primary');
  okBtn.addEventListener('click',async e=>{
    e.preventDefault(); // method="dialog" would close before the CAS write lands
    const title=dlg.querySelector('#td-title').value.trim();
    if(!title){window.CheckFieldErrors&&CheckFieldErrors.markValidationFields({title:t('Required')});return;}
    okBtn.disabled=true;
    const rr=await put('/api/portal/tasks/'+taskId,{
      title:title,
      note:dlg.querySelector('#td-note').value||null,
      priority:dlg.querySelector('#td-priority').value,
      dueDate:dlg.querySelector('#td-due').value||null,
      assignee:dlg.querySelector('#td-assignee').value.trim(), // '' clears — isset() skips null server-side
      revision:rev,
    });
    if(rr.success){ok(t('Saved.'));dlg.close('saved');back(pageScroll);return;}
    if(rr.error==='CONFLICT'){
      warnT(t('Changed in the meantime — reloaded.'));
      const fresh=await get('/api/portal/tasks/'+taskId);
      if(fresh.success&&fresh.data&&fresh.data.task){fill(fresh.data.task);okBtn.disabled=false;return;} // stays open on fresh data
      dlg.close('');back(pageScroll);return; // task vanished mid-edit
    }
    if(rr.fields&&window.CheckFieldErrors)CheckFieldErrors.markValidationFields(rr.fields);
    err(rr.message||t('Error'));okBtn.disabled=false;
  });
  // Enter inside a field implicitly submits method="dialog" and would close
  // the dialog without saving — reroute to the same CAS write as Save.
  dlg.querySelector('form').addEventListener('submit',e=>{e.preventDefault();okBtn.click();});
  dlg.addEventListener('close',()=>dlg.remove());
  document.body.appendChild(dlg);dlg.showModal();
}
/* Drag-and-drop wiring — the grip handle is the only drag source, so card
 * text stays selectable and the other controls clickable. Keyboard/AT
 * equivalent: the per-card status select (no pointer-only actions). */
function wireBoardDnd(wrap){
  const cols=[...wrap.querySelectorAll('.kzc-col')];
  const clearInd=()=>cols.forEach(c=>c.classList.remove('kzc-col--dragover'));
  const reset=()=>{if(BOARD_DRAG)BOARD_DRAG.classList.remove('kzc-card2--dragging');wrap.classList.remove('kzc-board--dragging');clearInd();BOARD_DRAG=null;};
  wrap.addEventListener('dragstart',e=>{
    const handle=e.target&&e.target.closest?e.target.closest('.kzc-card2__drag'):null;
    const card=handle?handle.closest('.kzc-card2[data-task-id]'):null;
    if(!handle||!card||BOARD_MOVE_IN_FLIGHT){e.preventDefault();return;}
    BOARD_DRAG=card;card.classList.add('kzc-card2--dragging');wrap.classList.add('kzc-board--dragging');
    if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',card.dataset.taskId||'');} // Firefox requires setData to start a drag
  });
  wrap.addEventListener('dragend',()=>{reset();armBoardClickSwallow();});
  cols.forEach(col=>{
    col.addEventListener('dragover',e=>{
      if(!BOARD_DRAG||BOARD_MOVE_IN_FLIGHT)return;
      e.preventDefault();
      if(e.dataTransfer)e.dataTransfer.dropEffect='move';
      clearInd();
      if(BOARD_DRAG.closest('.kzc-col')!==col)col.classList.add('kzc-col--dragover');
    });
    col.addEventListener('dragleave',e=>{if(!col.contains(e.relatedTarget))col.classList.remove('kzc-col--dragover');});
    col.addEventListener('drop',e=>{
      e.preventDefault();clearInd();
      const card=BOARD_DRAG;reset();
      if(card&&!BOARD_MOVE_IN_FLIGHT)boardMove(card,col.dataset.status||'',null);
    });
  });
}

/* ── Requests ── */
/* UX-11: the three intake surfaces share one view. When EMBED is set the
   sub-view paints into EMBED.slot (under the tab chips) instead of owning
   the page chrome; the slot is cleared per render so filter refires never
   duplicate content. */
let EMBED=null; // {tab,slot} while intake is the active view
function embedBody(tab){
  // a stale slot survives SPA navigation — never paint into a detached node
  if(EMBED&&!EMBED.slot.isConnected)EMBED=null;
  if(EMBED&&EMBED.tab===tab){EMBED.slot.innerHTML='';return EMBED.slot;}
  return null;
}
function intakeQuery(tab){
  const p=new URLSearchParams(location.search);
  const next=new URLSearchParams();
  next.set('view','intake');
  next.set('tab',tab);
  ['client','request','mine','f_page','f_per_page','f_sort','f_dir'].forEach(k=>{if(p.get(k))next.set(k,p.get(k));});
  return next.toString();
}
async function vIntake(raw){
  const seq=++VIEW_SEQ;
  const sp=new URLSearchParams(location.search);
  const api=window.KzcStaffIntake;
  const tab=api&&typeof api.tab==='function'
    ? api.tab(raw==null?sp.get('view'):'intake', raw==null?sp.get('tab'):raw)
    : 'files';
  // Dateien is the canonical first pill. Extra params ride along for the tab body.
  const next=intakeQuery(tab);
  if(location.search!=='?'+next)history.replaceState({},'',INDEX_PATH+'?'+next);
  const body=chrome('intake',t('Intake'),t('Files that arrived, document requests, held mail and questionnaires.'));
  const {wrap:chipBar,bar:tabBar}=pillBarEl('kzc-intake-sec',t('Section'));
  [['files',t('Files')],['requests',t('Requests')],['holds',t('Mail review')],['forms',t('Questionnaires')]].forEach(([v,l])=>tabBar.appendChild(pillEl(v,l,v===tab)));
  body.appendChild(chipBar);
  window.CheckViewComponents.pillGroup(tabBar,v=>{
    if(v===tab)return;
    history.pushState({},'',INDEX_PATH+'?'+intakeQuery(v));
    vIntake(v);
  });
  const slot=document.createElement('div');
  body.appendChild(slot);
  EMBED={tab,slot};
  if(seq!==VIEW_SEQ)return;
  if(tab==='files')await vUploads();
  else if(tab==='requests')await vRequests({});
  else if(tab==='holds')await vHolds();
  else await vForms();
}
async function vRequests(F){
  const seq=++VIEW_SEQ;
  F=F||{};
  // deep link ?view=requests&client=N&request=M (org summary rows) — presets
  // the client filter, lifts the open-only default so the whole list is
  // reachable, and scrolls the named request's band into view
  if(F.orgId===undefined&&F.state===undefined){
    const sp=new URLSearchParams(location.search);
    const cl=sp.get('client');
    if(cl){F.orgId=cl;F.state='';}
    const tq=sp.get('request');
    if(tq)F.target=+tq||0;
  }
  if(F.state===undefined)F.state='open'; // default: open requests only — finished ones stay findable via the filter
  const body=embedBody('requests')||chrome('requests',t('Document requests'),t('Documents the clients owe you — tracked per item.'));
  pa([{label:t('New request'),icon:'plus',primary:true,onClick:async()=>{
    const orgs=(await get('/api/portal/orgs')).data.orgs;
    const f=await ask(t('New request'),null,t('Create'),[
      {name:'orgId',label:t('Client'),type:'combo',required:true,options:orgs.map(o=>[o.id,o.name])},
      {name:'title',label:t('Title'),required:true},
      {name:'items',label:t('Required documents'),type:'itemlist',max:50},
      {name:'deadline',label:t('Deadline'),type:'date'},
    ]);
    if(!f)return;
    const items=f.items.split('\n').map(x=>x.trim()).filter(Boolean).map(l=>({label:l,kind:'upload'}));
    if(!items.length){warnT(t('At least one item is required.'));return;}
    const r=await post('/api/portal/requests',{orgId:+f.orgId,title:f.title,deadline:f.deadline||null,items});
    r.success?ok(t('Created.')):err(r.message||t('Error'));if(r.success)vRequests();
  }}]);
  /* Same quiet bar as the board: no grey heading, no Apply, Clear is an
     icon. 'mine' is a select, not a checkbox: a chip reading "Scope: Only my
     clients" beats "mine: on". */
  const panel=filterPanelShell('kzc-req-filter-title',t('Filters'),t('Narrow the list — it updates as you choose.'),t('Filter requests'),{head:false});
  panel.classList.add('kzc-filter-panel--board','kzc-filter-panel--requests');
  const grid=panel.querySelector('.kzc-filter-grid');
  const clientF=filterFieldEl('kzc-f-client',t('Client'));
  grid.appendChild(clientF.f);
  const stateF=filterSelectEl('kzc-f-state','state',t('State'),[['',t('All states')],['open',t('Open')],['complete',t('Complete')],['closed',t('Closed')]]);
  stateF.sel.value=F.state||'';
  grid.appendChild(stateF.f);
  const scopeF=filterSelectEl('kzc-f-mine','mine',t('Scope'),[['',t('All clients')],['1',t('Only my clients')]]);
  scopeF.sel.value=F.mine?'1':'';
  grid.appendChild(scopeF.f);
  grid.appendChild(filterActionsEl({submit:false,iconClear:true}));
  const qs=new URLSearchParams();
  if(F.mine)qs.set('mine','1');if(F.orgId)qs.set('orgId',F.orgId);if(F.state)qs.set('state',F.state);
  const [r,orr]=await Promise.all([get('/api/portal/requests'+(qs.toString()?'?'+qs:'')),get('/api/portal/orgs')]);
  if(seq!==VIEW_SEQ)return; // superseded — a newer view owns the canvas
  const orgRows=orr.success?((orr.data&&orr.data.orgs)||[]):[];
  if(F.orgId&&!(await orgKnown(F.orgId,orgRows))){F.orgId='';vRequests(F);return;} // selected org vanished — refire unfiltered once
  clientF.control.appendChild(comboFieldEl('kzc-f-client','orgId',t('All clients')));
  orgCombo(clientF.f.querySelector('.kzc-picker'),orgRows,F.orgId,null,true);
  // append only once the combobox exists — a half-painted panel reads as a
  // broken field and pops a layout shift when the roster lands
  body.appendChild(panel);
  // Rebuilding the view swaps the DOM — keep keyboard users on the control
  // they just touched (a11y): change events record the id, refocus post-render.
  let skipFocus=false;
  panel.addEventListener('click',e=>{
    const hit=e.target&&e.target.closest&&e.target.closest('[data-filter-clear], .kzc-filter-summary button');
    if(hit)skipFocus=true;
  },true);
  panel.querySelector('form').addEventListener('change',e=>{
    if(skipFocus)return;
    if(e.target&&e.target.id)F.lastFocus=e.target.id;
  });
  KZC.initFilterPanel({form:panel.querySelector('form'),deepLink:false,onApply:params=>{
    const nf={orgId:params.get('orgId')||'',state:params.get('state')||'',mine:params.get('mine')==='1',lastFocus:F.lastFocus,target:F.target||0};
    if(nf.orgId!==(F.orgId||'')||nf.state!==(F.state||'')||nf.mine!==!!F.mine){F=nf;vRequests(F);}
  }});
  if(!skipFocus&&F.lastFocus){const foc=document.getElementById(F.lastFocus);if(foc)foc.focus();}
  if(!r.success){body.appendChild(emptyErr(t('Could not load the requests.'),r.message||t('Please try again.')));return;}
  const reqs=r.data.requests||[];
  if(!reqs.length){body.appendChild(empty('file-check',t('No requests.'),t('Create a request to tell a client which documents you still need.')));return;}
  body.appendChild(reqsTable(reqs,F));
  if(F.target){
    const g=body.querySelector('.kzc-req-group[data-req-id="'+F.target+'"]');
    F.target=0; // one-shot — filter refires must not re-jump the page
    if(g){g.classList.add('kzc-req-group--target');g.querySelector('.kzc-req-group__head').scrollIntoView({block:'center'});}
  }
}
/* One grouped row block per request — the group band carries request-level
   facts (title, client, state, deadline, progress, close action), each item
   row shows its own state/files/review actions. Everything visible at once;
   no per-request detail expander (items ship inside the list payload). */
function reqsTable(reqs,F){
  const wrap=h('<div class="kzc-table-wrap"><table class="kzc-table kzc-table--cards kzc-table--reqs"><thead><tr><th scope="col">'+esc(t('Item'))+'</th><th scope="col">'+esc(t('State'))+'</th><th scope="col">'+esc(t('Delivered'))+'</th><th scope="col">'+esc(t('Files'))+'</th><th scope="col" class="kzc-table-actions-col"><span class="kzc-sr-only">'+esc(t('Actions'))+'</span></th></tr></thead></table></div>').firstElementChild;
  const tableEl=wrap.querySelector('table');
  const sv={open:'info',complete:'success',closed:'success'};
  const isv={delivered:'info',accepted:'success',rejected:'danger',open:'neutral'};
  const kinds={upload:t('Upload'),confirm:t('Confirm'),form:t('Form')};
  reqs.forEach(rq=>{
    const tb=h('<tbody class="kzc-req-group"><tr class="kzc-req-group__head"><th scope="rowgroup" colspan="5"><div class="kzc-req-group__bar"><div class="kzc-req-group__main"><span class="kzc-req-group__org kzc-muted"></span><div class="kzc-req-group__titleline"><b class="kzc-req-group__name"></b><span class="kzc-req-group__badges"></span></div></div><span class="kzc-req-group__actions kzc-actions"></span></div></th></tr></tbody>').firstElementChild;
    tb.dataset.reqId=rq.id; // deep-link target (?request=N scrolls+marks this band)
    tb.querySelector('.kzc-req-group__org').textContent=rq.orgName||'';
    tb.querySelector('.kzc-req-group__name').textContent=rq.title;
    tb.querySelector('.kzc-req-group__badges').innerHTML=badge(sv[rq.state]||'neutral',stateLabel(rq.state))
      +' '+(rq.deadline?badge(rq.overdue?'danger':'neutral',(rq.overdue?t('OVERDUE')+' — ':'')+t('Deadline')+' '+rq.deadline):badge('neutral',t('no deadline')))
      +' '+badge('info',(rq.items?.accepted??0)+'/'+(rq.items?.total??0)+' '+t('accepted'));
    if(rq.state==='open'){
      const closeB=btn(t('Close request'),async()=>{
        if(!(await confirmDlg(t('Close request'),t('Marks the request as done even if items are missing. Continue?'))))return;
        const cr=await post('/api/portal/requests/'+rq.id+'/close');if(cr.status===204||cr.success){vRequests(F);}
      },{sm:true,icon:'check-circle'});
      closeB.title=t('Close request');
      tb.querySelector('.kzc-req-group__actions').appendChild(closeB);
    }
    const items=(rq.items&&rq.items.list)||[];
    if(!items.length){
      tb.appendChild(h('<tr class="kzc-req-group__empty"><td colspan="5" class="kzc-muted">'+esc(t('No items yet.'))+'</td></tr>').firstElementChild);
    }
    items.forEach(it=>{
      const tr=h('<tr><td data-cell="'+esc(t('Item'))+'"><b class="kzc-req-item__label"></b> <span class="kzc-req-item__kind"></span><div class="kzc-req-item__meta"></div></td><td data-cell="'+esc(t('State'))+'"></td><td data-cell="'+esc(t('Delivered'))+'"></td><td data-cell="'+esc(t('Files'))+'"><span class="kzc-itemfiles"></span></td><td class="kzc-table-actions-col"><div class="kzc-table-actions"></div></td></tr>').firstElementChild;
      const [tdItem,tdState,tdDel,tdFiles,tdAct]=tr.children;
      tdItem.querySelector('b').textContent=it.label;
      if(it.kind!=='upload')tdItem.querySelector('.kzc-req-item__kind').innerHTML=badge('neutral',kinds[it.kind]||it.kind);
      const meta=[it.hint,it.rejectReason?t('Rejected')+': '+it.rejectReason:''].filter(Boolean);
      const metaEl=tdItem.querySelector('.kzc-req-item__meta');
      if(meta.length){metaEl.classList.add('kzc-muted');metaEl.textContent=meta.join(' · ');}
      tdState.innerHTML=badge(isv[it.state]||'neutral',stateLabel(it.state));
      tdDel.textContent=it.deliveredAt?new Date(it.deliveredAt).toLocaleDateString():'—';
      (it.files||[]).forEach(fid=>{
        const a=h('<a class="kzc-file"></a>').firstElementChild;
        a.textContent='📎 '+t('file')+' #'+fid;a.href=base+'/api/portal/uploads/'+fid+'/file';
        a.addEventListener('click',e=>{e.preventDefault();openUploadFile(fid);});
        tdFiles.querySelector('.kzc-itemfiles').appendChild(a);
      });
      if(it.state==='delivered'){
        const act=tdAct.querySelector('.kzc-table-actions');
        act.appendChild(btn(t('Accept'),async()=>{await put('/api/portal/requests/'+rq.id+'/items/'+it.id+'/review',{accept:true});vRequests(F);},{variant:'primary',sm:true}));
        act.appendChild(btn(t('Reject'),async()=>{
          const f=await ask(t('Reject item'),t('Reason (shown to the client):'),t('Reject'));
          if(f===null)return;
          await put('/api/portal/requests/'+rq.id+'/items/'+it.id+'/review',{accept:false,reason:f.v});
          vRequests(F);
        },{sm:true}));
      }
      tb.appendChild(tr);
    });
    tableEl.appendChild(tb);
  });
  return wrap;
}

/* ── Clients ── */
function directoryTab(){
  const sp=new URLSearchParams(location.search);
  const api=window.KzcStaffDirectory;
  if(!api||typeof api.tab!=='function')return 'clients';
  return api.tab(sp.get('view'),sp.get('tab'),ME_ADMIN===true);
}
function syncDirectoryUrl(tab){
  const next=new URLSearchParams();
  next.set('view','orgs');
  if(tab==='people')next.set('tab','people');
  else{
    const q=new URLSearchParams(location.search).get('q')||'';
    if(q!=='')next.set('q',q);
  }
  const search='?'+next.toString();
  if(location.search!==search)history.replaceState({},'',INDEX_PATH+search);
}
function mountDirectorySwitch(body,tab){
  if(ME_ADMIN!==true||!window.KzcStaffDirectory)return;
  const built=pillBarEl('kzc-directory-sec',t('Section'));
  [['clients',t('Clients')],['people',t('People')]].forEach(([v,l])=>built.bar.appendChild(pillEl(v,l,v===tab)));
  body.appendChild(built.wrap);
  let booted=false;
  window.CheckViewComponents.pillGroup(built.bar,v=>{
    if(!booted){booted=true;return;}
    if(v===tab)return;
    history.pushState({},'',INDEX_PATH+'?view=orgs'+(v==='people'?'&tab=people':''));
    vOrgs();
  });
}
async function saveIdentityFile(id,data){
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='identity-'+id+'.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function downloadIdentity(id){
  const rj=await get('/api/portal/identities/'+id+'/export');
  if(!rj||rj.success!==true){
    const ex=new Error('export');
    ex.notice=rj&&rj.message;
    throw ex;
  }
  await saveIdentityFile(id,rj.data!=null?rj.data:rj);
}
/* Erase confirms in a dialog that can download the record first.
   The sequencer lives in KzcStaffDirectory.reduce: a download still running
   has to succeed before the delete, and a failed download never deletes. */
function erasePersonDialog(id){
  const D=window.KzcStaffDirectory;
  if(!D||typeof D.reduce!=='function')return Promise.resolve(false);
  return new Promise(res=>{
    let state={phase:'open'};
    let settled=false;
    let exportFlight=null;
    let eraseFlight=null;
    const dlg=dlgShell(t('Erase person'),'<p class="kzc-muted" data-erase-lead></p><p class="kzc-muted" data-erase-hint></p><div class="kzc-actions" data-erase-download></div>',t('Erase'));
    dlg.querySelector('[data-erase-lead]').textContent=t('All personal data is erased permanently. Continue?');
    dlg.querySelector('[data-erase-hint]').textContent=t('Download the record first if you still need it. The address cannot be used again.');
    const dl=btn(t('Download record'),null,{variant:'secondary',action:'identity-download'});
    dlg.querySelector('[data-erase-download]').appendChild(dl);
    const confirmBtn=dlg.querySelector('.kzc-btn--primary');
    confirmBtn.type='button';
    confirmBtn.classList.remove('kzc-btn--primary');
    confirmBtn.classList.add('kzc-btn--danger');
    const cancelBtn=dlg.querySelector('.kzc-dialog__cancel');
    cancelBtn.classList.add('kzc-btn--secondary');
    const closeBtn=dlg.querySelector('.kzc-dialog__close');
    dlg.querySelector('form').addEventListener('submit',e=>e.preventDefault());
    const busy=()=>state.phase==='exporting'||state.phase==='erasing';
    function paint(){
      dlg.setAttribute('aria-busy',busy()?'true':'false');
      dl.disabled=state.phase!=='open';
      confirmBtn.disabled=state.phase==='erasing'||state.phase==='done'||state.phase==='closed';
      cancelBtn.disabled=state.phase==='erasing';
      closeBtn.disabled=state.phase==='erasing';
    }
    function apply(event){
      state=D.reduce(state,event);
      paint();
    }
    function finish(ok){
      if(settled)return;
      settled=true;
      res(ok);
      if(dlg.isConnected)dlg.remove();
    }
    function runErase(){
      if(eraseFlight||state.phase!=='erasing')return;
      eraseFlight=(async()=>{
        const rr=await del('/api/portal/identities/'+id);
        if(settled)return;
        if(!rr||rr.success!==true){
          apply('erase-fail');
          eraseFlight=null;
          err((rr&&rr.message)||t('Error'));
          return;
        }
        apply('erase-ok');
        dlg.close('ok');
      })();
    }
    dl.addEventListener('click',()=>{
      apply('download');
      if(state.phase!=='exporting'||exportFlight)return;
      exportFlight=(async()=>{
        try{
          await downloadIdentity(id);
          if(settled||state.phase==='closed')return;
          apply('export-ok');
        }catch(ex){
          if(!settled&&state.phase!=='closed'){
            apply('export-fail');
            err(ex.notice||t('Error'));
          }
        }finally{
          exportFlight=null;
        }
        if(state.phase==='erasing')runErase();
      })();
    });
    confirmBtn.addEventListener('click',()=>{
      apply('confirm');
      if(state.phase==='erasing')runErase();
    });
    dlg.addEventListener('keydown',e=>{
      if(state.phase==='erasing'&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();}
    },true);
    dlg.addEventListener('close',()=>{
      if(settled)return;
      if(state.phase==='erasing'&&dlg.returnValue!=='ok'){
        queueMicrotask(()=>{if(!settled)dlg.showModal();});
        return;
      }
      if(dlg.returnValue!=='ok'&&state.phase!=='done')apply('cancel');
      finish(dlg.returnValue==='ok'&&state.phase==='done');
    });
    document.body.appendChild(dlg);
    dlg.showModal();
    paint();
  });
}
async function vOrgs(){
  const tab=directoryTab();
  syncDirectoryUrl(tab);
  if(tab==='people'){await vPeople();return;}
  VIEW_SEQ++;
  const body=chrome('orgs',t('Clients'),t('Organisations with a portal — activate the app, manage contacts, sync and links.'));
  mountDirectorySwitch(body,'clients');
  pa([
    {label:t('New client'),icon:'plus',primary:true,onClick:async()=>{
      const f=await ask(t('New client'),null,t('Create'),[
        {name:'name',label:t('Name'),required:true},
        {name:'ref',label:t('Reference (optional)')},
        {name:'kind',label:t('Type'),type:'select',options:[['company',t('Company')],['private',t('Private')],['object',t('Property')],['other',t('Other')]]},
      ]);
      if(!f)return;
      const r=await post('/api/portal/orgs',{name:f.name,ref:f.ref||null,kind:f.kind});
      r.success?ok(t('Created.')):err(r.message||t('Error'));if(r.success)vOrgs();
    }},
    ...(ME_ADMIN?[{label:t('Import CSV'),icon:'upload',onClick:async()=>{
      const f=await ask(t('Import clients'),null,t('Check'),[{name:'csv',label:t('CSV (email;name;org;kind;ref)'),type:'textarea',required:true},{name:'invite',label:t('Send invitations? (yes/no)')}]);
      if(!f)return;
      const invite=/^y(es)?$/i.test(f.invite||'');
      const p=await post('/api/portal/import',{csv:f.csv,dryRun:'1'});
      if(!p.success){err(p.message||t('Invalid CSV'));return;}
      const rows=(p.data&&p.data.rows)||[];
      if(!(await confirmDlg(t('Import plan'),rows.length+' '+t('rows')+'. '+t('Apply?'))))return;
      const c2=await post('/api/portal/import',{csv:f.csv,dryRun:'0',sendInvitations:invite?'1':'0'});
      c2.success?ok(t('Imported.')+' '+(c2.data&&c2.data.applied||0)+' '+t('new')):err(c2.message||t('Error'));
      vOrgs();
    }}]:[]),
  ]);
  const q=new URLSearchParams(location.search).get('q')||'';
  body.appendChild(h('<div class="kzc-filter-grid kzc-filter-grid--search"><div class="kzc-field"><label class="kzc-label" for="kzc-q">'+esc(t('Search'))+'</label><input id="kzc-q" class="kzc-input" placeholder="'+esc(t('Search…'))+'" value="'+esc(q)+'"></div></div>'));
  body.querySelector('#kzc-q').oninput=e=>loadOrgs(e.target.value);
  body.appendChild(h('<div id="kzc-orghead"></div><div id="kzc-orglist" class="kzc-list"></div>'));
  loadOrgs(q);
  async function loadOrgs(term){
    const seq=++ORG_SEQ;
    const rr=await get('/api/portal/orgs'+(term?'?q='+encodeURIComponent(term):''));
    if(seq!==ORG_SEQ)return; // superseded by a newer load — never paint stale
    if(!rr.success){const l=document.getElementById('kzc-orglist');if(l){l.innerHTML='';l.appendChild(emptyErr(t('Could not load the clients.'),rr.message||t('Please try again.')));}return;}
    renderOrgs(rr.data&&rr.data.orgs||[],rr.data?rr.data.total:0);
  }
  function renderOrgs(orgs,total){
    const list=document.getElementById('kzc-orglist'),head=document.getElementById('kzc-orghead');if(!list||!head)return;
    list.innerHTML='';head.innerHTML='';
    head.appendChild(listHead(t('Client list'),orgs.length));
    if(!orgs.length){list.appendChild(empty('users',t('No clients.'),t('Create your first client to give them a portal, or import a CSV.')));return;}
    if(total>orgs.length)list.appendChild(h('<p class="kzc-muted" role="note">'+esc(t('Showing the first {shown} of {total} clients — refine your search to narrow the list.',{shown:orgs.length,total:total}))+'</p>'));
    orgs.forEach(o=>{
      const row=rowEl({icon:'users',title:o.name,sub:[o.ref,o.kind,o.state].filter(Boolean).join(' · '),ariaLabel:o.name,
        meta:[h(badge(o.appOn?'success':'neutral',o.appOn?t('App on'):t('App off')))],onClick:()=>openOrg(o.id)});
      if(!o.appOn)row.classList.add('kzc-row--off'); // disabled apps read as quiet, same weight rule as read inbox rows
      list.appendChild(row);
    });
  }
}
async function openOrg(id,quiet){
  const seq=++VIEW_SEQ;
  // The summary must carry everything the dedicated views know about this
  // client — orgDetail alone only covers the admin half (members, links,
  // intake). Deliverables live behind their own list endpoints and were
  // invisible here: sent forms, document requests, board tasks, files.
  const [r,formsR,tplsR,reqsR,boardR,docsR]=await Promise.all([
    get('/api/portal/orgs/'+id),
    get('/api/portal/forms?orgId='+id+'&limit=10'),
    get('/api/portal/form-templates'),
    get('/api/portal/requests?orgId='+id),
    get('/api/portal/board?orgId='+id),
    get('/api/portal/orgs/'+id+'/documents'),
  ]);
  if(seq!==VIEW_SEQ)return; // superseded — never chrome() over a newer view
  // summary lists cap at 10 rows; the rest collapse into a count + a link to
  // the dedicated view (unbounded lists would bury the cards below them)
  const moreRow=(list,more,viewId,query)=>{
    const row=devRow('');
    row.querySelector('.kzc-dev__label').innerHTML='<span class="kzc-muted">'+esc(n('and 1 more','and %n more',more))+'</span>';
    if(viewId)devAct(row,btn(t('View all'),()=>{history.pushState({},'',INDEX_PATH+'?view='+viewId+(query||''));VIEWS[viewId]();},{sm:true,variant:'ghost',action:'view-all'}));
    list.appendChild(row);
  };
  // a failed fetch must never masquerade as an honest "none yet" state
  const failNote=(list)=>list.appendChild(h('<p class="kzc-muted">'+esc(t('Could not load this list.'))+'</p>'));
  // every mutation on this detail re-renders it — keep the reader's place
  const refreshOrg=(keepTop)=>refreshView(()=>openOrg(id,true),keepTop);
  if(!r.success){err(t('Not found.'));return;}
  const o=r.data.org,body=chrome('orgs',t('Client')+': '+o.name,t('Contacts, documents, requests and tasks for this client.'),null,quiet);
  // all client verbs live in the page-header action row — the wrapper card
  // they used to sit in duplicated the title and ate a full screen band
  const clientActions=[
    {label:t('All clients'),icon:'arrow-left',onClick:()=>{history.pushState({},'',INDEX_PATH+'?view=orgs');VIEWS.orgs();}},
    {id:'kzc-open-chat',label:t('Open chat'),onClick:()=>openConv(id,o.name)},
    {label:t('Edit details'),onClick:async()=>{
      const f=await ask(t('Client details'),null,t('Save'),[
        {name:'name',label:t('Name'),required:true,value:o.name},
        {name:'ref',label:t('Reference'),value:o.ref||''},
        {name:'bookUrl',label:t('Booking link (/pub/o/slug, optional)'),value:o.bookUrl||''},
        {name:'pcCustId',label:t('Invoicing app customer id (optional)'),value:o.pcCustId||''},
      ]);
      if(!f)return;
      const rr=await put('/api/portal/orgs/'+id,{name:f.name,ref:f.ref||null,bookUrl:f.bookUrl||null,pcCustId:f.pcCustId!==''?+f.pcCustId:null});
      if(!rr.success){err(rr.message||t('Invalid input'));return;}
      refreshOrg();
    }},
    {label:o.appOn?t('Deactivate app'):t('Activate app'),primary:!o.appOn,onClick:async()=>{
      const rr=await put('/api/portal/orgs/'+id,{appOn:o.appOn?false:true});
      if(rr.success)refreshOrg();else if(rr.error==='NO_PORTAL_SLOT')err(t('No free app slot (license).'));else err(rr.message||t('Error'));
    }},
  ];
  if(o.state==='active')clientActions.push({label:t('Offboard'),danger:true,onClick:async()=>{
    if(!(await confirmDlg(t('Offboard'),t('Chat will be archived and members lose access. Continue?'))))return;
    const rr=await post('/api/portal/orgs/'+id+'/offboard');
    const wn=rr&&rr.data&&rr.data.partialWarning==='sync_revoke_failed'?(rr.data.failed||0):0;
    await refreshOrg();
    if(wn>0){
      // failed share revokes leave live oc_share rows — surface, never silently
      const w=h('<p class="kzc-badge kzc-badge--warn kzc-warnbar" role="alert"></p>').firstElementChild;
      w.textContent=n('Offboarded — but 1 synced share could not be revoked. Open Desktop sync below and revoke it again.','Offboarded — but %n synced shares could not be revoked. Open Desktop sync below and revoke them again.',wn);
      // refreshOrg() swapped #kzc-body — prepend to the LIVE body, not the
      // detached pre-refresh element this closure still points at.
      const liveBody=document.getElementById('kzc-body');
      if(liveBody)liveBody.prepend(w);
    }else if(rr&&rr.success===false){err(rr.message||t('Error'));}
  }});
  pa(clientActions);
  // client info strip — one compact fact box instead of a titled wrapper
  // card: micro-labels over values, auto-fit columns fill the row
  const KIND_LABELS={company:t('Company'),private:t('Private'),object:t('Property'),other:t('Other')};
  const orgStateText=o.state==='active'?t('active'):t('offboarded');
  const info=h('<section class="kzc-orginfo" aria-label="'+esc(t('Client details'))+'"><dl></dl></section>').firstElementChild;
  const idl=info.querySelector('dl');
  [
    [t('Status'),badge(o.state==='active'?'success':'neutral',orgStateText)],
    [t('App access'),badge(o.appOn?'success':'neutral',o.appOn?t('active'):t('off'))],
    [t('Reference'),esc(o.ref||'—')],
    [t('Type'),esc(KIND_LABELS[o.kind]||o.kind||'—')],
    [t('Booking link'),esc(o.bookUrl||'—')],
    [t('Intake'),esc((r.data.intake&&r.data.intake.address)||'—')],
  ].forEach(([k,v])=>idl.appendChild(h('<div class="kzc-orginfo__fact"><dt>'+esc(k)+'</dt><dd>'+v+'</dd></div>').firstElementChild));
  body.appendChild(info);
  // document requests — the client's open/closed deliverables (requests?orgId=)
  const rq=card(t('Requests'),null);
  rq.body.appendChild(h('<div id="kzc-orgreqs" class="kzc-list"></div>'));
  body.appendChild(rq.card);
  const rl=body.querySelector('#kzc-orgreqs');
  const reqs=(reqsR.data&&reqsR.data.requests)||[];
  if(!reqsR.success)failNote(rl);
  else if(!reqs.length)rl.appendChild(h('<p class="kzc-muted">'+esc(t('No requests yet.'))+'</p>'));
  reqs.slice(0,10).forEach(q=>{
    const row=devRow('');
    row.querySelector('.kzc-dev__label').innerHTML=esc(q.title)+' '+badge(q.state==='open'?'info':'neutral',stateLabel(q.state))
      +' <span class="kzc-muted">'+esc(q.items.accepted+'/'+q.items.total+(q.deadline?' · '+q.deadline:''))+'</span>'
      +(q.overdue?' '+badge('warn',t('Overdue')):'');
    devAct(row,btn(t('View'),()=>{history.pushState({},'',INDEX_PATH+'?view=intake&tab=requests&client='+id+'&request='+q.id);vIntake('requests');},{sm:true,icon:'chevron-right',iconOnly:true,action:'view-request'}));
    rl.appendChild(row);
  });
  if(reqs.length>10)moreRow(rl,reqs.length-10,'requests','&client='+id);
  // board tasks scoped to this client (board?orgId=) — status column as badge
  const tk=card(t('Tasks'),null);
  tk.body.appendChild(h('<div id="kzc-orgtasks" class="kzc-list"></div>'));
  body.appendChild(tk.card);
  const tl=body.querySelector('#kzc-orgtasks');
  const cols=(boardR.data&&boardR.data.columns)||{};
  const tlist=[];
  Object.keys(cols).forEach(st=>(cols[st].cards||[]).forEach(cd=>tlist.push({st,cd,label:cols[st].label||st})));
  if(!boardR.success)failNote(tl);
  else if(!tlist.length)tl.appendChild(h('<p class="kzc-muted">'+esc(t('No tasks yet.'))+'</p>'));
  tlist.slice(0,10).forEach(tk2=>{
    const row=devRow('');
    row.querySelector('.kzc-dev__label').innerHTML=esc(tk2.cd.title)+' '+badge(tk2.st==='done'?'neutral':'info',tk2.label)
      +(tk2.cd.dueDate?' <span class="kzc-muted">'+esc(tk2.cd.dueDate)+'</span>':'')+(tk2.cd.overdue?' '+badge('warn',t('Overdue')):'');
    devAct(row,btn(t('Details'),()=>openTaskDetail(tk2.cd.id,refreshOrg),{sm:true,icon:'eye',iconOnly:true,action:'task-details'}));
    tl.appendChild(row);
  });
  if(tlist.length>10)moreRow(tl,tlist.length-10,'board');
  // send questionnaire — secondary action under approvals/forms workflows
  const qc=card(t('Questionnaires'),t('Send a form for the client to fill in.'));
  qc.body.appendChild(h('<div id="kzc-orgforms" class="kzc-list"></div>'));
  qc.actions.appendChild(btn(t('Send questionnaire'),async()=>{
    const tt=(tplsR.data&&tplsR.data.templates)||[];
    if(!tt.length){warnT(t('No form templates yet — create one under Questionnaires.'));return;}
    const f=await ask(t('Send questionnaire'),null,t('Send'),[{name:'tplId',label:t('Template'),type:'select',options:tt.map(tp=>[tp.id,tp.name])}]);
    if(!f)return;
    const rr=await post('/api/portal/forms',{orgId:id,tplId:+f.tplId});
    if(!rr.success){err(rr.message||t('Error'));return;}
    ok(rr.data&&rr.data.existing?t('Already open for this client.'):t('Sent.'));
  },{sm:true,icon:'plus'}));
  body.appendChild(qc.card);
  // the client's sent forms — the list the dedicated view shows, scoped here
  const fl=body.querySelector('#kzc-orgforms');
  const tplNames={};((tplsR.data&&tplsR.data.templates)||[]).forEach(tp=>{tplNames[tp.id]=tp.name;});
  const orgForms=(formsR.data&&formsR.data.forms)||[];
  if(!formsR.success)failNote(fl);
  else if(!orgForms.length)fl.appendChild(h('<p class="kzc-muted">'+esc(t('None sent yet.'))+'</p>'));
  orgForms.forEach(f=>{
    const row=devRow('');
    row.querySelector('.kzc-dev__label').innerHTML=esc(tplNames[f.tplId]||('#'+f.tplId))+' '+badge(f.state==='submitted'?'success':'info',t(f.state==='submitted'?'Submitted':'Open'))
      +(f.submittedAt?' <span class="kzc-muted">'+esc(new Date(f.submittedAt).toLocaleDateString())+'</span>':'');
    if(f.state==='submitted')devAct(row,btn(t('View'),()=>openForm(f.id),{sm:true,icon:'eye',iconOnly:true,action:'view-form'}));
    if(f.state==='open')devAct(row,btn(t('Remind'),async()=>{const rr=await post('/api/portal/forms/'+f.id+'/remind');rr.success?ok(t('Reminder sent.')):err(rr.message||t('Error'));},{sm:true,icon:'bell',iconOnly:true,action:'remind'}));
    if(f.state==='submitted')devAct(row,btn(t('Reopen'),async()=>{await post('/api/portal/forms/'+f.id+'/reopen');refreshOrg();},{sm:true,icon:'redo',iconOnly:true,action:'reopen'}));
    const csv=h('<a class="kzc-btn kzc-btn--sm kzc-icon-btn"></a>').firstElementChild;
    csv.href=base+'/api/portal/forms/'+f.id+'/export.csv';
    csv.setAttribute('aria-label',t('Export CSV'));csv.title=t('Export CSV');csv.innerHTML=icon('download');
    devAct(row,csv);
    fl.appendChild(row);
  });
  // the card lists the newest 10; a footer points at the full sent list
  const formsTotal=(formsR.data&&formsR.data.total)||orgForms.length;
  if(formsTotal>orgForms.length)moreRow(fl,formsTotal-orgForms.length,'forms');
  // fileid deep link into the Files app — shared by document and approval rows
  const fileUrl=fid=>(window.OC&&typeof OC.generateUrl==='function'?OC.generateUrl('/apps/files/?fileid='+fid):'/apps/files/?fileid='+fid);
  // approvals on documents (US-P23)
  const ac=card(t('Approvals'),t('Documents the client must formally approve or reject.'));
  ac.body.appendChild(h('<div id="kzc-appr" class="kzc-list"></div>'));
  // collect every file across the folder tree (approval picker — FM-07)
  const collectFiles=async()=>{
    const out=[],queue=[''],seen={};
    while(queue.length&&Object.keys(seen).length<60){
      const p=queue.shift();if(seen[p])continue;seen[p]=1;
      const dr=await get('/api/portal/orgs/'+id+'/documents'+(p?'?path='+encodeURIComponent(p):''));
      if(!dr.success)continue;
      (dr.data.folders||[]).forEach(fo=>queue.push(fo.path));
      (dr.data.files||[]).forEach(fl=>out.push({id:fl.id,name:(p?p+'/':'')+fl.name}));
    }
    return out;
  };
  ac.actions.appendChild(btn(t('Request approval'),async()=>{
    const files=await collectFiles();
    if(!files.length){warnT(t('No documents in this client\'s Dokumente folder yet.'));return;}
    const f=await ask(t('Request approval'),null,t('Send'),[
      {name:'fileId',label:t('Document'),type:'select',options:files.map(fl=>[fl.id,fl.name])},
      {name:'deadline',label:t('Deadline'),type:'date'},
      {name:'note',label:t('Note'),type:'textarea'},
    ]);
    if(!f)return;
    const rr=await post('/api/portal/orgs/'+id+'/approvals',{fileId:+f.fileId,deadline:f.deadline||null,note:f.note||null});
    rr.success?ok(t('Sent.')):err(rr.message||t('Error'));if(rr.success)refreshOrg();
  },{sm:true,icon:'plus'}));
  body.appendChild(ac.card);
  const ap=body.querySelector('#kzc-appr');
  const ar=await get('/api/portal/orgs/'+id+'/approvals');
  if(seq!==VIEW_SEQ)return;
  const aList=ar.success?(ar.data.approvals||[]):[];
  const asv={pending:'warn',approved:'success',rejected:'danger',withdrawn:'neutral',void:'neutral'};
  const asl={pending:t('pending'),approved:t('approved'),rejected:t('rejected'),withdrawn:t('withdrawn'),void:t('void')};
  if(!ar.success)failNote(ap);
  else{
    const today=window.KanzleiCheckDates.todayIsoDate();
    aList.slice(0,10).forEach(a=>{
      const row=devRow('');
      const fileCell=a.accessible?'<a href="'+esc(fileUrl(a.fileId))+'" target="_blank" rel="noopener">'+esc(a.fileName)+'<span class="kzc-sr-only"> '+esc(t('(opens in a new tab)'))+'</span></a>':esc(a.fileName);
      row.querySelector('.kzc-dev__label').innerHTML=fileCell+' '+badge(asv[a.state]||'neutral',stateLabel(a.state))
        +(a.deadline?' <span class="kzc-muted">'+esc(a.deadline)+'</span>':'')
        +(a.state==='pending'&&a.deadline&&a.deadline<today?' '+badge('warn',t('Overdue')):'');
      if(a.state==='pending')devAct(row,btn(t('Withdraw'),async()=>{await post('/api/portal/approvals/'+a.id+'/withdraw');refreshOrg();},{sm:true,action:'withdraw'}));
      const pf=h('<a class="kzc-btn kzc-btn--sm"></a>').firstElementChild;pf.textContent=t('Proof');pf.href=base+'/approvals/'+a.id+'/proof';devAct(row,pf);
      ap.appendChild(row);
    });
    if(!aList.length)ap.appendChild(h('<p class="kzc-muted">'+esc(t('No approvals yet.'))+'</p>'));
    else if(aList.length>10)moreRow(ap,aList.length-10,null);
  }
  // newest approval per file — the Documents rows below reuse this to mark
  // live workflow state (pending/approved/rejected) on the file itself
  const latestAppr={};aList.forEach(a=>{if(!latestAppr[a.fileId]||a.id>latestAppr[a.fileId].id)latestAppr[a.fileId]=a;});
  // client files — the Dokumente folder contents (orgDocuments endpoint);
  // sits right under Approvals: same files, workflow layer above inventory
  const dc=card(t('Documents'),t('Files and folders shared with the client.'));
  dc.body.appendChild(h('<div id="kzc-orgdocs" class="kzc-list"></div>'));
  dc.actions.appendChild(btn(t('Apply template'),async()=>{
    const rr=await post('/api/portal/orgs/'+id+'/docs-apply');
    rr.success?ok(t('Applied — ')+(rr.data.created||0)+' '+t('created')):err(rr.message||t('Error'));
    if(rr.success)renderDocs(docsPath);
  },{sm:true,icon:'folder'}));
  body.appendChild(dc.card);
  const dl=body.querySelector('#kzc-orgdocs');
  let docsPath='';
  // FM-07 drill-down: folders first, breadcrumb nav, per-folder writable
  // toggles for read-only sync bindings (FM-09).
  async function renderDocs(p){
    dl.innerHTML='';
    const dr=await get('/api/portal/orgs/'+id+'/documents'+(p?'?path='+encodeURIComponent(p):''));
    if(!dr.success){failNote(dl);return;}
    docsPath=p||'';
    const folders=dr.data.folders||[],files=dr.data.files||[];
    const nav=h('<div class="kzc-crumbs" aria-label="'+esc(t('Folders'))+'"></div>').firstElementChild;
    const crumb=(label,pp)=>{const b=btn(label,()=>renderDocs(pp),{sm:true,variant:'ghost'});nav.appendChild(b);};
    crumb(t('All documents'),'');
    const segs=(p||'').split('/').filter(Boolean);
    segs.forEach((seg,i)=>{nav.appendChild(document.createTextNode(' / '));crumb(seg,segs.slice(0,i+1).join('/'));});
    dl.appendChild(nav);
    folders.forEach(fo=>{
      const row=devRow(''),lbl=row.querySelector('.kzc-dev__label');
      const a=h('<a class="kzc-doclink" href="#">'+icon('folder')+'</a>').firstElementChild;
      a.appendChild(document.createTextNode(fo.name));
      a.addEventListener('click',e=>{e.preventDefault();renderDocs(fo.path);});
      lbl.appendChild(a);
      if(fo.writable)lbl.insertAdjacentHTML('beforeend',' '+badge('success',t('client writable')));
      devAct(row,btn(fo.writable?t('Revoke write'):t('Allow write'),async()=>{
        const rr=await post('/api/portal/orgs/'+id+'/folder-writable',{nodeId:fo.nodeId,on:!fo.writable});
        rr.success?ok(fo.writable?t('Write access revoked.'):t('Folder is now writable for read-only links.')):err(rr.message||t('Error'));
        if(rr.success)renderDocs(docsPath);
      },{sm:true,variant:'ghost'}));
      dl.appendChild(row);
    });
    renderDocFiles(files);
    if(!folders.length&&!files.length)dl.appendChild(h('<p class="kzc-muted">'+esc(t('This folder is empty.'))+'</p>'));
  }
  function renderDocFiles(files){
  const fb=n=>{n=+n||0;const u=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++;}return (i?n.toFixed(n<10?1:0):Math.round(n))+' '+u[i];};
  // live-workflow signal: the newest approval per file (max id) — pending,
  // approved and rejected are file states worth showing; withdrawn/void mean
  // the workflow died, so the file is just a file again
    // the server only marks a file accessible when it resolves in the staff
    // member's own Files view — a missing flag means plain text, never a
    // link that lands on a share the user cannot open
    files.slice(0,10).forEach(fl2=>{
      const row=devRow(''),lbl=row.querySelector('.kzc-dev__label');
      if(fl2.accessible){
        const a=h('<a class="kzc-doclink" target="_blank" rel="noopener"><span class="kzc-sr-only"> '+esc(t('(opens in a new tab)'))+'</span></a>').firstElementChild;
        a.href=fileUrl(fl2.id);a.title=t('Open in Files');a.insertBefore(document.createTextNode(fl2.name),a.firstChild);
        lbl.appendChild(a);
      }else lbl.appendChild(document.createTextNode(fl2.name));
      const la=latestAppr[fl2.id];
      if(la&&(la.state==='pending'||la.state==='approved'||la.state==='rejected'))lbl.insertAdjacentHTML('beforeend',' '+badge(asv[la.state]||'neutral',asl[la.state]||la.state));
      lbl.appendChild(h('<span class="kzc-muted"> · '+esc(fb(fl2.size))+'</span>').firstElementChild);
      // request approval for THIS file — the Freigaben-card action makes the
      // user re-pick it from a select; the doc row is the natural verb site
      if(fl2.accessible)devAct(row,btn(t('Request approval'),async()=>{
        const f=await ask(t('Request approval'),esc(fl2.name),t('Send'),[
          {name:'deadline',label:t('Deadline'),type:'date'},
          {name:'note',label:t('Note'),type:'textarea'},
        ]);
        if(!f)return;
        const rr=await post('/api/portal/orgs/'+id+'/approvals',{fileId:fl2.id,deadline:f.deadline||null,note:f.note||null});
        rr.success?ok(t('Sent.')):err(rr.message||t('Error'));if(rr.success)refreshOrg();
      },{sm:true,icon:'file-check',iconOnly:true,action:'request-approval'}));
      dl.appendChild(row);
    });
    if(files.length>10)moreRow(dl,files.length-10,null);
  }
  await renderDocs('');
  const mc=card(t('Contacts'),t('Portal users of this client — they sign in by e-mail code.'));
  mc.body.appendChild(h('<div id="kzc-members" class="kzc-list"></div>'));
  mc.actions.appendChild(btn(t('Add contact'),async()=>{
    const f=await ask(t('Add contact'),null,t('Add'),[{name:'email',label:t('E-mail'),type:'email',required:true},{name:'displayName',label:t('Name')}]);
    if(!f)return;
    const rr=await post('/api/portal/orgs/'+id+'/members',{email:f.email,displayName:f.displayName});
    rr.success?ok(t('Added.')):err(rr.message||t('Error'));if(rr.success)refreshOrg();
  },{sm:true,icon:'plus'}));
  body.appendChild(mc.card);
  const ml=body.querySelector('#kzc-members');
  (r.data.members||[]).forEach(m=>{
    const row=devRow(''),lbl=row.querySelector('.kzc-dev__label');
    lbl.appendChild(document.createTextNode(m.displayName||m.email));
    // the e-mail is the portal login — always inspectable: a typo made at
    // setup would otherwise be invisible and uncorrectable forever
    if(m.email&&m.email!==m.displayName)lbl.appendChild(h('<span class="kzc-muted">'+esc(m.email)+'</span>'));
    lbl.appendChild(h(badge({active:'success'}[m.status]||'neutral',stateLabel(m.status))));
    devAct(row,btn(t('Edit contact'),async()=>{
      const f=await ask(t('Edit contact'),null,t('Save'),[
        {name:'email',label:t('E-mail'),type:'email',required:true,value:m.email},
        {name:'displayName',label:t('Name'),value:m.displayName},
      ]);
      if(!f)return;
      const rr=await put('/api/portal/orgs/'+id+'/members/'+m.identityId,{email:f.email,displayName:f.displayName});
      rr.success?ok(t('Saved.')):err(rr.message||t('Error'));if(rr.success)refreshOrg();
    },{sm:true,icon:'edit',iconOnly:true,action:'edit-contact'}));
    if(ME_ADMIN&&m.status==='active'){
      devAct(row,btn(t('Disable'),async()=>{
        const rr=await put('/api/portal/identities/'+m.identityId+'/status',{status:'disabled'});
        if(!rr.success){err(rr.message||t('Error'));return;}
        ok(t('Deactivated.'));
        refreshOrg();
      },{sm:true,variant:'secondary',action:'identity-toggle'}));
    }else if(ME_ADMIN&&m.status==='disabled'){
      devAct(row,btn(t('Enable'),async()=>{
        const rr=await put('/api/portal/identities/'+m.identityId+'/status',{status:'active'});
        if(!rr.success){err(rr.message||t('Error'));return;}
        ok(t('Activated.'));
        refreshOrg();
      },{sm:true,variant:'secondary',action:'identity-toggle'}));
    }
    devAct(row,btn(t('Remove'),async()=>{await del('/api/portal/orgs/'+id+'/members/'+m.identityId);refreshOrg();},{sm:true}));
    ml.appendChild(row);
  });
  if(!(r.data.members||[]).length)ml.appendChild(h('<p class="kzc-muted">'+esc(t('No contacts yet.'))+'</p>'));
  // responsible staff contacts (US-P25)
  const rc=card(t('Responsible staff'),t('Colleagues assigned to this client — shown in "Only my clients" filters.'));
  rc.body.appendChild(h('<div id="kzc-resp" class="kzc-list"></div>'));
  rc.actions.appendChild(btn(t('Set responsible staff'),async()=>{
    const dlg=dlgShell(t('Set responsible staff'),pickerField('rs-q',t('Responsible staff'),t('Search users…')),t('Save'));
    document.body.appendChild(dlg);
    let pk;
    pk=dirPicker(dlg.querySelector('.kzc-picker'),(r.data.contacts||[]).map(c=>c.user_id||c.userId),'/api/portal/users/search',ids=>{if(ids.length>5){pk.setSelected(pk.getSelected().slice(0,5));warnT(t('Choose up to five colleagues.'));}});
    dlg.addEventListener('close',async()=>{
      if(dlg.returnValue!=='ok'){dlg.remove();return;}
      const uids=pk.getSelected().map(x=>x.id).slice(0,5);
      const rr=await put('/api/portal/orgs/'+id+'/contacts',{userIds:uids});
      rr.success||rr.status===204?ok(t('Saved.')):err(rr.message||t('Error'));dlg.remove();refreshOrg();
    });
    dlg.showModal();
  },{sm:true}));
  body.appendChild(rc.card);
  const resp=body.querySelector('#kzc-resp');
  (r.data.contacts||[]).forEach(ct=>{
    resp.appendChild(devRow(ct.user_id||ct.userId));
  });
  if(!(r.data.contacts||[]).length)resp.appendChild(h('<p class="kzc-muted">'+esc(t('Nobody assigned yet.'))+'</p>'));
  renderSyncSection(id,body,r.data);
  const uc=card(t('Upload links'),t('Public upload addresses — for files from people without a portal account.'));
  uc.body.appendChild(h('<div id="kzc-ulinks" class="kzc-list"></div>'));
  body.appendChild(uc.card);
  const ul=body.querySelector('#kzc-ulinks');
  (r.data.ulinks||[]).forEach(l=>{
    const row=devRow(''),ll=row.querySelector('.kzc-dev__label');
    ll.appendChild(document.createTextNode(l.label+' · '+l.usedFiles+'/'+l.maxFiles));
    ll.appendChild(h('<span class="kzc-muted">'+esc(t('until')+' '+new Date(l.expiresAt).toLocaleDateString())+'</span>'));
    const st=l.revoked?'revoked':(new Date(l.expiresAt)<new Date()?'expired':'active');
    ll.appendChild(h(badge({active:'success',expired:'warn'}[st]||'neutral',t(st))));
    // create-similar (icon-only) + revoke — expired/exhausted links get a
    // fresh link without re-typing label and limits
    devAct(row,btn(t('Create similar'),()=>createUlink(l),{sm:true,icon:'redo',iconOnly:true}));
    if(!l.revoked)devAct(row,btn(t('Revoke'),async()=>{await del('/api/portal/ulinks/'+l.id);refreshOrg();},{sm:true}));
    ul.appendChild(row);
  });
  if(!(r.data.ulinks||[]).length)ul.appendChild(h('<p class="kzc-muted">'+esc(t('No links yet.'))+'</p>'));
  const createUlink=async(pre)=>{
    const f=await ask(t('Create upload link'),null,t('Create'),[
      {name:'label',label:t('Label'),required:true,value:pre&&pre.label},
      {name:'expiryDays',label:t('Valid (days)'),type:'number',min:1,max:30,value:pre?Math.max(1,Math.min(30,Math.round((new Date(pre.expiresAt)-new Date(pre.createdAt))/864e5))):7,hint:t('1–30 days')},
      {name:'maxFiles',label:t('Max. files'),type:'number',min:1,max:50,value:pre?pre.maxFiles:20,hint:t('1–50 files')},
      {name:'maxMb',label:t('Max. total size (MB)'),type:'number',min:1,max:1024,value:pre?Math.round(pre.maxBytes/1048576):100,hint:t('1–1024 MB')},
      {name:'showOrg',label:t('Show client name on the upload page'),type:'checkbox',value:!!(pre&&pre.showOrg)},
    ]);
    if(!f)return;
    // server clamps to 1–30/1–50/1MB–1GB — match here so the UI never
    // silently "corrects" a typed value into something else (negative
    // days created already-expired links with no hint whatsoever)
    const rr=await post('/api/portal/orgs/'+id+'/ulinks',{label:f.label,expiryDays:Math.max(1,Math.min(30,Math.round(+f.expiryDays||7))),maxFiles:Math.max(1,Math.min(50,Math.round(+f.maxFiles||20))),maxBytes:Math.max(1,Math.min(1024,Math.round(+f.maxMb||100)))*1048576,showOrg:!!f.showOrg});
    if(!rr.success){err(rr.message||t('Error'));return;}
    // the token is stored hashed — the URL is shown ONCE and can never be
    // re-rendered. Readonly auto-selected input + copy button, no default
    // ask() field (that rendered a pointless empty input next to the URL).
    const url=rr.data.link.url;
    const dd=dlgShell(t('Link created'),
      '<p class="kzc-dialog__text kzc-muted">'+esc(t('Shown only once — save this link now.'))+'</p>'
      +'<div class="kzc-field"><label class="kzc-label" for="kzc-ulink-url">'+esc(t('URL'))+'</label>'
      +'<input id="kzc-ulink-url" class="kzc-input" readonly value="'+esc(url)+'"></div>',t('Done'));
    dd.querySelector('.kzc-dialog__cancel').remove();
    const uinp=dd.querySelector('#kzc-ulink-url');
    dd.querySelector('.kzc-dialog__actions').prepend(btn(t('Copy'),async()=>{
      try{await navigator.clipboard.writeText(url);ok(t('Copied.'));}catch(e){uinp.select();}
    },{action:'copy'}));
    dd.addEventListener('close',()=>dd.remove());
    document.body.appendChild(dd);dd.showModal();
    uinp.focus();uinp.select();
    refreshOrg();
  };
  const ub=btn(t('Upload link'),()=>createUlink(null),{icon:'plus',sm:true});
  uc.actions.appendChild(ub);
  // intake address (US-P24)
  const ik=(r.data.intake)||{};
  const ic=card(t('E-mail intake'),t('The client mails files to a generated address — they land in Uploads.'));
  const stRow=h('<div class="kzc-kvrow"><span>'+esc(t('Status'))+'</span><b></b></div>').firstElementChild;
  stRow.querySelector('b').innerHTML=ik.address?badge('success',t('active')):(ik.enabled?badge('warn',t('Waiting for setup')):badge('neutral',t('disabled')));
  ic.body.appendChild(stRow);
  if(ik.address){
    const inRow=h('<div class="kzc-kvrow"><span>'+esc(t('Address'))+'</span><b><code class="kzc-mono"></code></b></div>').firstElementChild;
    inRow.querySelector('code').textContent=ik.address;
    const cp=btn(t('Copy'),async()=>{try{await navigator.clipboard.writeText(ik.address);ok(t('Copied.'));}catch(e){}},{sm:true,action:'copy'});
    const bEl=inRow.querySelector('b');
    bEl.appendChild(document.createTextNode(' '));
    bEl.appendChild(cp);
    ic.body.appendChild(inRow);
  }else if(ik.enabled&&!ik.configured){
    ic.body.appendChild(h('<p class="kzc-muted">'+esc(t('Set the intake local part and domain under Settings → E-mail to activate the address.'))+' <a class="kzc-link" href="'+esc(base+'/settings/mail')+'">'+esc(t('Open e-mail settings'))+'</a></p>'));
  }
  ic.actions.appendChild(btn(ik.enabled?t('Disable'):t('Enable'),async()=>{
    if(ik.enabled&&!(await confirmDlg(t('Disable'),t('Incoming mail to this address is dropped silently. Continue?'))))return;
    const rr=await put('/api/portal/orgs/'+id+'/intake',{enabled:!ik.enabled});
    if(rr.success)refreshOrg();else err(rr.message||t('Error'));
  },{sm:true,action:'intake-toggle'}));
  if(ik.address)ic.actions.appendChild(btn(t('Rotate address'),async()=>{
    if(!(await confirmDlg(t('Rotate'),t('The old address stops working immediately. Continue?'))))return;
    await post('/api/portal/orgs/'+id+'/intake/rotate');refreshOrg();
  },{sm:true,action:'intake-rotate'}));
  body.appendChild(ic.card);
  /* UX-11 Onboarding card (AS-1: Einrichtungen = setup actions): the four
     gates a new client must pass — app access, intake address, upload
     link, first contact. Each row shows done/todo and jumps to its
     control; built here where every helper exists, mounted under the
     info strip. */
  const obc=card(t('Onboarding'),t('What this client still needs before they are fully set up.'));
  const obList=h('<div class="kzc-list"></div>').firstElementChild;
  const obRow=(done,label,action)=>{
    const row=devRow('');
    row.querySelector('.kzc-dev__label').innerHTML=badge(done?'success':'warn',done?t('Done'):t('To do'))+' '+esc(label);
    if(!done&&action)devAct(row,action);
    obList.appendChild(row);
  };
  obRow(o.appOn,t('Portal access activated'),btn(t('Activate'),async()=>{
    const rr=await put('/api/portal/orgs/'+id,{appOn:true});
    if(rr.success)refreshOrg();else if(rr.error==='NO_PORTAL_SLOT')err(t('No free app slot (license).'));else err(rr.message||t('Error'));
  },{sm:true,variant:'primary'}));
  obRow(!!ik.address,t('Intake e-mail address live'),btn(t('Enable'),async()=>{
    const rr=await put('/api/portal/orgs/'+id+'/intake',{enabled:true});
    if(rr.success)refreshOrg();else err(rr.message||t('Error'));
  },{sm:true}));
  const liveLinks=(r.data.ulinks||[]).filter(l=>!l.revoked);
  obRow(liveLinks.length>0,t('Upload link created'),btn(t('Create link'),()=>createUlink(null),{sm:true}));
  obRow((r.data.members||[]).length>0,t('At least one contact invited'),btn(t('Add contact'),async()=>{
    const f=await ask(t('Add contact'),null,t('Add'),[{name:'email',label:t('E-mail'),type:'email',required:true},{name:'displayName',label:t('Name')}]);
    if(!f)return;
    const rr=await post('/api/portal/orgs/'+id+'/members',{email:f.email,displayName:f.displayName});
    rr.success?ok(t('Added.')):err(rr.message||t('Error'));if(rr.success)refreshOrg();
  },{sm:true}));
  obc.body.appendChild(obList);
  info.after(obc.card);
  // invoices (the invoicing app facade)
  if(r.data.invoiceAvailable){
    const vc=card(t('Invoices'),null);
    const inv=(r.data.invoices)||[];
    if(!inv.length)vc.body.appendChild(h('<p class="kzc-muted">'+esc(t('No invoices.'))+'</p>'));
    else vc.body.appendChild(h('<div>'+inv.map(i=>'<div class="kzc-kvrow"><span>'+esc(i.ref||('#'+i.id))+(i.overdue?' ⚠':'')+'</span><b>'+esc(stateLabel(i.status))+'</b></div>').join('')+'</div>'));
    body.appendChild(vc.card);
  }
  commitBody(body,seq);
}

/* ── Desktop-Sync (nc-user-binding §7) ──
   One control per member: toggle + chip. Three display states only
   (D-B20): Aktiv | Ausstehend | Problem+repair. The two-layer model
   (identity bind vs org share) never leaks into the UI (D-B19). */
const SYNC_CHIP={
  active:['success',()=>t('Active')],
  pending_accept:['warn',()=>t('Pending (recipient must accept the share)')],
  disabled:['neutral',()=>t('Paused by you')],
  broken_user:['danger',()=>t('Problem — account missing or disabled')],
  broken_share:['danger',()=>t('Problem — share missing')],
  broken_perms:['danger',()=>t('Problem — permissions changed')],
  staff_conflict:['danger',()=>t('Problem — account is staff')],
};
function syncChip(state){
  const c=SYNC_CHIP[state]||['neutral',()=>stateLabel(state)];
  const el=h('<span class="kzc-badge kzc-chip kzc-badge--'+c[0]+'"><span class="kzc-badge__dot" aria-hidden="true"></span><span class="kzc-badge__label"></span></span>').firstElementChild;
  el.querySelector('.kzc-badge__label').textContent=c[1]();
  return el;
}
async function syncSetupDialog(orgId,member){
  const s=await get('/api/portal/identities/'+member.identityId+'/nc-suggest');
  if(!s.success){err(s.message||t('Error'));return;}
  if(!s.data.doorRestricted){warnT(t('Desktop sync requires a restricted access door — see Settings → General.'));return;}
  if(s.data.ncUid){
    // already bound (AC-3): show the bound account + inline unbind escape
    const u=await confirmDlg(t('Already linked'),t('This person is linked to Nextcloud account')+' "'+s.data.ncUid+'". '+t('Unlink now?'));
    if(u){const rr=await api('/api/portal/identities/'+member.identityId+'/nc-bind',{method:'DELETE'});rr.success?ok(t('Unlinked.')):err(rr.message||t('Error'));refreshView(()=>openOrg(orgId,true));}
    return;
  }
  const dlg=dlgShell(t('Set up desktop sync'),
    '<p class="kzc-muted">'+esc(t('The client receives their files as a synced folder on their PC — via their existing Nextcloud account.'))+'</p>'
    +'<div class="kzc-field"><label class="kzc-label" for="sd-q">'+esc(t('Nextcloud account'))+'</label><input id="sd-q" class="kzc-input" autocomplete="off"><div id="sd-hits" class="kzc-list"></div><input id="sd-uid" type="hidden"></div>'
    +'<fieldset class="kzc-fieldset"><legend>'+esc(t('Access'))+'</legend>'
    +'<label class="kzc-label"><input type="radio" name="sd-perms" value="rw" checked> '+esc(t('Read & write'))+'</label>'
    +'<label class="kzc-label"><input type="radio" name="sd-perms" value="ro"> '+esc(t('Read only'))+'</label></fieldset>'
    +'<p id="sd-err" class="kzc-field-error" role="alert" hidden></p>',t('Link & enable'));
  document.body.appendChild(dlg);
  const q=dlg.querySelector('#sd-q'),hits=dlg.querySelector('#sd-hits'),uidI=dlg.querySelector('#sd-uid'),okB=dlg.querySelector('.kzc-btn--primary'),errE=dlg.querySelector('#sd-err');
  okB.disabled=true;
  const sug=s.data.suggest;
  let sdSeq=0;
  const fill=async(term)=>{
    const seq=++sdSeq;
    const r=await get('/api/portal/users/search?q='+encodeURIComponent(term));
    if(seq!==sdSeq||!dlg.isConnected)return; // superseded/closed — never paint stale hits
    hits.innerHTML='';
    ((r.data&&r.data.users)||[]).forEach(u=>{
      const b=document.createElement('button');b.type='button';b.className='kzc-row';
      b.textContent=u.displayName+' ('+u.uid+')'+(u.email?' — '+u.email:'')+(u.staff?' ⚠ '+t('staff'):'');
      if(u.staff){b.disabled=true;b.title=t('Staff accounts cannot be linked');}
      b.onclick=()=>{uidI.value=u.uid;q.value=u.displayName+' ('+u.uid+')';okB.disabled=false;hits.innerHTML='';};
      hits.appendChild(b);
    });
  };
  if(sug){uidI.value=sug.uid;q.value=sug.displayName+' ('+sug.uid+')';okB.disabled=false;}
  let deb=null;q.addEventListener('input',()=>{clearTimeout(deb);uidI.value='';okB.disabled=true;deb=setTimeout(()=>fill(q.value),300);});
  dlg.addEventListener('close',async()=>{
    if(dlg.returnValue!=='ok'){dlg.remove();return;}
    const perms=dlg.querySelector('input[name="sd-perms"]:checked').value;
    const attempt=async(acceptMismatch,acceptShared)=>{
      const r=await put('/api/portal/identities/'+member.identityId+'/nc-bind',{ncUid:uidI.value,acceptMismatch:acceptMismatch?'1':'0',acceptShared:acceptShared?'1':'0'});
      if(r.success)return 'ok';
      return r.error||'ERR';
    };
    const bindAndEnable=async()=>{
      const res=await attempt(false,false);
      if(res==='SYNC_EMAIL_MISMATCH'||res==='SYNC_UID_SHARED'){
        // confirm gate stays inside the same dialog — the click IS the control
        const warn2=res==='SYNC_EMAIL_MISMATCH'?t('The account e-mail differs from the portal e-mail. Link anyway?'):t('This account is already linked to another person. Link anyway?');
        if(!(await confirmDlg(t('Please confirm'),warn2)))return 'aborted';
        const again=await attempt(true,true);
        if(again!=='ok')return again;
      }else if(res!=='ok')return res;
      const en=await post('/api/portal/orgs/'+orgId+'/sync',{identityId:member.identityId,perms});
      return en.success?'ok':(en.error||'ERR');
    };
    const out=await bindAndEnable();
    const msg={ok:t('Desktop sync enabled.'),SYNC_UID_UNKNOWN:t('Account not found.'),SYNC_UID_IS_STAFF:t('Staff accounts cannot be linked'),SYNC_UID_DISABLED:t('Activate the account in user administration first.'),SYNC_ALREADY_BOUND:t('Already linked — unlink first.'),SYNC_NOT_BOUND:t('Link the account first.'),SYNC_ORG_OFFBOARDED:t('Client is offboarded.'),SYNC_DOOR_OPEN:t('Desktop sync requires a restricted access door.'),NO_SHARE_PERM:t('Check share permission on the documents folder.'),NO_DOCS_ROOT:t('Documents root is not configured.'),aborted:t('Cancelled.')}[out]||t('Error');
    out==='ok'?ok(msg):out==='aborted'?status(msg):err(msg);
    dlg.remove();
    refreshView(()=>openOrg(orgId,true));
  });
  dlg.showModal();
}
function renderSyncSection(orgId,body,data){
  const c=card(t('Desktop sync'),t('The client receives their files as a synced folder on their PC — via their existing Nextcloud account.'));
  body.appendChild(c.card);
  c.body.appendChild(h('<div class="kzc-sync-list"></div>'));
  const list=c.body.querySelector('.kzc-sync-list');
  if(!data.doorRestricted){
    const nEl=h('<p class="kzc-muted"></p>').firstElementChild;
    nEl.textContent=t('Desktop sync is unavailable while the access door is open — restrict it under Settings → General.');
    list.appendChild(nEl);return; // proactive notice (US-S16), no dead-end error
  }
  const bindings={};(data.sync||[]).forEach(b=>bindings[b.identityId]=b);
  const members=(data.members||[]).filter(m=>m.status==='active');
  if(!members.length){list.appendChild(h('<p class="kzc-muted">'+esc(t('No contacts yet.'))+'</p>'));return;}
  members.forEach(m=>{
    const row=devRow((m.displayName||m.email)+(m.ncUid?' — '+(m.ncDisplay||m.ncUid):''));
    row.classList.add('kzc-sync-row');
    const b=bindings[m.identityId];
    const wrap=row.querySelector('.kzc-actions');
    if(b){
      wrap.appendChild(syncChip(b.state));
      if(m.ncUidMismatch){const w=h('<span class="kzc-badge kzc-chip kzc-badge--warn"></span>').firstElementChild;w.textContent=t('e-mail differs');wrap.appendChild(w);}
      if(ME_ADMIN&&['broken_share','broken_perms'].includes(b.state)){
        const rp=btn(t('Repair'),async()=>{const rr=await post('/api/portal/sync/'+b.bindingId+'/repair',{});rr.success?ok(t('Repaired.')):err(rr.message||t('Error'));refreshView(()=>openOrg(orgId,true));},{variant:'primary',sm:true});wrap.appendChild(rp);
      }
      if(ME_ADMIN){
        const tog=btn(t('Off'),async()=>{
          if(!(await confirmDlg(t('Turn off sync'),t('The client loses folder access via their Nextcloud account. Continue?'))))return;
          const rr=await api('/api/portal/sync/'+b.bindingId,{method:'DELETE'});rr.success?ok(t('Sync off.')):err(rr.message||t('Error'));refreshView(()=>openOrg(orgId,true));
        },{sm:true});wrap.appendChild(tog);
      }
    }else if(ME_ADMIN){
      const st=btn(t('Set up'),()=>syncSetupDialog(orgId,m),{variant:'primary',sm:true});wrap.appendChild(st);
    }
    list.appendChild(row);
  });
}

/* ── Uploads ── */
let UPLOAD_SORT={key:'received',dir:'desc'}; // persists across state-pill reloads
async function vUploads(){
  const body=embedBody('files');
  if(!body){await vIntake('files');return;}
  VIEW_SEQ++;
  // recipe-B labeled pill bar — identical chrome to inbox/people quick filters
  const {wrap:flt,bar:upBar}=pillBarEl('kzc-uploads-show',t('Show'));
  upBar.appendChild(pillEl('open',t('Open'),true));
  upBar.appendChild(pillEl('abgelegt',t('Done'),false));
  body.appendChild(flt);
  const host=document.createElement('div');
  body.appendChild(host);
  let state='open',loadSeq=0;
  const STATES={
    open:{head:t('Open uploads'),empty:[t('No open uploads.'),t('Files from portal uploads, upload links and e-mail intake show up here.')]},
    abgelegt:{head:t('Processed uploads'),empty:[t('Nothing processed yet.'),t('Files you filed or shared with the client show up here.')],chip:['success',t('Done')]},
  };
  const ROW_CHIP={neu:['info',t('new')],eingesehen:['info',t('In progress')],abgelegt:['success',t('Done')]};
  const review=async(u,target)=>{
    let rr=await put('/api/portal/uploads/'+u.id+'/review',{state:target});
    if(rr.error==='UPLOAD_MODIFIED'){
      if(!await confirmDlg(t('File modified'),t('The file changed after it was uploaded. Continue anyway?')))return;
      rr=await put('/api/portal/uploads/'+u.id+'/review',{state:target,reack:true});
    }
    if(rr.success){ok(t('File archived.'));load();}else err(rr.message||t('Error'));
  };
  const load=async()=>{
    const seq=++loadSeq,vseq=VIEW_SEQ;
    const r=await get('/api/portal/uploads?state='+encodeURIComponent(state));
    if(seq!==loadSeq||vseq!==VIEW_SEQ)return;
    host.textContent='';
    if(!r.success){host.appendChild(emptyErr(t('Could not load uploads.'),r.message||t('Please try again.')));return;}
    const ups=(r.data&&r.data.uploads)||[];
    const S=STATES[state];
    host.appendChild(listHead(S.head,ups.length));
    if(!ups.length){host.appendChild(empty('upload',S.empty[0],S.empty[1]));return;}
    const isDone=state==='abgelegt';
    const stateCell=u=>{const c=ROW_CHIP[u.state]||['neutral',u.state];return badge(c[0],c[1]);};
    const reviewedCell=u=>'<div class="kzc-cell-meta">'+esc((u.reviewedBy||'')+(u.reviewedAt?' · '+new Date(u.reviewedAt).toLocaleString():''))+'</div>';
    const rowsHtml=ups.map((u,i)=>{
      const fileCell='<td data-cell="'+esc(t('File'))+'"><a class="kzc-upfile" href="'+esc(base+'/api/portal/uploads/'+u.id+'/file')+'" data-fid="'+u.id+'">'+esc(u.fileName)+'</a></td>';
      const common='<td data-cell="'+esc(t('Client'))+'">'+esc(u.orgName)+'</td><td data-cell="'+esc(t('From'))+'">'+esc(u.uploader+' · '+sourceLabel(u.source))+'</td><td data-cell="'+esc(t('Received'))+'" data-sort-value="'+esc(u.createdAt)+'">'+esc(new Date(u.createdAt).toLocaleString())+'</td>';
      const dup=u.duplicate?badge('warn',t('DUPLICATE')):'';
      if(isDone)return '<tr data-i="'+i+'">'+fileCell+common+'<td data-cell="'+esc(t('Processed'))+'">'+stateCell(u)+dup+reviewedCell(u)+'</td></tr>';
      return '<tr data-i="'+i+'">'+fileCell+common+'<td data-cell="'+esc(t('State'))+'">'+stateCell(u)+dup+(u.state==='eingesehen'?reviewedCell(u):'')+'</td><td class="kzc-table-actions-col"><div class="kzc-table-actions" data-i="'+i+'"></div></td></tr>';
    }).join('');
    const heads=isDone?[t('File'),t('Client'),t('From'),t('Received'),t('Processed')]:[t('File'),t('Client'),t('From'),t('Received'),t('State'),t('Actions')];
    const tw=tbl(heads,rowsHtml,'kzc-table--uploads');
    /* §3.20 sortable headers — client-side, the state slice is fully loaded
       (≤500 rows). Received defaults newest-first matching the API order. */
    KZC.initTableSort({table:tw.querySelector('table'),columns:{0:'file',1:'client',3:'received'},types:{received:'date'},
      initial:{key:UPLOAD_SORT.key||'received',dir:UPLOAD_SORT.dir||'desc'},
      onSort:(k,d)=>{UPLOAD_SORT={key:k,dir:d};}});
    host.appendChild(tw);
    tw.addEventListener('click',e=>{
      const a=e.target.closest('a.kzc-upfile');
      if(a){e.preventDefault();openUploadFile(+a.dataset.fid);}
    });
    tw.querySelectorAll('.kzc-table-actions').forEach(act=>{
      const u=ups[+act.dataset.i];
      act.appendChild(btn(t('Share with client'),async()=>{
        if(!await confirmDlg(t('Share with client'),t('The file is moved to the client\'s "Dokumente" folder — they can see and download it in their portal.')))return;
        const rr=await post('/api/portal/uploads/'+u.id+'/publish');
        if(rr.success){ok(t('Published to Dokumente.'));load();}else err(rr.message||t('Error'));
      },{sm:true,icon:'upload',iconOnly:true}));
      act.appendChild(btn(t('Done'),()=>review(u,'abgelegt'),{variant:'primary',sm:true,icon:'check-circle'}));
    });
  };
  window.CheckViewComponents.pillGroup(upBar,v=>{if(v!==state){state=v;load();}});
  load(); // pillGroup only reports changes — the open slice must self-start
}

/* ── Settings — one URL per topic (/settings/{section}). General opens with
   the old Access page (door, then sign-in) as grey-header sections, then
   appearance, documents and diagnostics. Other pages keep the first
   section's sentence under the title. Catalog order is SettingsSectionCatalog. */
const SETTINGS_SECTIONS={
  general:()=>t('General'),
  mail:()=>t('Inbound e-mail'),
  license:()=>t('License'),
};
const SETTINGS_LEADS={
  general:()=>t('How the office and its clients use the app: access, sign-in and where documents are kept.'),
  mail:()=>t('Poll an IMAP mailbox — client attachments land in Uploads.'),
  license:()=>t('Portal clients and mobile seats on this instance.'),
};
/* Retired settings URLs land on these ids. The hash is allowlisted —
   location.hash is never passed to querySelector. */
const SETTINGS_LANDING={'#kzc-settings-access':'kzc-settings-access','#kzc-settings-documents':'kzc-settings-documents','#kzc-settings-diagnostics':'kzc-settings-diagnostics'};
function settingsBlock(){return h('<div class="kzc-settings-block"></div>').firstElementChild;}
function sectionCard(title,lead,id){
  const c=card(title,lead);
  c.card.id=id;
  c.card.setAttribute('role','region');
  const h2=c.card.querySelector('.kzc-card__title');
  h2.id=id+'-h';
  h2.tabIndex=-1;
  c.card.setAttribute('aria-labelledby',h2.id);
  return c;
}
function landSettingsHash(){
  const id=SETTINGS_LANDING[location.hash];
  if(!id)return;
  const el=document.getElementById(id);
  if(!el)return;
  el.scrollIntoView({block:'start'});
  const head=document.getElementById(id+'-h');
  if(head)head.focus({preventScroll:true});
}
async function vSettings(section){
  const seq=++VIEW_SEQ;
  const r=await get('/api/portal/settings');
  if(seq!==VIEW_SEQ)return; // superseded — never chrome() over a newer view
  const sec=SETTINGS_SECTIONS[section]?section:'general';
  const body=chrome('settings',t('Settings')+' — '+SETTINGS_SECTIONS[sec](),SETTINGS_LEADS[sec]?SETTINGS_LEADS[sec]():'',SETTINGS_ICONS[sec]);
  if(!r.success){
    body.appendChild(emptyErr(t('No access'),t('Settings are only visible to KanzleiCheck app admins. Your account is not on the app-admin list.')));
    const a=card(t('About this project'),t('Sponsor, open-source license and project links.'));
    a.body.appendChild(h('<div class="kzc-actions"><a class="kzc-btn" href="'+esc(base+'/settings/about')+'">'+esc(t('Open about page'))+'</a></div>'));
    body.appendChild(a.card);
    return;
  }
  const s=r.data.settings,d=r.data.door;
  const saveBtn=(cardEl,payloadFn)=>{
    const b=btn(t('Save'),async()=>{
      if(b.getAttribute('aria-busy')==='true')return;
      b.setAttribute('aria-busy','true');
      b.disabled=true;
      try{
        const pl=payloadFn();
        if(pl===null)return; // payloadFn vetoed (inline validation failed)
        const rr=await put('/api/portal/settings',pl);
        rr.success?ok(t('Saved.')):err(rr.message||t('Error'));
      }finally{
        b.disabled=false;
        b.removeAttribute('aria-busy');
      }
    },{variant:'primary'});
    cardEl.querySelector('.kzc-actions').appendChild(b);
  };

  if(sec==='general'){
    /* One fixed Save writes every section. A folder-name error skips only
       the documents payload; the door is a separate request. */
    const generalSave=[];
    let savedSnap=null;
    let dirtyHint=null;
    const fieldSnap=()=>{
      const parts=[];
      body.querySelectorAll('input,select,textarea').forEach(el=>{
        if(el.closest('.kzc-picker')||el.closest('.kzc-savebar'))return;
        const key=el.id||el.getAttribute('name')||'';
        parts.push(key+':'+(el.type==='checkbox'||el.type==='radio'?(el.checked?'1':'0'):el.value));
      });
      body.querySelectorAll('.kzc-picker__chips').forEach((chips,i)=>{parts.push('chips'+i+':'+chips.textContent);});
      const rootCur=body.querySelector('#s-root-cur');
      parts.push('root:'+(rootCur?rootCur.textContent:''));
      return parts.join('\n');
    };
    const paintDirty=()=>{
      if(!dirtyHint||savedSnap===null)return;
      dirtyHint.hidden=fieldSnap()===savedSnap;
    };
    const accessCard=sectionCard(t('Access'),t('Who may open the staff area — restrict to groups/users, plus the app-admin role.'),'kzc-settings-access');
    const door=h('<div class="kzc-form kzc-settings-form"><div class="kzc-access-lead">'+checkField('d-restr',t('Restricted (selected groups/users only)'))+'<p class="kzc-muted">'+esc(t('Platform restriction:'))+' '+(d.platformGroups.length?esc(d.platformGroups.join(', ')):esc(t('none')))+'</p></div><div class="kzc-settings-grid">'+pickerField('d-groups',t('Allowed groups'),t('Search groups…'))+pickerField('d-users',t('Allowed users'),t('Search users…'))+pickerField('d-admins',t('App admins'),t('Search users…'))+'</div></div>').firstElementChild;
    door.querySelector('#d-restr').checked=d.restricted;
    const pGroups=dirPicker(door.querySelector('#d-groups').closest('.kzc-picker'),d.allowedGroups,'/api/portal/groups/search');
    const pUsers=dirPicker(door.querySelector('#d-users').closest('.kzc-picker'),d.allowedUsers,'/api/portal/users/search');
    const pAdmins=dirPicker(door.querySelector('#d-admins').closest('.kzc-picker'),d.appAdmins,'/api/portal/users/search');
    generalSave.push(()=>{
      const ids=p=>p.getSelected().map(x=>x.id);
      return {__door:{restricted:door.querySelector('#d-restr').checked,groups:ids(pGroups),users:ids(pUsers),appAdmins:ids(pAdmins)}};
    });
    accessCard.body.appendChild(door);
    body.appendChild(accessCard.card);
    const signIn=sectionCard(t('Sign-in'),t('How long codes and sessions stay valid.'),'kzc-settings-signin');
    const auth=h('<div class="kzc-form kzc-settings-form"><div class="kzc-settings-grid">'+field('s-ttl',t('OTP validity (minutes)'),'number',s.otpTtlMin)+field('s-sess',t('Portal session lifetime (days)'),'number',s.sessDays)+'</div></div>').firstElementChild;
    generalSave.push(()=>({otpTtlMin:+auth.querySelector('#s-ttl').value,sessDays:+auth.querySelector('#s-sess').value}));
    signIn.body.appendChild(auth);
    body.appendChild(signIn.card);
    const appearance=sectionCard(t('Appearance & preset'),t('Which industry wording the portal and e-mails use, and the sender name.'),'kzc-settings-appearance');
    const form=h('<div class="kzc-form kzc-settings-form"><div class="kzc-settings-grid"><div class="kzc-field"><label class="kzc-label" for="s-preset">'+esc(t('Industry (preset)'))+'</label><select id="s-preset" class="kzc-input"></select></div>'+field('s-label',t('Provider name (e-mails)'),'text',s.providerLabel)+'</div></div>').firstElementChild;
    const sel=form.querySelector('#s-preset');
    r.data.presets.forEach(p=>sel.appendChild(new Option(presetLabel(p),p)));
    sel.value=s.preset;
    generalSave.push(()=>({preset:sel.value,providerLabel:form.querySelector('#s-label').value}));
    appearance.body.appendChild(form);
    body.appendChild(appearance.card);
    const docsCard=sectionCard(t('Documents'),t('Where client files live, upload limits and audit retention.'),'kzc-settings-documents');
    const docs=h('<div class="kzc-form kzc-settings-form"><div class="kzc-settings-grid">'+field('s-max',t('Upload limit (MB)'),'number',s.uploadMaxMb)+field('s-audit',t('Audit retention (days)'),'number',s.auditKeepDays)+'</div>'
      +'<h3 class="kzc-docsec__h">'+esc(t('Where client folders live'))+'</h3>'
      +'<p class="kzc-docsec__hint kzc-muted">'+esc(t('KanzleiCheck keeps one folder per client inside the parent folder below. Each client folder contains a private inbox — only your office can see it — and a shared folder the client can see.'))+'</p>'
      +'<div class="kzc-field"><span class="kzc-label" id="s-root-lbl">'+esc(t('Parent folder in your files'))+'</span>'
      +'<div class="kzc-rootpick"><span class="kzc-rootpick__cur" id="s-root-cur" aria-live="polite"></span>'
      +'<input id="s-root" class="kzc-input" type="number" hidden aria-label="'+esc(t('Root folder file ID'))+'">'
      +'<button type="button" class="kzc-btn kzc-btn--secondary" id="s-root-pick">'+esc(t('Choose folder…'))+'</button></div>'
      +'<p class="kzc-field__hint kzc-muted">'+esc(t('New client folders are created inside this folder. Existing client folders stay where they are.'))+'</p></div>'
      +'<div class="kzc-field"><label class="kzc-label" for="s-inbf">'+esc(t('Private inbox — name of the folder'))+'</label><input id="s-inbf" class="kzc-input" type="text" value="'+esc(s.docsInboxFolder)+'"><p class="kzc-field__hint kzc-muted">'+esc(t('Client uploads and incoming mail land here. Clients never see inside. One name, no slashes.'))+'</p><p class="kzc-field-error" id="s-inbf-err" role="alert" hidden></p></div>'
      +'<div class="kzc-field"><label class="kzc-label" for="s-pubf">'+esc(t('Shared folder — name of the folder'))+'</label><input id="s-pubf" class="kzc-input" type="text" value="'+esc(s.docsPublishedFolder)+'"><p class="kzc-field__hint kzc-muted">'+esc(t('Everything inside is visible to the client in the portal and via sync. Empty = the whole client folder is shared.'))+'</p><p class="kzc-field-error" id="s-pubf-err" role="alert" hidden></p></div>'
      +'<h3 class="kzc-docsec__h">'+esc(t('Folder layout inside the shared folder'))+'</h3>'
      +'<p class="kzc-docsec__hint kzc-muted">'+esc(t('This layout is created in every client folder — set it up once. A folder marked “read & write” lets a client with a linked account view, upload, edit and delete inside it — it shows up for them as a separate writable folder. Type {year} to get the current year automatically.'))+'</p>'
      +'<div class="kzc-field">'
      +'<div class="kzc-quick-filters kzc-fkinds" id="s-fkinds" aria-label="'+esc(t('Client type'))+'"></div>'
      +'<p class="kzc-field__hint kzc-muted" id="s-fkinds-hint">'+esc(t('Different layout per client type? Pick one — a type without its own layout uses the “Every client” layout.'))+'</p>'
      +'<div class="kzc-finherit" id="s-finherit" hidden></div>'
      +'<div class="kzc-ftree" id="s-ftree" role="group" aria-label="'+esc(t('Folder layout'))+'"></div>'
      +'<div class="kzc-form-actions"><button type="button" class="kzc-btn kzc-btn--secondary" id="s-fadd">'+esc(t('Add folder'))+'</button>'
      +'<button type="button" class="kzc-btn kzc-btn--secondary" id="s-fsuggest" hidden>'+esc(t('Insert suggested layout'))+'</button></div>'
      +'<p class="kzc-field-error" id="s-ftree-err" role="alert" hidden></p></div>'
      +'<h3 class="kzc-docsec__h">'+esc(t('Keeping client folders up to date'))+'</h3>'
      +checkField('s-onbind',t('Create the layout automatically when a client folder is linked'))
      +checkField('s-roll',t('Repair missing folders for all clients once a day'))
      +'<div class="kzc-field"><label class="kzc-label" for="s-scope">'+esc(t('Daily repair applies to'))+'</label><select id="s-scope" class="kzc-input"><option value="bound">'+esc(t('linked client folders'))+'</option><option value="active">'+esc(t('active clients only'))+'</option></select></div>'
      +'<h3 class="kzc-docsec__h">'+esc(t('Client portal'))+'</h3>'
      +'<div class="kzc-field"><label class="kzc-label" for="s-land">'+esc(t('First page a client sees after sign-in'))+'</label><select id="s-land" class="kzc-input"><option value="start">'+esc(t('Home'))+'</option><option value="chat">'+esc(t('Chat'))+'</option><option value="tasks">'+esc(t('Tasks'))+'</option></select></div>'
      +'<div class="kzc-actions"></div></div>').firstElementChild;
    docs.querySelector('#s-onbind').checked=!!s.docsSkeletonOnBind;
    docs.querySelector('#s-roll').checked=!!s.docsSkeletonRollover;
    docs.querySelector('#s-scope').value=s.docsSkeletonScope||'bound';
    docs.querySelector('#s-land').value=s.portalLanding||'start';

    /* Root picker: modern @nextcloud/dialogs FilePicker → legacy
       OC.dialogs.filepicker → manual file-ID field (family pattern,
       see audiocheck common/folder-picker). */
    const rootCur=docs.querySelector('#s-root-cur'),rootIdInp=docs.querySelector('#s-root'),rootPickBtn=docs.querySelector('#s-root-pick');
    let rootPick={id:s.docsRootId||'',path:s.docsRootPath||''};
    const showRoot=()=>{rootCur.textContent=rootPick.id?(rootPick.path||('#'+rootPick.id)):t('not set');};
    showRoot();
    const resolvePicked=async p=>{
      const norm=('/'+String(p||'').replace(/^\/+/,'')).replace(/\/+$/,'');
      if(!window.OC||!OC.Files||!OC.Files.getClient||norm==='/')return{id:null,path:norm==='/'?'':norm};
      try{const info=await new Promise((res,rej)=>{OC.Files.getClient().getFileInfo(norm).then((st,i)=>res(i)).fail(()=>rej(new Error('nf')));});
        return info&&info.type==='dir'?{id:String(info.id),path:norm}:{id:null,path:norm};
      }catch(e){return{id:null,path:norm};}
    };
    const openRootPicker=async()=>{
      try{const d=await import('@nextcloud/dialogs');
        if(d&&d.getFilePickerBuilder){
          const picker=d.getFilePickerBuilder(t('Choose the documents root folder')).setMultiSelect(false).allowDirectories(true).setType((d.FilePickerType&&d.FilePickerType.Choose)||1).build();
          const p=await picker.pick();return p?resolvePicked(p):null;
        }}catch(e){}
      if(window.OC&&OC.dialogs&&typeof OC.dialogs.filepicker==='function'){
        return new Promise(res=>{try{OC.dialogs.filepicker(t('Choose the documents root folder'),p=>{res(resolvePicked(p));},false,[],true,OC.dialogs.FILEPICKER_TYPE_CHOOSE||1,'',{allowDirectoryChooser:true});}catch(e){res('unavailable');}});
      }
      return 'unavailable';
    };
    rootPickBtn.addEventListener('click',async()=>{
      const sel=await openRootPicker();
      if(sel==='unavailable'){rootIdInp.hidden=false;rootPickBtn.hidden=true;rootIdInp.value=rootPick.id||'';rootIdInp.addEventListener('input',()=>{rootPick={id:rootIdInp.value,path:''};showRoot();});return;}
      if(sel){if(!sel.id){err(t('That is a file, not a folder.'));return;}rootPick=sel;showRoot();paintDirty();}
    });

    /* Folder-structure tree editor — one row per folder inside the shared
       folder; a row's writable flag replaces the old second textarea.
       Kind tabs: empty kind list inherits the "Every client" structure. */
    const FKinds=(s.orgKinds||[]).slice();
    const kindLbl={company:t('Company'),private:t('Private'),object:t('Property'),other:t('Other')};
    const yNow=new Date().getFullYear();
    const tokRE=/\{year(-1|\+1)?\}/g;
    const expandSeg=n=>n.replace(tokRE,(m,d)=>String(yNow+(d==='-1'?-1:d==='+1'?1:0)));
    const segBad=n=>{const stripped=n.replace(tokRE,'');if(/[{}]/.test(stripped))return'token';if(n.trim()===''||n==='.'||n==='..'||/[\\\r\n]/.test(n)||n.length>255)return'invalid';return null;};
    const segsOf=v=>String(v).split('/').map(x=>x.trim()).filter(x=>x!=='');
    const inboxBad=v=>{const sg=segsOf(v);return sg.length!==1||segBad(sg[0])!==null;};
    const pubBad=v=>{const sg=segsOf(v);return sg.length>3||sg.some(x=>segBad(x)!==null);};
    const fRowMsg={token:t('Only {year}, {year-1} and {year+1} are allowed in braces.'),invalid:t('Invalid name — no slashes, no . or .., not empty.'),deep:t('Folders can nest at most 4 levels.'),dup:t('A sibling folder already has this name.')};
    const rowCheck=(n,sibs,depth)=>{const e=segBad(n.name);if(e)return fRowMsg[e];if(depth>4)return fRowMsg.deep;if(sibs.filter(x=>x!==n&&x.name===n.name).length)return fRowMsg.dup;return null;};
    const linesToTree=(tpl,wr)=>{const wset=new Set(wr||[]);const roots=[];
      (tpl||[]).concat(wr||[]).forEach(l=>{let lvl=roots,path='';String(l).split('/').map(x=>x.trim()).filter(x=>x!=='').forEach(sg=>{path=path?path+'/'+sg:sg;let n=lvl.find(x=>x.name===sg);if(!n){n={name:sg,w:false,kids:[],open:true,editing:false};lvl.push(n);}if(wset.has(path))n.w=true;lvl=n.kids;});});
      return roots;};
    const treeLines=nodes=>{const tl=[],wl=[];const walk=(ns,pre)=>{ns.forEach(n=>{const p=pre?pre+'/'+n.name:n.name;tl.push(p);if(n.w)wl.push(p);walk(n.kids,p);});};walk(nodes,'');return{t:tl,w:wl};};
    const FT={'':linesToTree(s.docsFolderTemplate,s.docsWritablePaths)};
    FKinds.forEach(k=>{FT[k]=linesToTree((s.docsFolderTemplateByKind||{})[k]||[],(s.docsWritablePathsByKind||{})[k]||[]);});
    /* Preset starter layout: one click fills the editor (merged into what
       exists, duplicate paths collapse) — stored only on Save. Inserted
       trees land collapsed like a copied folder; chevrons drill in. */
    const suggT=s.docsFolderTemplateSuggestion||[],suggW=s.docsWritablePathsSuggestion||[];
    const fSuggest=docs.querySelector('#s-fsuggest');
    fSuggest.addEventListener('click',()=>{
      const cur=treeLines(FT[fKind]);
      FT[fKind]=linesToTree(cur.t.concat(suggT),cur.w.concat(suggW));
      (function collapse(ns){ns.forEach(n=>{n.open=false;collapse(n.kids);});})(FT[fKind]);
      renderTree();
    });
    let fKind='';
    const ftree=docs.querySelector('#s-ftree'),finh=docs.querySelector('#s-finherit'),fterr=docs.querySelector('#s-ftree-err');
    const renderTree=()=>{
      const nodes=FT[fKind];
      ftree.innerHTML='';finh.hidden=true;finh.innerHTML='';
      fSuggest.hidden=!suggT.length;
      if(fKind!==''&&!nodes.length){
        finh.hidden=false;
        finh.appendChild(h('<p class="kzc-muted"></p>').firstElementChild).textContent=t('This client type uses the “Every client” layout.');
        finh.appendChild(btn(t('Create a separate layout for this type'),()=>{const d=treeLines(FT['']);FT[fKind]=linesToTree(d.t,d.w);renderTree();},{sm:true}));
      }
      if(fKind===''&&!nodes.length){
        ftree.appendChild(h('<div class="kzc-ftree__empty kzc-muted">'+esc(t('No folders yet — clients see the shared folder as it is. Add a folder to give them a structure.'))+'</div>').firstElementChild);
      }
      /* Explorer-style rows: disclosure triangle + folder icon + name; the
         name (or the pencil) opens an in-place rename, like a file manager.
         Enter/blur commits, Esc cancels — an Esc or empty commit on a brand
         new row removes it instead of leaving a dead empty row. */
      const build=(ns,ul,depth)=>{
        ns.forEach(n=>{
          const li=h('<div class="kzc-ftree__row"><div class="kzc-ftree__line">'
            +'<button type="button" class="kzc-ftree__twist" aria-label="'+esc(t('Toggle subfolders'))+'" aria-expanded="true"></button>'
            +'<span class="kzc-ftree__ico" aria-hidden="true">'+icon('folder')+'</span>'
            +'<button type="button" class="kzc-ftree__label" title="'+esc(t('Rename folder'))+'"></button>'
            +'<input class="kzc-input kzc-ftree__name" type="text" maxlength="255" aria-label="'+esc(t('Folder name'))+'" hidden>'
            +'<button type="button" class="kzc-btn kzc-btn--flat kzc-btn--sm kzc-ftree__tok" title="'+esc(t('Insert the year placeholder'))+'" hidden>{year}</button>'
            +'<span class="kzc-ftree__pv kzc-muted" hidden></span>'
            +'<span class="kzc-ftree__acts">'
            +'<button type="button" class="kzc-ftree__wr" aria-pressed="false"></button>'
            +'<button type="button" class="kzc-ftree__ren" title="'+esc(t('Rename folder'))+'" aria-label="'+esc(t('Rename folder'))+'">'+icon('edit')+'</button>'
            +(depth<4?'<button type="button" class="kzc-ftree__sub" title="'+esc(t('Add folder inside'))+'" aria-label="'+esc(t('Add folder inside'))+'">'+icon('plus')+'</button>':'')
            +'<button type="button" class="kzc-ftree__del" aria-label="'+esc(t('Remove folder'))+'">'+icon('x')+'</button>'
            +'</span></div><p class="kzc-field-error kzc-ftree__err" role="alert" hidden></p><div class="kzc-ftree__kids"></div></div>').firstElementChild;
          li.style.setProperty('--d',depth);
          const twist=li.querySelector('.kzc-ftree__twist'),label=li.querySelector('.kzc-ftree__label'),
            inp=li.querySelector('.kzc-ftree__name'),tok=li.querySelector('.kzc-ftree__tok'),
            pv=li.querySelector('.kzc-ftree__pv'),wrBtn=li.querySelector('.kzc-ftree__wr'),
            renBtn=li.querySelector('.kzc-ftree__ren'),rowErr=li.querySelector('.kzc-ftree__err'),
            kidsBox=li.querySelector('.kzc-ftree__kids');
          inp.value=n.name;
          const paint=()=>{
            const hasKids=n.kids.length>0,ed=!!n.editing;
            twist.classList.toggle('is-empty',!hasKids);
            twist.setAttribute('aria-expanded',n.open?'true':'false');
            twist.innerHTML=icon(n.open?'chevron-down':'chevron-right');
            kidsBox.hidden=!(hasKids&&n.open);
            label.hidden=ed;inp.hidden=!ed;tok.hidden=!ed;
            li.querySelector('.kzc-ftree__acts').hidden=ed;
            [renBtn,li.querySelector('.kzc-ftree__sub'),li.querySelector('.kzc-ftree__del'),wrBtn].forEach(b=>{if(b)b.hidden=ed;});
            label.textContent=n.name||'—';
            tokRE.lastIndex=0;const shown=ed?inp.value:n.name;const hasTok=tokRE.test(shown);
            pv.hidden=!hasTok;if(hasTok)pv.textContent='→ '+expandSeg(shown);
            wrBtn.setAttribute('aria-pressed',n.w?'true':'false');wrBtn.className='kzc-ftree__wr'+(n.w?' is-on':'');wrBtn.textContent=n.w?t('Read & write'):t('Read only');wrBtn.title=n.w?t('Client can view, upload, edit and delete in this folder'):t('Client can view and download in this folder');
            const e=rowCheck(n,ns,depth);rowErr.hidden=!e;rowErr.textContent=e||'';
            inp.setAttribute('aria-invalid',e?'true':'false');
          };
          const startEdit=()=>{n.editing=true;n._orig=n.name;paint();inp.focus();inp.select();};
          const commit=refocus=>{
            n.editing=false;n.name=inp.value.trim();
            if(n.name===''){if(n._orig===undefined){ns.splice(ns.indexOf(n),1);renderTree();return;}n.name=n._orig;}
            paint();if(refocus)label.focus();
          };
          inp.addEventListener('input',()=>{n.name=inp.value;
            const e=rowCheck(n,ns,depth);rowErr.hidden=!e;rowErr.textContent=e||'';inp.setAttribute('aria-invalid',e?'true':'false');
            tokRE.lastIndex=0;const hasTok=tokRE.test(inp.value);pv.hidden=!hasTok;if(hasTok)pv.textContent='→ '+expandSeg(inp.value);});
          inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();commit(true);}else if(e.key==='Escape'){e.preventDefault();
            if(n._orig===undefined){ns.splice(ns.indexOf(n),1);renderTree();return;}
            n.name=n._orig;n.editing=false;paint();label.focus();}});
          inp.addEventListener('blur',()=>{if(n.editing)commit();});
          tok.addEventListener('click',()=>{inp.value=inp.value.trim()?inp.value.trim()+' {year}':'{year}';inp.dispatchEvent(new Event('input'));inp.focus();});
          wrBtn.addEventListener('click',()=>{n.w=!n.w;paint();});
          twist.addEventListener('click',()=>{n.open=!n.open;paint();});
          label.addEventListener('click',startEdit);
          renBtn.addEventListener('click',startEdit);
          const sub=li.querySelector('.kzc-ftree__sub');
          if(sub)sub.addEventListener('click',()=>{n.kids.push({name:t('New folder'),w:false,kids:[],open:true,editing:true});n.open=true;renderTree();
            const inps=ftree.querySelectorAll('.kzc-ftree__name:not([hidden])');inps[inps.length-1].focus();inps[inps.length-1].select();});
          li.querySelector('.kzc-ftree__del').addEventListener('click',()=>{ns.splice(ns.indexOf(n),1);renderTree();});
          paint();
          ul.appendChild(li);
          build(n.kids,kidsBox,depth+1);
        });
      };
      build(nodes,ftree,1);
    };
    const kf=docs.querySelector('#s-fkinds');
    kf.innerHTML='<button type="button" class="kzc-filter" data-value="">'+esc(t('Every client'))+'</button>'
      +FKinds.map(k=>'<button type="button" class="kzc-filter" data-value="'+esc(k)+'">'+esc(kindLbl[k]||k)+'</button>').join('');
    const kfPills=window.CheckViewComponents.pillGroup(kf,v=>{fKind=v;renderTree();});
    docs.querySelector('#s-fadd').addEventListener('click',()=>{
      if(fKind!==''&&!FT[fKind].length){const d=treeLines(FT['']);FT[fKind]=linesToTree(d.t,d.w);} // first add on a kind tab customizes
      FT[fKind].push({name:t('New folder'),w:false,kids:[],open:true,editing:true});renderTree();
      const inps=ftree.querySelectorAll('.kzc-ftree__name:not([hidden])');inps[inps.length-1].focus();inps[inps.length-1].select();
    });
    renderTree();
    generalSave.push(()=>{
      const inb=docs.querySelector('#s-inbf'),pub=docs.querySelector('#s-pubf');
      const eInb=docs.querySelector('#s-inbf-err'),ePub=docs.querySelector('#s-pubf-err');
      if(!inb.dataset.errWired){inb.dataset.errWired='1';
        inb.addEventListener('input',()=>{eInb.hidden=true;inb.removeAttribute('aria-invalid');});
        pub.addEventListener('input',()=>{ePub.hidden=true;pub.removeAttribute('aria-invalid');});
        kf.addEventListener('click',()=>{fterr.hidden=true;});
      }
      eInb.hidden=ePub.hidden=fterr.hidden=true;inb.removeAttribute('aria-invalid');pub.removeAttribute('aria-invalid');
      let focusEl=null;
      if(inboxBad(inb.value)){eInb.hidden=false;eInb.textContent=t('One folder name, no slashes.');inb.setAttribute('aria-invalid','true');focusEl=focusEl||inb;}
      if(pubBad(pub.value)){ePub.hidden=false;ePub.textContent=t('At most 3 folder levels — use / between names.');pub.setAttribute('aria-invalid','true');focusEl=focusEl||pub;}
      const pi=segsOf(pub.value).map(x=>x.toLowerCase());
      if(eInb.hidden&&ePub.hidden&&pi.length&&pi[0]===inb.value.trim().toLowerCase()){
        eInb.hidden=ePub.hidden=false;inb.setAttribute('aria-invalid','true');pub.setAttribute('aria-invalid','true');
        eInb.textContent=ePub.textContent=t('Inbox and shared folder must not nest inside each other.');focusEl=focusEl||inb;
      }
      let badKind=null;
      [''].concat(FKinds).forEach(k=>{const walk=(ns,depth)=>{ns.forEach(n=>{if(rowCheck(n,ns,depth)&&badKind===null)badKind=k;walk(n.kids,depth+1);});};walk(FT[k]||[],1);});
      if(badKind!==null){kfPills.select(badKind);fterr.hidden=false;fterr.textContent=t('Fix the highlighted folder names first.');ftree.querySelector('[aria-invalid="true"]')?.focus();return null;}
      if(focusEl){focusEl.focus();return null;}
      const payload={uploadMaxMb:+docs.querySelector('#s-max').value,docsRootId:rootPick.id||'',auditKeepDays:+docs.querySelector('#s-audit').value,
        docsPublishedFolder:pub.value,docsInboxFolder:inb.value,
        docsFolderTemplate:treeLines(FT['']).t,docsWritablePaths:treeLines(FT['']).w,
        docsFolderTemplateByKind:{},docsWritablePathsByKind:{},
        docsSkeletonOnBind:docs.querySelector('#s-onbind').checked,docsSkeletonRollover:docs.querySelector('#s-roll').checked,docsSkeletonScope:docs.querySelector('#s-scope').value,
        portalLanding:docs.querySelector('#s-land').value};
      FKinds.forEach(k=>{const l=treeLines(FT[k]||[]);payload.docsFolderTemplateByKind[k]=l.t;payload.docsWritablePathsByKind[k]=l.w;});
      return payload;
    });
    // FM-06 preview-first apply: Preview shows per-client counts; Apply runs
    // the identical preview first, confirms, then executes.
    const skeletonSum=(r,mode)=>{let n=0,o=0,f=0;(r||[]).forEach(x=>{n+=mode==='apply'?(x.created||0):(x.wouldCreate||0);o++;f+=(x.failed||x.conflicts||0);});return{n,o,f};};
    docs.querySelector('.kzc-actions').appendChild(btn(t('Preview template'),async()=>{
      const rr=await post('/api/portal/settings/docs-template/preview',{allOrgs:true});
      if(!rr.success){err(rr.message||t('Error'));return;}
      const c=skeletonSum(rr.data.results,'preview');
      ok(t('The template would create X new folders across Y clients (Z conflicts).').replace('X',c.n).replace('Y',c.o).replace('Z',c.f));
    },{sm:true}));
    docs.querySelector('.kzc-actions').appendChild(btn(t('Apply template to all clients'),async()=>{
      const pv=await post('/api/portal/settings/docs-template/preview',{allOrgs:true});
      if(!pv.success){err(pv.message||t('Error'));return;}
      const c=skeletonSum(pv.data.results,'preview');
      if(!(await confirmDlg(t('Apply folder template'),t('Create X missing folders across Y clients? Existing folders stay untouched.').replace('X',c.n).replace('Y',c.o))))return;
      const rr=await post('/api/portal/settings/docs-template/apply',{allOrgs:true});
      if(!rr.success){err(rr.message||t('Error'));return;}
      const a=skeletonSum(rr.data.results,'apply');
      ok(t('Applied — X folders created.').replace('X',a.n));if(a.f>0)warnT(t('X paths failed — the audit log lists the counts.').replace('X',a.f));
    },{sm:true,variant:'primary'}));
    docsCard.body.appendChild(docs);
    body.appendChild(docsCard.card);
    const diagCard=sectionCard(t('Diagnostics'),t('Health of cron, mail outbox, documents root and license.'),'kzc-settings-diagnostics');
    const poll=h('<div class="kzc-form kzc-settings-form"><div class="kzc-settings-grid">'+field('s-poll',t('Poll interval (ms)'),'number',s.pollMs)+'</div></div>').firstElementChild;
    generalSave.push(()=>({pollMs:+poll.querySelector('#s-poll').value}));
    diagCard.body.appendChild(poll);
    body.appendChild(diagCard.card);
    const saveBar=h('<div class="kzc-savebar"><button type="button" class="kzc-btn kzc-btn--primary" id="kzc-settings-save"></button><p class="kzc-savebar__hint" id="kzc-settings-dirty" role="status" hidden></p></div>').firstElementChild;
    const saveAll=saveBar.querySelector('button');
    saveAll.textContent=t('Save');
    dirtyHint=saveBar.querySelector('#kzc-settings-dirty');
    dirtyHint.textContent=t('Unsaved changes!');
    saveAll.addEventListener('click',async()=>{
      if(saveAll.getAttribute('aria-busy')==='true')return;
      saveAll.setAttribute('aria-busy','true');
      saveAll.disabled=true;
      const saveSeq=seq;
      try{
        let blocked=false,doorPl=null;
        const settings={};
        generalSave.forEach(fn=>{
          const pl=fn();
          if(pl===null){blocked=true;return;}
          if(pl.__door){doorPl=pl.__door;return;}
          Object.assign(settings,pl);
        });
        const jobs=[];
        if(doorPl)jobs.push(put('/api/portal/door',doorPl));
        if(Object.keys(settings).length)jobs.push(put('/api/portal/settings',settings));
        const results=await Promise.all(jobs);
        if(saveSeq!==VIEW_SEQ)return;
        const failed=results.find(rr=>!rr.success);
        if(failed){err(failed.message||t('Error'));return;}
        if(blocked){warnT(t('The other settings were saved. Fix the highlighted folder names.'));return;}
        savedSnap=fieldSnap();
        paintDirty();
        ok(t('Saved.'));
      }finally{
        saveAll.disabled=false;
        saveAll.removeAttribute('aria-busy');
      }
    });
    body.appendChild(saveBar);
    savedSnap=fieldSnap();
    let saveBarObserver=null;
    const placeSaveBar=()=>{
      if(!saveBar.isConnected){
        window.removeEventListener('resize',placeSaveBar);
        if(saveBarObserver)saveBarObserver.disconnect();
        return;
      }
      const content=document.getElementById('app-content');
      if(!content)return;
      const r=content.getBoundingClientRect();
      saveBar.style.left=r.left+'px';
      saveBar.style.width=r.width+'px';
      saveBar.style.right='auto';
    };
    placeSaveBar();
    window.addEventListener('resize',placeSaveBar);
    if(window.ResizeObserver){
      saveBarObserver=new ResizeObserver(placeSaveBar);
      saveBarObserver.observe(document.getElementById('app-content'));
    }
    body.addEventListener('input',paintDirty);
    body.addEventListener('change',paintDirty);
    body.addEventListener('click',paintDirty);
    landSettingsHash();
    const diag=await get('/api/portal/diagnostics');
    if(seq!==VIEW_SEQ)return;
    if(diag.success&&diag.data&&diag.data.cron&&diag.data.outbox&&diag.data.docsRoot&&diag.data.license){
      const g=diag.data;
      diagCard.body.appendChild(h('<div class="kzc-settings-health">'
        +'<div class="kzc-kvrow"><span>'+esc(t('Cron'))+'</span><b>'+(g.cron.stale?badge('danger',t('stale')):badge('success',t('ok')))+'</b></div>'
        +'<div class="kzc-kvrow"><span>'+esc(t('Outbox'))+'</span><b>'+g.outbox.pending+' '+esc(t('pending'))+' / '+g.outbox.failed+' '+esc(t('failed'))+'</b></div>'
        +'<div class="kzc-kvrow"><span>'+esc(t('Documents root'))+'</span><b>'+(g.docsRoot.healthy?badge('success',t('ok')):badge('danger',t('broken — configure')))+'</b></div>'
        +(g.skeleton?'<div class="kzc-kvrow"><span>'+esc(t('Folder template'))+'</span><b>'+esc(g.skeleton.templateLines)+' '+esc(t('lines'))+' · '+(g.skeleton.lastRun?esc(t('auto-applied'))+' '+esc(g.skeleton.lastRun):esc(t('never auto-applied')))+' '+(g.skeleton.literalYear?badge('warn',t('fixed year in template')):'')+'</b></div>':'')
        +'<div class="kzc-kvrow"><span>'+esc(t('License'))+'</span><b>'+esc(stateLabel(g.license.status))+'</b></div>'
        +'</div>'));
    }else{
      diagCard.body.appendChild(h('<p class="kzc-muted">'+esc((diag&&diag.message)||t('Error'))+'</p>'));
    }
  }else if(sec==='mail'){
    const inb=(s.inbound)||{};
    const block=settingsBlock();
    const mail=h('<div class="kzc-form kzc-settings-form">'+checkField('m-en',t('Poll an IMAP mailbox for client e-mail'))+'<div class="kzc-settings-grid">'+field('m-host',t('IMAP host'),'text',inb.host)+field('m-port',t('Port'),'number',inb.port)+field('m-user',t('IMAP user'),'text',inb.user)+field('m-pass',t('IMAP password (leave empty to keep)'),'password','')+field('m-local',t('Intake address local part'),'text',inb.local)+field('m-domain',t('Intake domain'),'text',inb.domain,t('Both are required — client addresses look like localpart+in-…@domain.'))+'</div><div class="kzc-actions"></div></div>').firstElementChild;
    mail.querySelector('#m-en').checked=!!inb.enabled;
    saveBtn(mail,()=>({inbound:{enabled:mail.querySelector('#m-en').checked,host:mail.querySelector('#m-host').value,port:+mail.querySelector('#m-port').value,user:mail.querySelector('#m-user').value,pass:mail.querySelector('#m-pass').value,local:mail.querySelector('#m-local').value,domain:mail.querySelector('#m-domain').value}}));
    block.appendChild(mail);
    body.appendChild(block);
  }else if(sec==='license'){
    const l=await get('/api/portal/license');
    if(seq!==VIEW_SEQ)return;
    if(l.success&&l.data){
      const lic=l.data.license;
      const block=settingsBlock();
      block.appendChild(h('<p>'+esc(t('Status:'))+' '+badge(lic.status==='active'?'success':'warning',stateLabel(lic.status))+' '+esc(t('Portal clients:'))+' '+lic.usedPortalClients+'/'+lic.portalClients+' · '+esc(t('Mobile seats:'))+' '+(lic.mobileSeats??'—')+'</p><div class="kzc-actions" id="l-actions"></div>'));
      block.querySelector('#l-actions').appendChild(btn(t('Apply license key'),async()=>{
        const f=await ask(t('KZC2 key'),t('Paste key:'),t('Apply'));
        if(!f)return;
        const rr=await post('/api/portal/license',{key:f.v});
        rr.success?ok(t('Applied.')):err(rr.message||t('Invalid key'));if(rr.success)vSettings(sec);
      },{variant:'primary'}));
      body.appendChild(block);
      // Named mobile seats (P6-08): staff who may sign in with the companion
      // app. Assignment is admin-only; each change writes an audit row (AC-5).
      const sr=await get('/api/portal/seats');
      if(seq!==VIEW_SEQ)return;
      if(sr.success&&sr.data){
        const sc=card(t('Mobile seats'),t('Staff who may sign in with the KanzleiCheck app. Named Nextcloud users only.'));
        const used=sr.data.seats.filter(x=>x.withinLimit).length;
        sc.body.appendChild(h('<p class="kzc-muted">'+esc(t('Seats used:'))+' '+used+'/'+sr.data.mobileSeats+'</p>'));
        const list=h('<div class="kzc-list"></div>').firstElementChild;
        if(!sr.data.seats.length){sc.body.appendChild(empty('users',t('No seats assigned.'),t('Assign a seat so staff can use the companion app.')));}
        sr.data.seats.forEach(srow=>{
          const row=h('<div class="kzc-card2"><div class="kzc-card2__head"><b class="kzc-card2__title"></b>'+(srow.withinLimit?badge('success',t('active')):badge('warn',t('over limit')))+'</div><div class="kzc-muted"></div><div class="kzc-actions"></div></div>').firstElementChild;
          row.querySelector('.kzc-card2__title').textContent=srow.displayName+' ('+srow.uid+')';
          row.querySelector('.kzc-muted').textContent=(srow.assignedAt?t('Assigned:')+' '+new Date(srow.assignedAt).toLocaleDateString():'')+(srow.assignedBy?' · '+srow.assignedBy:'');
          row.querySelector('.kzc-actions').appendChild(btn(t('Remove'),async()=>{
            if(!(await confirmDlg(t('Remove seat'),t('This person can no longer sign in with the app. Continue?'))))return;
            const rr=await del('/api/portal/seats/'+srow.id);
            rr.success?vSettings(sec):err(rr.message||t('Error'));
          },{variant:'danger',sm:true}));
          list.appendChild(row);
        });
        sc.body.appendChild(list);
        sc.body.appendChild(h('<div class="kzc-settings-grid">'+pickerField('seat-q',t('Assign seat'),t('Search users…'))+'</div>'));
        const pk=dirPicker(sc.body.querySelector('#seat-q').closest('.kzc-picker'),[],'/api/portal/users/search');
        sc.body.appendChild(h('<div class="kzc-actions" id="seat-add"></div>'));
        sc.body.querySelector('#seat-add').appendChild(btn(t('Assign seat'),async()=>{
          const uid=(pk.getSelected()[0]||{}).id;
          if(!uid){err(t('Pick a user first.'));return;}
          const rr=await post('/api/portal/seats',{uid});
          rr.success?ok(t('Seat assigned.')):err(rr.message||t('Error'));if(rr.success)vSettings(sec);
        },{variant:'primary'}));
        body.appendChild(sc.card);
      }
    }
  }
}

/* ── Mail intake holds (US-P24) ── */
async function vHolds(){
  const seq=++VIEW_SEQ;
  const body=embedBody('holds')||chrome('holds',t('Mail review'),t('Inbound mail waiting for a decision — attachments go to Uploads or are discarded.'));
  const r=await get('/api/portal/intake-holds');
  if(seq!==VIEW_SEQ)return; // superseded — a newer view owns the canvas
  const holds=(r.data&&r.data.holds)||[];
  body.appendChild(listHead(t('On hold'),holds.length));
  if(!holds.length){
    const es=empty('file-warning',t('No held e-mails.'),t('Suspicious or unassignable inbound mail is held here for review.'));
    const ea=h('<div class="kzc-actions"></div>').firstElementChild;
    ea.appendChild(btn(t('Open files'),()=>{history.pushState({},'',INDEX_PATH+'?view=intake&tab=files');vIntake('files');},{variant:'ghost'}));
    es.appendChild(ea);
    body.appendChild(es);
    return;
  }
  const fmtBytes=n=>{n=+n||0;const u=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++;}return (i?n.toFixed(n<10?1:0):Math.round(n))+' '+u[i];};
  const list=h('<div class="kzc-list"></div>').firstElementChild;
  holds.forEach(hh=>{
    // attacker-controlled fields (sender/subject/body/file names): textContent
    // only, never innerHTML — review content is untrusted by definition.
    const row=h('<div class="kzc-card2 kzc-hold"><div class="kzc-card2__head"><b class="kzc-hold__sender"></b><div class="kzc-actions"></div></div><div class="kzc-hold__subject"></div><div class="kzc-hold__meta kzc-muted"></div><div class="kzc-hold__body"><div class="kzc-hold__bodytext"></div></div><ul class="kzc-hold__files"></ul></div>').firstElementChild;
    row.querySelector('.kzc-hold__sender').textContent=hh.sender||t('Unknown sender');
    row.querySelector('.kzc-hold__subject').textContent=hh.subject||t('(no subject)');
    row.querySelector('.kzc-hold__meta').textContent=(hh.orgName||('#'+hh.orgId))+' · '+new Date(hh.receivedAt).toLocaleString();
    const fl=row.querySelector('.kzc-hold__files');
    (hh.files||[]).forEach(f=>{
      const li=h('<li><span class="kzc-hold__fname"></span> <span class="kzc-hold__fsize kzc-muted"></span></li>').firstElementChild;
      li.querySelector('.kzc-hold__fname').textContent=f.name;
      li.querySelector('.kzc-hold__fsize').textContent='('+fmtBytes(f.size)+')';
      fl.appendChild(li);
    });
    if(!(hh.files||[]).length){fl.appendChild(h('<li class="kzc-muted"></li>').firstElementChild).textContent=t('No attachments.');}
    const bd=row.querySelector('.kzc-hold__body'),bt=row.querySelector('.kzc-hold__bodytext');
    if(hh.body){bt.textContent=hh.body;}else{bd.remove();}
    const act=row.querySelector('.kzc-actions');
    if(hh.state==='held'){
      act.appendChild(btn(t('Accept'),async()=>{
        const rr=await post('/api/portal/intake-holds/'+hh.id+'/decide',{action:'accept'});
        const d=(rr.data||{});
        if(rr.success&&d.state==='accepted'){
          const stored=d.stored||0;
          ok(stored>0?t('Accepted.')+' '+stored+' '+t('files moved to Uploads.'):t('Accepted — filed to Uploads.'));
        }else if(rr.success){
          err((d.failed||0)+' '+t('attachments could not be filed — the mail stays held.'));
        }else err(rr.message||t('Error'));
        if(rr.success)vHolds();
      },{variant:'primary',sm:true}));
      act.appendChild(btn(t('Discard'),async()=>{
        if(!(await confirmDlg(t('Discard'),t('Attachments are deleted permanently. Continue?'))))return;
        await post('/api/portal/intake-holds/'+hh.id+'/decide',{action:'discard'});vHolds();
      },{variant:'danger',sm:true}));
    }
    list.appendChild(row);
  });
  body.appendChild(list);
}

/* ── Questionnaires (staff side, US-P28) ── */
/* Human-readable field type names for template preview (matches
   FormService::TYPES). */
const FTYPE_LABELS={short_text:()=>t('Short text'),long_text:()=>t('Long text'),number:()=>t('Number'),date:()=>t('Date'),yes_no:()=>t('Yes/No'),single_choice:()=>t('Single choice'),multi_choice:()=>t('Multiple choice'),upload:()=>t('Upload')};
function tplPreview(fd){
  const det=h('<div class="kzc-tpl-preview"></div>').firstElementChild;
  (fd.fields||[]).forEach(f=>{
    const row=h('<div class="kzc-tpl-preview__field"><span class="kzc-tpl-preview__label"></span><span class="kzc-tpl-preview__meta kzc-muted"></span></div>').firstElementChild;
    row.querySelector('.kzc-tpl-preview__label').textContent=f.label||f.key||'';
    const meta=[(FTYPE_LABELS[f.type]||(()=>f.type||''))(),f.required?t('required'):t('optional')];
    if((f.options||[]).length)meta.push(f.options.join(' · '));
    row.querySelector('.kzc-tpl-preview__meta').textContent=meta.join(' — ');
    det.appendChild(row);
  });
  return det;
}
async function vForms(){
  const seq=++VIEW_SEQ;
  const body=embedBody('forms')||chrome('forms',t('Questionnaires'),t('Reusable question sets.'));
  // §3.11 table pager, remote mode: the view owns limit/offset fetches and
  // the pack paints total, per-page select and numbered pages. f_page /
  // f_per_page are unique query names so another table on this URL could
  // never share the page state.
  const pagerApi=window.CheckTablePager||null;
  const urlP=new URLSearchParams(location.search);
  let pageSize=pagerApi?pagerApi.perPage(urlP.get('f_per_page')):100;
  let pageNo=/^[1-9]\d*$/.test(urlP.get('f_page')||'')?Number(urlP.get('f_page')):1;
  /* §3.20 remote sort — deep-linked like the pager params (f_sort/f_dir),
     validated server-side; unknown keys are a field error, never silent.
     sortQs() is a function: header clicks update the URL and refire through
     the pager without a view rebuild. */
  const fSort=['client','form','state','submitted','sent'].includes(urlP.get('f_sort'))?urlP.get('f_sort'):'';
  const fDir=urlP.get('f_dir')==='asc'?'asc':'desc';
  const sortQs=()=>{const p=new URLSearchParams(location.search);const s=p.get('f_sort');return s?'&sort='+encodeURIComponent(s)+'&dir='+(p.get('f_dir')==='asc'?'asc':'desc'):'';};
  let formPager=null;
  const [tr,fr,orr]=await Promise.all([
    get('/api/portal/form-templates'),
    get('/api/portal/forms?limit='+pageSize+'&offset='+((pageNo-1)*pageSize)+sortQs()),
    get('/api/portal/orgs')]);
  if(seq!==VIEW_SEQ)return; // superseded — a newer view owns the canvas
  const tpls=(tr.data&&tr.data.templates)||[];
  const forms=(fr.data&&fr.data.forms)||[];
  const orgList=(orr.data&&orr.data.orgs)||[];
  const orgNames={};orgList.forEach(o=>orgNames[o.id]=o.name);
  const tplNames={};tpls.forEach(tp=>tplNames[tp.id]=tp.name);
  const acts=[];
  if(tpls.length&&orgList.length)acts.push({label:t('Send questionnaire'),icon:'inbox',primary:true,onClick:async()=>{
    const f=await ask(t('Send questionnaire'),null,t('Send'),[
      {name:'tplId',label:t('Template'),type:'select',options:tpls.map(tp=>[tp.id,tp.name])},
      {name:'orgId',label:t('Client'),type:'combo',required:true,options:orgList.map(o=>[o.id,o.name])},
    ]);
    if(!f)return;
    const rr=await post('/api/portal/forms',{orgId:+f.orgId,tplId:+f.tplId});
    if(!rr.success){err(rr.message||t('Error'));return;}
    ok(rr.data&&rr.data.existing?t('Already open for this client.'):t('Sent.'));
    vForms();
  }});
  if(ME_ADMIN)acts.push({label:t('New template'),icon:'plus',primary:acts.length===0,onClick:async()=>{
    const f=await tplBuilder(t('New form template'),t('Create'),{});
    if(!f)return;
    const rr=await post('/api/portal/form-templates',{name:f.name,fields:f.fields});
    rr.success?ok(t('Created.')):err(rr.message||t('Error'));if(rr.success)vForms();
  }});
  pa(acts);
  body.appendChild(listHead(t('Templates'),tpls.length));
  if(!tpls.length)body.appendChild(h('<p class="kzc-muted">'+esc(t('No templates.'))+'</p>'));
  tpls.forEach(tp=>{
    // chevron disclosure — one control for the whole row: chevron + name +
    // field count all toggle the preview (title click opens it too).
    const det=tplPreview(tp);det.id='kzc-tplpv-'+(+tp.id);det.hidden=true;
    const trow=devRow('');
    const tg=h('<button type="button" class="kzc-tpl-toggle" aria-expanded="false"><span class="kzc-tpl-toggle__chevron" aria-hidden="true"></span><b class="kzc-tpl-toggle__name"></b><span class="kzc-tpl-toggle__count kzc-muted"></span></button>').firstElementChild;
    tg.setAttribute('aria-controls',det.id);
    tg.querySelector('.kzc-tpl-toggle__chevron').innerHTML=icon('chevron-right');
    tg.querySelector('.kzc-tpl-toggle__name').textContent=tp.name;
    tg.querySelector('.kzc-tpl-toggle__count').textContent=(tp.fields||[]).length+' '+t('fields');
    tg.addEventListener('click',()=>{
      det.hidden=!det.hidden;
      tg.setAttribute('aria-expanded',String(!det.hidden));
      trow.classList.toggle('kzc-dev--open',!det.hidden);
    });
    trow.querySelector('.kzc-dev__label').appendChild(tg);
    /* Row actions (same icon-button language as the Sent table): Send is the
     * primary verb for all staff; Edit/Duplicate for admins. No delete —
     * the template is the rendering schema for every historic submission,
     * so deletion never solves a real problem (decision 20261202). */
    const tacts=trow.querySelector('.kzc-actions');
    const used=(tp.sentCount||0)>0;
    if(orgList.length)tacts.appendChild(btn(t('Send questionnaire'),async()=>{
      const f=await ask(t('Send questionnaire'),null,t('Send'),[
        {name:'orgId',label:t('Client'),type:'combo',required:true,options:orgList.map(o=>[o.id,o.name])},
      ]);
      if(!f)return;
      const rr=await post('/api/portal/forms',{orgId:+f.orgId,tplId:+tp.id});
      if(!rr.success){err(rr.message||t('Error'));return;}
      ok(rr.data&&rr.data.existing?t('Already open for this client.'):t('Sent.'));
      vForms();
    },{sm:true,icon:'send',iconOnly:true,variant:'primary'}));
    if(ME_ADMIN){
      tacts.appendChild(btn(t('Edit'),async()=>{
        const f=await tplBuilder(t('Edit template'),t('Save'),{name:tp.name,fields:tp.fields,locked:used});
        if(!f)return;
        const body={name:f.name};
        if(!used)body.fields=f.fields;
        const rr=await put('/api/portal/form-templates/'+tp.id,body);
        rr.success?ok(t('Saved.')):err(rr.message||t('Error'));if(rr.success)vForms();
      },{sm:true,icon:'edit',iconOnly:true}));
      tacts.appendChild(btn(t('Duplicate'),async()=>{
        const f=await tplBuilder(t('New form template'),t('Create'),{name:tp.name+' '+t('(copy)'),fields:tp.fields});
        if(!f)return;
        const rr=await post('/api/portal/form-templates',{name:f.name,fields:f.fields});
        rr.success?ok(t('Created.')):err(rr.message||t('Error'));if(rr.success)vForms();
      },{sm:true,icon:'copy',iconOnly:true}));
    }
    body.appendChild(trow);
    body.appendChild(det);
  });
  const total=fr.data&&typeof fr.data.total==='number'?fr.data.total:forms.length;
  const sentHead=listHead(t('Sent'),total);
  body.appendChild(sentHead);
  if(!total){body.appendChild(empty('clipboard-check',t('No forms sent yet.'),t('Send a questionnaire to a client to see it here.')));}
  else{
    // Pager footer lives inside the table frame (§3.11): wrap > scroll >
    // table + .kzc-table-pager as the last row.
    const tw=h('<div class="kzc-table-wrap"><div class="kzc-table-scroll"><table class="kzc-table kzc-table--cards kzc-table--forms"><thead><tr><th scope="col">'+esc(t('Client'))+'</th><th scope="col">'+esc(t('Form'))+'</th><th scope="col">'+esc(t('State'))+'</th><th scope="col">'+esc(t('Submitted'))+'</th><th scope="col" class="kzc-table-actions-col"><span class="kzc-sr-only">'+esc(t('Actions'))+'</span></th></tr></thead><tbody></tbody></table></div></div>').firstElementChild;
    const tb=tw.querySelector('tbody');
    const countEl=sentHead.querySelector('.kzc-list-head__count');
    const rowFor=f=>{
      const tr=h('<tr><td data-cell="'+esc(t('Client'))+'"><b>'+esc(orgNames[f.orgId]||'#'+f.orgId)+'</b></td><td data-cell="'+esc(t('Form'))+'">'+esc(tplNames[f.tplId]||'#'+f.id)+'</td><td data-cell="'+esc(t('State'))+'">'+badge(f.state==='submitted'?'success':'info',stateLabel(f.state))+'</td><td data-cell="'+esc(t('Submitted'))+'">'+esc(f.submittedAt?new Date(f.submittedAt).toLocaleString():'—')+'</td><td class="kzc-table-actions-col"><div class="kzc-table-actions"></div></td></tr>').firstElementChild;
      const act=tr.querySelector('.kzc-table-actions');
      if(f.state==='submitted')act.appendChild(btn(t('View'),()=>openForm(f.id),{sm:true,icon:'eye',iconOnly:true,action:'view-form'}));
      if(f.state==='open')act.appendChild(btn(t('Remind'),async()=>{const rr=await post('/api/portal/forms/'+f.id+'/remind');rr.success?ok(t('Reminder sent.')):err(rr.message||t('Error'));},{sm:true,icon:'bell',iconOnly:true,action:'remind'}));
      if(f.state==='submitted')act.appendChild(btn(t('Reopen'),async()=>{await post('/api/portal/forms/'+f.id+'/reopen');vForms();},{sm:true,icon:'redo',iconOnly:true,action:'reopen'}));
      const csv=h('<a class="kzc-btn kzc-btn--sm kzc-icon-btn"></a>').firstElementChild;
      csv.href=base+'/api/portal/forms/'+f.id+'/export.csv';
      csv.setAttribute('aria-label',t('Export CSV'));
      csv.title=t('Export CSV');
      csv.innerHTML=icon('download');
      act.appendChild(csv);
      return tr;
    };
    const paintRows=list=>tb.replaceChildren(...list.map(rowFor));
    paintRows(forms);
    /* Remote sort: the header row persists while the pager repaints tbody —
       aria-sort stays correct across page changes. Sorting resets to page 1
       (a mid-list page under a new order reads as random rows). */
    KZC.initTableSort({table:tw.querySelector('table'),mode:'remote',
      columns:{0:'client',1:'form',2:'state',3:'submitted'},
      initial:fSort?{key:fSort,dir:fDir}:null,
      onSort:(k,d)=>{
        const p=new URLSearchParams(location.search);
        p.set('f_sort',k);p.set('f_dir',d);p.set('f_page','1');
        history.replaceState({},'',INDEX_PATH+'?'+p);
        if(formPager&&formPager.__goTo)formPager.__goTo(1,null);else vForms();
      }});
    body.appendChild(tw);
    if(pagerApi){
      const tableEl=tw.querySelector('table');tableEl.id='kzc-forms-table';
      const nav=pagerApi.create({
        id:'kzc-forms-pager',table:tableEl.id,
        base:location.pathname,mode:'remote',
        page:pageNo,perPage:pageSize,
        pageParam:'f_page',sizeParam:'f_per_page',
        label:t('Forms pagination'),
        texts:{total:t('Total %s'),pageOf:t('Page %1$s of %2$s'),page:t('Page %s'),
          prev:t('Previous'),next:t('Next'),perPage:t('Entries per page'),perPageOption:t('%s/page')},
      });
      formPager=nav;
      let loading=false;
      nav.__goTo=async(p,size)=>{
        if(loading)return;
        loading=true;
        if(size)pageSize=pagerApi.perPage(size);
        pageNo=Math.max(1,Number(p)||1);
        const rr=await get('/api/portal/forms?limit='+pageSize+'&offset='+((pageNo-1)*pageSize)+sortQs());
        loading=false;
        if(seq!==VIEW_SEQ)return; // superseded — a newer view owns the canvas
        if(!rr.success){err(rr.message||t('Error'));return;}
        const list=(rr.data&&rr.data.forms)||[];
        const tot=rr.data&&typeof rr.data.total==='number'?rr.data.total:list.length;
        const applied=rr.data&&rr.data.perPage?rr.data.perPage:pageSize;
        paintRows(list);
        if(countEl)countEl.textContent='('+tot+')';
        pagerApi.update(nav,{total:tot,page:pageNo,pages:Math.max(1,Math.ceil(tot/applied)),perPage:applied});
      };
      tw.appendChild(nav);
      pagerApi.update(nav,{total,page:pageNo,pages:Math.max(1,Math.ceil(total/pageSize)),perPage:pageSize});
      // a shared/deep-linked ?f_page=N beyond the data would render an empty
      // slice — fall back to page 1 once instead of showing a blank table
      if(!forms.length&&pageNo>1)nav.__goTo(1,null);
    }
  }
}
async function openForm(id){
  const seq=++VIEW_SEQ;
  const r=await get('/api/portal/forms/'+id);
  if(seq!==VIEW_SEQ)return; // superseded — never chrome() over a newer view
  if(!r.success){err(t('Not found.'));return;}
  const f=r.data.form,body=chrome('forms',t('Form')+' #'+id+' — '+f.name,t('Read the answers. A submitted form can be sent back to the client.'));
  const c=card(t('Form')+' #'+id+' — '+f.name,null);
  c.actions.appendChild(h(badge(f.state==='submitted'?'success':'info',stateLabel(f.state))));
  c.actions.appendChild(backBtn(t('All forms'),'forms'));
  (f.fields||[]).forEach(fd=>{
    const ans=(f.answers||[]).find(a=>a.key===fd.key);
    c.body.appendChild(h('<div class="kzc-kvrow"><span>'+esc(fd.label)+'</span><b>'+esc(ans?String(ans.value):'—')+'</b></div>'));
  });
  if(f.state==='submitted')c.body.appendChild(h('<div class="kzc-actions"></div>').firstElementChild).appendChild(btn(t('Reopen for the client'),async()=>{await post('/api/portal/forms/'+id+'/reopen');openForm(id);}));
  body.appendChild(c.card);
}

/* ── People (identities admin, US-P07) ──
   Painted as the Personen pill on Mandanten, app admins only.
   The list is the live scope: active and disabled. Tombstones stay in the
   database and are not a second tab. A stray erased row still keeps Export
   only, because a second erase is not a new decision. */
const IDENTITY_CHIP={disabled:'warn',erased:'danger'};
/* Pager for one server page. limit is the server's, never a client request.
   An empty page past the start clamps back to the last page that still has rows. */
function peoplePage(total,limit,offset,pageLength){
  const size=limit>0?limit:50;
  const show=total>size;
  const page=Math.floor(offset/size)+1;
  const pages=Math.max(1,Math.ceil(total/size));
  const clamp=offset>0&&pageLength===0&&total>0?Math.floor((total-1)/size)*size:offset;
  return {show,page,pages,prevOff:offset<=0,nextOff:offset+pageLength>=total,back:Math.max(0,offset-size),forward:offset+size,clamp};
}
async function vPeople(){
  VIEW_SEQ++;
  const body=chrome('orgs',t('Clients'),t('Portal sign-in identities across all clients — disable or erase on GDPR request.'));
  if(ME_ADMIN!==true||!window.KzcStaffDirectory){body.appendChild(emptyErr(t('App admins only'),t('Identity management is restricted to KanzleiCheck app admins.')));return;}
  mountDirectorySwitch(body,'people');
  body.appendChild(h('<div class="kzc-filter-grid kzc-filter-grid--search"><div class="kzc-field"><label class="kzc-label" for="kzc-pq">'+esc(t('Search'))+'</label><input id="kzc-pq" class="kzc-input" type="search" autocomplete="off" placeholder="'+esc(t('Search e-mail or name…'))+'"></div></div>'));
  body.appendChild(h('<div id="kzc-phead"></div><div id="kzc-plist" class="kzc-list"></div><div id="kzc-ppager"></div>'));
  let offset=0,clamp=false;
  const qNow=()=>{const el=document.getElementById('kzc-pq');return el?el.value:'';};
  body.querySelector('#kzc-pq').addEventListener('input',()=>{offset=0;clamp=false;render();});
  render();
  async function render(opts){
    const seq=++PQ_SEQ;
    const viewSeq=VIEW_SEQ;
    const q=qNow();
    const asked=offset;
    const listEl=document.getElementById('kzc-plist');
    if(listEl)listEl.setAttribute('aria-busy','true');
    const r=await get('/api/portal/identities?'+window.KzcStaffDirectory.queryString(q,asked));
    if(seq!==PQ_SEQ||viewSeq!==VIEW_SEQ)return;
    const list=document.getElementById('kzc-plist');
    const head=document.getElementById('kzc-phead');
    const pager=document.getElementById('kzc-ppager');
    if(!list||!head||!pager)return;
    list.replaceChildren();
    head.replaceChildren();
    pager.replaceChildren();
    list.removeAttribute('aria-busy');
    if(!r.success){list.appendChild(emptyErr(t('Could not load this list.'),r.message||t('Error')));return;}
    const data=r.data||{};
    const ids=data.identities||[];
    const total=typeof data.total==='number'?data.total:ids.length;
    const limit=typeof data.limit==='number'&&data.limit>0?data.limit:50;
    const pg=peoplePage(total,limit,asked,ids.length);
    if(pg.clamp!==asked&&!clamp){clamp=true;offset=pg.clamp;render(opts);return;}
    clamp=false;
    head.appendChild(listHead(t('People'),total));
    if(!ids.length){
      list.appendChild(empty('users',t('No identities found.'),t('Search e-mail or name…')));
    }
    ids.forEach(i=>{
      const row=devRow('');
      const lbl=row.querySelector('.kzc-dev__label');
      lbl.appendChild(document.createTextNode((i.displayName||'')+' <'+(i.email||'')+'>'));
      const orgPack=window.KzcStaffDirectory.visibleOrgs(i.orgs);
      const orgLine=document.createElement('span');
      orgLine.className='kzc-people-orgs';
      if(!orgPack.shown.length){
        orgLine.textContent=t('No client');
      }else{
        orgPack.shown.forEach((o,idx)=>{
          if(idx)orgLine.appendChild(document.createTextNode(', '));
          const name=document.createElement('span');
          name.textContent=o.name;
          orgLine.appendChild(name);
        });
        if(orgPack.extra>0)orgLine.appendChild(document.createTextNode(' '+n('and 1 more','and %n more',orgPack.extra)));
      }
      lbl.appendChild(orgLine);
      const chip=IDENTITY_CHIP[i.status];
      if(chip)lbl.prepend(h(badge(chip,stateLabel(i.status))));
      const erased=i.status==='erased';
      if(!erased){
        devAct(row,btn(i.status==='disabled'?t('Enable'):t('Disable'),async function(){
          this.disabled=true;
          const turningOn=i.status==='disabled';
          const rr=await put('/api/portal/identities/'+i.id+'/status',{status:turningOn?'active':'disabled'});
          if(!rr.success){err(rr.message||t('Error'));this.disabled=false;return;}
          ok(turningOn?t('Activated.'):t('Deactivated.'));
          render();
        },{sm:true,variant:'secondary',action:'identity-toggle'}));
      }
      devAct(row,btn(t('Export'),async function(){
        this.disabled=true;
        try{await downloadIdentity(i.id);}catch(ex){err(ex.notice||t('Error'));}
        this.disabled=false;
      },{sm:true,variant:'secondary',action:'export'}));
      if(!erased){
        devAct(row,btn(t('Erase'),async function(){
          this.disabled=true;
          const okErase=await erasePersonDialog(i.id);
          if(!okErase){this.disabled=false;return;}
          ok(t('Deleted.'));
          render();
        },{variant:'danger',sm:true,action:'erase'}));
      }
      list.appendChild(row);
    });
    if(pg.show){
      const nav=document.createElement('nav');
      nav.className='kzc-actions';
      nav.setAttribute('aria-label',t('People'));
      const prev=btn(t('Previous'),function(){
        this.disabled=true;
        offset=pg.back;
        clamp=false;
        render({focusPage:true});
      },{action:'people-prev'});
      prev.disabled=pg.prevOff;
      const status=document.createElement('span');
      status.className='kzc-muted kzc-people-pager__status';
      const pageOf=t('Page %1$s of %2$s').replace('%1$s',String(pg.page)).replace('%2$s',String(pg.pages));
      status.textContent=pageOf;
      const next=btn(t('Next'),function(){
        this.disabled=true;
        offset=pg.forward;
        clamp=false;
        render({focusPage:true});
      },{action:'people-next'});
      next.disabled=pg.nextOff;
      nav.append(prev,status,next);
      pager.appendChild(nav);
    }
    if(opts&&opts.focusPage){
      const h2=head.querySelector('h2');
      if(h2){h2.tabIndex=-1;h2.focus();}
    }
  }
}

/* UX-06: grouped search hits — click routes into the owning view. */
function openGlobalSearch(){
  const dlg=document.createElement('dialog');dlg.className='kzc-dialog';
  dlg.innerHTML='<form method="dialog" class="kzc-dialog__form"><div class="kzc-dialog__head"><h2 class="kzc-dialog__title"></h2><button type="button" class="kzc-dialog__close" aria-label="'+esc(t('Close'))+'">'+icon('x')+'</button></div><div class="kzc-dialog__body">'
    +'<div class="kzc-field"><label class="kzc-sr-only" for="kzc-gs-q">'+esc(t('Search'))+'</label><input id="kzc-gs-q" class="kzc-input" type="search" minlength="2" placeholder="'+esc(t('Search clients, tasks, messages, documents…'))+'"></div>'
    +'<div class="kzc-gsresults" aria-live="polite"></div></div></form>';
  dlg.querySelector('.kzc-dialog__title').textContent=t('Search');
  dlg.querySelector('.kzc-dialog__close').addEventListener('click',()=>dlg.close(''));
  const q=dlg.querySelector('#kzc-gs-q'),out=dlg.querySelector('.kzc-gsresults');
  let seq=0;
  const section=(title,rows)=>{
    const sec=h('<div class="kzc-gsgroup"><h3 class="kzc-gsgroup__title"></h3></div>').firstElementChild;
    sec.querySelector('.kzc-gsgroup__title').textContent=title;
    rows.forEach(r=>sec.appendChild(r));
    return sec;
  };
  const hitBtn=(who,body,go)=>{const b=h('<button type="button" class="kzc-hit"><span class="kzc-hit__who"></span><span class="kzc-hit__body"></span></button>').firstElementChild;b.querySelector('.kzc-hit__who').textContent=who;b.querySelector('.kzc-hit__body').textContent=body;b.addEventListener('click',()=>{dlg.close('');go();});return b;};
  q.addEventListener('input',async()=>{
    const v=q.value.trim(),my=++seq;
    if(v.length<2){out.innerHTML='';return;}
    const r=await get('/api/staff/search?q='+encodeURIComponent(v)).catch(()=>null);
    if(my!==seq)return;
    if(!r||!r.success){out.innerHTML='<p class="kzc-muted" role="alert">'+esc(t('Search failed — try again.'))+'</p>';return;}
    const hits=r.data.hits||{};
    out.innerHTML='';
    let any=false;
    if((hits.orgs||[]).length){any=true;out.appendChild(section(t('Clients'),hits.orgs.map(o=>hitBtn(o.ref||'',o.name,()=>{history.pushState({},'',INDEX_PATH+'?view=orgs');VIEWS.orgs();}))));}
    if((hits.tasks||[]).length){any=true;out.appendChild(section(t('Tasks'),hits.tasks.map(x=>hitBtn(t('Task')+' #'+x.id,x.title,()=>openTaskDetail(x.id)))));}
    if((hits.messages||[]).length){any=true;out.appendChild(section(t('Messages'),hits.messages.map(x=>hitBtn(x.author||'',x.preview||'',async()=>{
      const or=await get('/api/portal/orgs').catch(()=>null);
      const nm=((or&&or.data&&or.data.orgs)||[]).find(o2=>o2.id===x.orgId)?.name||'';
      openConv(x.orgId,nm).then(()=>sJumpToMsg(document.getElementById('kzc-msgs'),x.orgId,x.id));
    }))));}
    if((hits.documents||[]).length){any=true;out.appendChild(section(t('Documents'),hits.documents.map(x=>hitBtn(x.createdAt||'',x.fileName||'',()=>{history.pushState({},'',INDEX_PATH+'?view=intake&tab=files');vIntake('files');}))));}
    if(!any)out.innerHTML='<p class="kzc-muted">'+esc(t('No matches.'))+'</p>';
  });
  dlg.addEventListener('close',()=>dlg.remove());
  document.body.appendChild(dlg);dlg.showModal();q.focus();
}

/* UX-11: requests/holds/forms are intake tabs; the old ?view= ids resolve
   through redirect shims so mailed deep links keep landing correctly. */
// Legacy ?view=requests|holds|forms URLs render the intake shell server-side;
// with no ?tab= given the retired view id itself names the target tab.
function intakeTabFromUrl(){
  const sp=new URLSearchParams(location.search);
  const api=window.KzcStaffIntake;
  if(!api||typeof api.tab!=='function')return 'files';
  return api.tab(sp.get('view'),sp.get('tab'));
}
const VIEWS={overview:vOverview,inbox:vInbox,board:vBoard,intake:()=>vIntake(intakeTabFromUrl()),requests:()=>vIntake('requests'),orgs:vOrgs,uploads:()=>{history.replaceState({},'',INDEX_PATH+'?view=intake&tab=files');vIntake('files');},holds:()=>vIntake('holds'),forms:()=>vIntake('forms'),people:()=>{history.replaceState({},'',INDEX_PATH+'?view=orgs&tab=people');vOrgs();}};
(async()=>{
  const d=await get('/api/portal/settings');ME_ADMIN=d.success===true;
  /* Sidebar ?view= links (check-shell nav): instant client-side switch while
   * on the index route; every other href (settings sections, transfer,
   * about, cross-app) navigates normally. */
  document.querySelectorAll('#app-navigation a.kzc-nav__link').forEach(a=>{
    let u=null,v=null;
    try{u=new URL(a.href,location.origin);v=u.searchParams.get('view');}catch(e){return;}
    if(v&&VIEWS[v]&&u.pathname===INDEX_PATH){
      a.addEventListener('click',e=>{e.preventDefault();history.pushState({},'',a.href);status(t('Loading…'));VIEWS[v]();});
    }
  });
  window.addEventListener('popstate',()=>{
    const v=new URLSearchParams(location.search).get('view');(VIEWS[v]||vOverview)();
  });
  /* UX-06 staff global search — a permanent header affordance; grouped
     results dialog mirrors the server's {orgs,tasks,messages,documents}. */
  const paHost=document.querySelector('.kzc-page-header__actions');
  if(paHost&&!document.getElementById('kzc-gsearch')){
    const gs=document.createElement('button');gs.id='kzc-gsearch';gs.type='button';gs.className='kzc-btn kzc-btn--flat';
    gs.innerHTML=icon('search');gs.setAttribute('aria-label',t('Search'));gs.title=t('Search');
    gs.addEventListener('click',()=>openGlobalSearch());
    paHost.appendChild(gs);
  }
  const mount=document.getElementById('kzc-staff');
  const bootView=mount?(mount.dataset.kzcView||''):'';
  // Deep links (notification mails land ?view=inbox&org=N — see NotifyService).
  const p=new URLSearchParams(location.search);
  const v=p.get('view'),orgId=parseInt(p.get('org')||'',10);
  if(v==='inbox'&&orgId>0){
    const oRes=await get('/api/portal/orgs');
    let name=(oRes.data&&oRes.data.orgs||[]).find(x=>x.id===orgId)?.name;
    if(!name){
      // The orgs list is capped (200) — a notification deeplink into an
      // older org must still land: resolve the name via the inbox's own
      // conversation list (uncapped, and deeplinks always target a conv).
      const iRes=await get('/api/portal/inbox');
      name=(iRes.data&&iRes.data.conversations||[]).find(c=>c.orgId===orgId)?.orgName;
    }
    if(name){openConv(orgId,name);return;}
  }
  if(bootView==='settings'){vSettings((mount&&mount.dataset.kzcSection)||'');return;}
  (VIEWS[bootView]||VIEWS[v]||vOverview)();
})();

/* TW-04 rules editor — the contract vocabulary comes from the server
   (orgRules returns 'vocabulary'), the dialog only assembles tparams +
   actions via structured rows: the rule engine validates the exact
   schema server-side and returns field errors we surface. */
const RULE_TRIGGERS={status_enter:()=>t('When a task enters a status'),task_created:()=>t('When a task is created'),due_within:()=>t('When due date approaches'),checklist_done:()=>t('When a checklist completes')};
const RULE_ACTIONS={post_chat:()=>t('Post a chat message'),create_task:()=>t('Create a task'),set_field:()=>t('Change a field'),remind_client:()=>t('Remind the client')};
const RULE_STATUS_L={new:()=>t('new'),in_progress:()=>t('in progress'),waiting:()=>t('waiting'),done:()=>t('done')};
/* Human summary of an actions array — the list row shows what the rule
   DOES, never raw JSON. */
function ruleActionSummary(actions){
  return (actions||[]).map(a=>{
    const p=a.params||{};
    switch(a.action){
      case 'post_chat':return t('Posts a chat message');
      case 'remind_client':return t('Reminds the client in chat');
      case 'create_task':return t('Creates a task')+(p.title?' — '+p.title:'');
      case 'set_field':{const bits=[];if(p.assignee)bits.push(t('assignee'));if(p.priority)bits.push(t('priority'));if(p.dueOffsetDays!=null)bits.push(t('due offset'));return t('Sets')+' '+bits.join(', ');}
      default:return a.action||'?';
    }
  }).join(' · ');
}
/* TW-04 structured rule editor — trigger select + conditional params +
   a dynamic action builder. Staff never touch JSON. Mirrors the server
   vocabulary (TaskRuleEngine::TRIGGERS/ACTIONS + validateRule). */
function ruleDialog(rule,templates){return new Promise(res=>{
  const ACTION_PARAMS={
    post_chat:[{name:'body',label:t('Message'),type:'textarea',required:true}],
    remind_client:[{name:'body',label:t('Reminder text'),type:'textarea',required:true}],
    create_task:[{name:'title',label:t('Task title'),type:'text'},{name:'templateId',label:t('…or use a template'),type:'select',options:[['',t('—')]].concat((templates||[]).map(tp=>[tp.id,tp.title]))}],
    set_field:[{name:'assignee',label:t('Assignee'),type:'text'},{name:'priority',label:t('Priority'),type:'select',options:[['',t('—')],['low',t('Low')],['normal',t('Normal')],['high',t('High')],['urgent',t('Urgent')]]},{name:'dueOffsetDays',label:t('Due offset (days)'),type:'number'}],
  };
  const trigOpts=(Object.keys(RULE_TRIGGERS)).map(k=>'<option value="'+k+'"'+(rule&&rule.trigger===k?' selected':'')+'>'+esc(RULE_TRIGGERS[k]())+'</option>').join('');
  const bodyHtml='<div class="kzc-field"><label class="kzc-label" for="rf-trigger">'+esc(t('Trigger'))+'</label><select id="rf-trigger" name="trigger" class="kzc-input">'+trigOpts+'</select></div>'
    +'<div class="kzc-field" data-trig="status_enter"><label class="kzc-label" for="rf-status">'+esc(t('Enters status'))+'</label><select id="rf-status" name="status" class="kzc-input">'+['new','in_progress','waiting','done'].map(s=>'<option value="'+s+'"'+(rule&&rule.tparams&&rule.tparams.status===s?' selected':'')+'>'+esc(RULE_STATUS_L[s]())+'</option>').join('')+'</select></div>'
    +'<div class="kzc-field" data-trig="due_within" hidden><label class="kzc-label" for="rf-days">'+esc(t('Days before due'))+'</label><input id="rf-days" name="days" class="kzc-input" type="number" min="0" max="365" value="'+esc(rule&&rule.tparams&&rule.tparams.days!=null?rule.tparams.days:3)+'"></div>'
    +'<fieldset class="kzc-field"><legend class="kzc-label">'+esc(t('Actions'))+'</legend><div class="kzc-actlist" data-rf-acts></div><button type="button" class="kzc-btn kzc-btn--sm kzc-actlist__add" data-rf-add>'+esc(t('Add action'))+'</button><p class="kzc-field__hint kzc-muted">'+esc(t('At most 10 actions per firing; each needs its details filled in.'))+'</p><p class="kzc-field-error" data-rf-err role="alert" hidden></p></fieldset>'
    +'<div class="kzc-field"><label class="kzc-checkbox-row"><input type="checkbox" id="rf-enabled" name="enabled"'+((!rule||rule.enabled)?' checked':'')+'> '+esc(t('Active'))+'</label></div>';
  const dlg=dlgShell(rule?t('Edit rule'):t('New rule'),bodyHtml,rule?t('Save'):t('Create'));
  const g=s=>dlg.querySelector(s),acts=g('[data-rf-acts]'),errEl=g('[data-rf-err]');
  const syncTrig=()=>{const tv=g('#rf-trigger').value;g('[data-trig="status_enter"]').hidden=tv!=='status_enter';g('[data-trig="due_within"]').hidden=tv!=='due_within';};
  g('#rf-trigger').addEventListener('change',syncTrig);
  const paramFields=(kind,params)=>{const box=document.createElement('div');box.className='kzc-actrow__params';
    (ACTION_PARAMS[kind]||[]).forEach(f=>{
      const val=params&&params[f.name]!=null?params[f.name]:'';
      if(f.type==='textarea'){box.appendChild(h('<div class="kzc-field"><label class="kzc-label">'+esc(f.label)+'</label><textarea class="kzc-input" data-p="'+esc(f.name)+'" rows="2"'+(f.required?' required':'')+'>'+esc(val)+'</textarea></div>').firstElementChild);}
      else if(f.type==='select'){box.appendChild(h('<div class="kzc-field"><label class="kzc-label">'+esc(f.label)+'</label><select class="kzc-input" data-p="'+esc(f.name)+'">'+(f.options||[]).map(o=>'<option value="'+esc(o[0])+'"'+(String(val)===String(o[0])?' selected':'')+'>'+esc(o[1])+'</option>').join('')+'</select></div>').firstElementChild);}
      else{const itype=f.type||'text';box.appendChild(h('<div class="kzc-field"><label class="kzc-label">'+esc(f.label)+'</label><input class="kzc-input" data-p="'+esc(f.name)+'" type="'+esc(itype)+'" value="'+esc(val)+'"'+(f.required?' required':'')+'></div>').firstElementChild);}
    });
    return box;
  };
  const addAction=(kind,params)=>{
    if(acts.children.length>=10)return;
    const row=h('<div class="kzc-actrow"><div class="kzc-actrow__head"><select class="kzc-input kzc-actrow__kind"></select><button type="button" class="kzc-fmt__btn kzc-actrow__rm" aria-label="'+esc(t('Remove action'))+'">'+icon('x')+'</button></div></div>').firstElementChild;
    const ksel=row.querySelector('.kzc-actrow__kind');
    ksel.innerHTML=Object.keys(RULE_ACTIONS).map(k=>'<option value="'+k+'"'+(k===kind?' selected':'')+'>'+esc(RULE_ACTIONS[k]())+'</option>').join('');
    const mount=()=>{const old=row.querySelector('.kzc-actrow__params');if(old)old.remove();row.appendChild(paramFields(ksel.value,ksel.value===kind?params:null));};
    ksel.addEventListener('change',()=>{const old=row.querySelector('.kzc-actrow__params');if(old)old.remove();row.appendChild(paramFields(ksel.value,null));});
    row.querySelector('.kzc-actrow__rm').addEventListener('click',()=>{if(acts.children.length>1)row.remove();});
    mount();
    acts.appendChild(row);
  };
  (rule?rule.actions:[{action:'post_chat',params:{body:''}}]).forEach(a=>addAction(a.action,a.params));
  g('[data-rf-add]').addEventListener('click',()=>addAction('post_chat',null));
  const fail=msg=>{errEl.hidden=false;errEl.textContent=msg;};
  dlg.querySelector('form').addEventListener('submit',e=>{
    errEl.hidden=true;
    const out=[];
    for(const row of acts.children){
      const kind=row.querySelector('.kzc-actrow__kind').value,params={};
      row.querySelectorAll('[data-p]').forEach(i=>{const v=i.value.trim();if(v!=='')params[i.dataset.p]=(i.dataset.p==='templateId'||i.dataset.p==='dueOffsetDays')?+v:v;});
      if((kind==='post_chat'||kind==='remind_client')&&!params.body){e.preventDefault();return fail(t('Every message action needs its text.'));}
      if(kind==='create_task'&&!params.title&&!params.templateId){e.preventDefault();return fail(t('A "create task" action needs a title or a template.'));}
      if(kind==='set_field'&&!Object.keys(params).length){e.preventDefault();return fail(t('A "change a field" action needs at least one field.'));}
      out.push({action:kind,params});
    }
    dlg.dataset.actions=JSON.stringify(out);
  });
  dlg.addEventListener('close',()=>{
    if(dlg.returnValue!=='ok'||!dlg.dataset.actions){res(null);dlg.remove();return;}
    const tv=g('#rf-trigger').value,tp={};
    if(tv==='status_enter')tp.status=g('#rf-status').value;
    if(tv==='due_within')tp.days=Math.min(365,Math.max(0,+g('#rf-days').value||0));
    res({trigger:tv,tparams:tp,actions:JSON.parse(dlg.dataset.actions),enabled:g('#rf-enabled').checked});
    dlg.remove();
  });
  document.body.appendChild(dlg);dlg.showModal();syncTrig();
});}
async function vRules(){
  const body=chrome('board',t('Rules'),t('A rule fires once a day when its trigger matches — at most 10 actions per firing.'));
  pa([{label:t('Tasks'),icon:'arrow-left',onClick:()=>{history.pushState({},'',INDEX_PATH+'?view=board');VIEWS.board();}}]);
  const orgId=await orgScope(body,vRules);
  if(!orgId){commitBody(body,++VIEW_SEQ);return;}
  const r=await get('/api/portal/orgs/'+orgId+'/rules');
  const tplR=await get('/api/portal/orgs/'+orgId+'/series'); // templates ride the same payload
  const templates=(tplR.success&&tplR.data&&tplR.data.templates)||[];
  const list=h('<div class="kzc-list"></div>').firstElementChild;
  (r.data?r.data.rules:[]).forEach(ru=>{
    const row=rowEl({icon:'lightbulb',title:(RULE_TRIGGERS[ru.trigger]?RULE_TRIGGERS[ru.trigger]():ru.trigger)+(ru.global?' · '+t('global'):'')+(ru.enabled?'':' ('+t('paused')+')'),
      sub:ruleActionSummary(ru.actions),ariaLabel:ru.trigger,meta:[],onClick:async()=>{
      const f=await ruleDialog(ru,templates);
      if(!f)return;
      const rr=await post('/api/portal/rules/'+ru.id,{trigger:f.trigger,tparams:f.tparams,actions:f.actions,enabled:f.enabled?'1':'0',revision:ru.revision});
      if(!rr.success){err(rr.message||t('Error'));return;}
      // dry-run: pick a task, report what would fire
      const tst=await ask(t('Test rule?'),t('Leave empty to skip — or enter a task id to check the match without firing.'),t('Test'),[{name:'taskId',label:t('Task id (optional)')}]);
      if(tst&&+tst.taskId){const tr=await post('/api/portal/rules/'+ru.id+'/test',{taskId:+tst.taskId});
        tr.success?ok(t('Match: ')+(tr.data.match?t('yes'):t('no'))+' — '+t('actions')+': '+JSON.stringify(tr.data.actions||[])):err(tr.message||t('Error'));}
      vRules();
    }});
    list.appendChild(row);
  });
  if(!list.children.length)list.appendChild(empty('lightbulb',t('No rules yet'),t('A rule automates a follow-up — e.g. message the client when a task is done.')));
  body.appendChild(list);
  body.appendChild(h('<div class="kzc-actions"></div>'));
  body.querySelector('.kzc-actions').appendChild(btn(t('New rule'),async()=>{
    const f=await ruleDialog(null,templates);
    if(!f)return;
    const rr=await post('/api/portal/orgs/'+orgId+'/rules',{trigger:f.trigger,tparams:f.tparams,actions:f.actions});
    rr.success?vRules():err(rr.message||t('Error'));
  },{icon:'plus'}));
  commitBody(body,++VIEW_SEQ);
}

/* TW-03 templates — kzc_ttpl: org presets + global builtins. Org staff can
   create/edit org rows and DISABLE a builtin for their org (shadow row
   via forOrg, per AC-TW03-3); builtins are read-only otherwise. */
async function vTemplates(){
  const body=chrome('board',t('Task templates'),t('Presets fill a new task — builtin ones can be disabled per client.'));
  pa([{label:t('Tasks'),icon:'arrow-left',onClick:()=>{history.pushState({},'',INDEX_PATH+'?view=board');VIEWS.board();}}]);
  const orgId=await orgScope(body,vTemplates);
  if(!orgId){commitBody(body,++VIEW_SEQ);return;}
  const r=await get('/api/portal/orgs/'+orgId+'/series'); // payload also carries 'templates'
  const list=h('<div class="kzc-list"></div>').firstElementChild;
  const PRI=[[('low'),t('Low')],[('normal'),t('Normal')],[('high'),t('High')],[('urgent'),t('Urgent')]];
  const VIS=[['hidden',t('Hidden')],['status',t('Status only')],['detail',t('Full detail')]];
  function tplFields(v){
    const fl=(v&&v.fields)||{};
    return [
      {name:'title',label:t('Title'),value:v?v.title:'',required:true},
      {name:'kind',label:t('Kind'),type:'select',options:[['task',t('Task')],['checklist',t('Checklist')]],value:v?v.kind:'task'},
      {name:'priority',label:t('Priority'),type:'select',options:PRI,value:fl.priority||'normal'},
      {name:'portalVisibility',label:t('Portal visibility'),type:'select',options:VIS,value:fl.portalVisibility||'status'},
      {name:'dueOffsetDays',label:t('Due offset (days)'),type:'number',min:0,max:365,value:fl.dueOffsetDays},
      {name:'checklist',label:t('Checklist items'),type:'itemlist',max:50,values:v?(v.checklist||[]).map(c=>c.text||c):[]},
      {name:'enabled',label:t('Active'),type:'checkbox',value:v?v.enabled:true},
    ];
  }
  (r.data?(r.data.templates||[]):[]).forEach(tp=>{
    const isBuiltin=tp.orgId===null;
    const row=rowEl({icon:'check-square',title:tp.title+(isBuiltin?' · '+t('builtin'):'')+(tp.enabled?'':' ('+t('disabled')+')'),
      sub:(tp.kind||'')+((tp.checklist&&tp.checklist.length)?' · '+tp.checklist.length+' '+t('items'):''),ariaLabel:tp.title,meta:[],onClick:async()=>{
      if(isBuiltin){
        // AC-TW03-3: builtin can't be edited — only disabled for THIS org.
        const conf=await ask(t('Builtin template'),t('This preset is shared. Disable it for this client only?'),t('Disable'),
          [{name:'sure',label:t('Disable for this client'),type:'checkbox',value:true}]);
        if(!conf)return;
        const rr=await post('/api/portal/templates/'+tp.id,{forOrg:orgId,enabled:'0'});
        rr.success?vTemplates():err(rr.message||t('Error'));
        return;
      }
      const f=await ask(t('Edit template'),null,t('Save'),tplFields(tp));
      if(!f)return;
      const cl=(f.checklist||'').split('\n').map(x=>x.trim()).filter(x=>x).map(x=>({text:x}));
      const rr=await post('/api/portal/templates/'+tp.id,{title:f.title,kind:f.kind,enabled:f.enabled?'1':'0',revision:tp.revision,
        fields:{priority:f.priority,portalVisibility:f.portalVisibility,dueOffsetDays:+f.dueOffsetDays||null},checklist:cl});
      rr.success?vTemplates():err(rr.message||t('Error'));
    }});
    list.appendChild(row);
  });
  body.appendChild(list);
  body.appendChild(h('<div class="kzc-actions"></div>'));
  body.querySelector('.kzc-actions').appendChild(btn(t('New template'),async()=>{
    const f=await ask(t('New template'),t('Preset applied when creating a task.'),t('Create'),tplFields(null));
    if(!f)return;
    const cl=(f.checklist||'').split('\n').map(x=>x.trim()).filter(x=>x).map(x=>({text:x}));
    const rr=await post('/api/portal/orgs/'+orgId+'/templates',{title:f.title,kind:f.kind,
      fields:{priority:f.priority,portalVisibility:f.portalVisibility,dueOffsetDays:+f.dueOffsetDays||null},checklist:cl});
    rr.success?vTemplates():err(rr.message||t('Error'));
  },true));
  commitBody(body,++VIEW_SEQ);
}
})();
