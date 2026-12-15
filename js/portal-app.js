(function(){'use strict';
/* KanzleiCheck client portal: Home · Chat · Documents · Tasks · Settings.
   Plain DOM, no innerHTML of user data — esc() everywhere (NN-P14).
   Markup mirrors the family pack anatomy: structured .kzc-card
   (__header/__title/__lead/__header-actions), icon wells, dot badges,
   callouts, list rows, canonical .kzc-dialog. */
const el=document.getElementById('kzc-view'),root=document.getElementById('kzc-app'),base=location.pathname.split('/apps/kanzleicheck')[0]+'/apps/kanzleicheck';
const Nav=window.KzcPortalNav;
const Docs=window.KzcPortalDocs;
const ALLOW=(()=>{try{return JSON.parse((root&&root.getAttribute('data-kzc-sections'))||'[]');}catch(e){return [];}})();
const LANDING=(()=>{const v=root?root.getAttribute('data-kzc-landing'):'';return v==='tasks'?'tasks':'chat';})();
/* t(text, vars): like the staff app's — an array of vars replaces %s in
   order (OC.L10N only interpolates {named} placeholders, not positional). */
const t=(s,vars)=>{
  let out=(window.OC&&OC.L10N&&OC.L10N.translate)?OC.L10N.translate('kanzleicheck',s):s;
  if(Array.isArray(vars)){let i=0;out=out.replace(/%s/g,()=>String(vars[i++]));}
  return out;
};
let CSRF='';
const ck=n=>{const m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]+)'));return m?decodeURIComponent(m[1]):'';};
const api=async(u,o)=>{const r=await fetch(base+u,Object.assign({headers:{'Content-Type':'application/json','X-KZC-CSRF':CSRF||CSRF||ck('kzc_csrf')}},o||{}));if(r.status===401){location.href=base+'/portal/login';throw new Error('auth');}return r.status===204?{success:true}:r.json().catch(()=>({success:r.ok}));};
const post=(u,b)=>api(u,{method:'POST',body:JSON.stringify(b||{})});
const put=(u,b)=>api(u,{method:'PUT',body:JSON.stringify(b||{})});
/* One FormData file upload → /uploads. Single-shot fetch on purpose: the
   web flow is one file per click with an indeterminate row — the chunked
   portal API is the companion's resumable path for large/background sends. */
const sendUpload=(org,fd)=>fetch(base+'/portal/api/orgs/'+org+'/uploads',{method:'POST',headers:{'X-KZC-CSRF':CSRF||ck('kzc_csrf')},body:fd}).then(x=>x.json()).catch(()=>({success:false}));
const esc=t=>{const d=document.createElement('div');d.textContent=t==null?'':String(t);return d.innerHTML;};
const h=html=>{const t=document.createElement('template');t.innerHTML=html;return t.content.cloneNode(true);};
/* VIEW_SEQ invalidates any in-flight view continuation on every view entry
   (stale_response_render_clobber); POLL_* keep exactly one chat chain alive
   per generation (poller_chain_fork_duplicate_render). */
let ORG=null,ME=null,POLL=null,ORGS=[],VIEW_SEQ=0,POLL_GEN=0,POLL_BUSY=0,POLL_WANT=false;
const status=t=>{const s=document.getElementById('kzc-live');if(s)s.textContent=t;};
function reportError(message){
  status('');
  if(window.KZCToasts&&typeof window.KZCToasts.error==='function'){window.KZCToasts.error(message);return;}
  status(message);
}

/* ── Family component helpers (portal-scoped) ── */
const ICONS={
 'home':'<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
 'chat':'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
 'file':'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
 'file-check':'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/>',
 'clipboard-check':'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
 'stamp':'<path d="M5 22h14"/><path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11a2.5 2.5 0 0 0-2.5 2.5V16h14z"/><path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-6 0c0 2 1 2 1 3.5V13"/>',
 'users':'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
 'upload':'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
 'mail':'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
 'bell':'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
 'device':'<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
 'logout':'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
 'calendar':'<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
 'chevron-right':'<polyline points="9 18 15 12 9 6"/>',
 'arrow-left':'<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
 'check-circle':'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
 'alert':'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
 'x':'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
 'download':'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
 'list':'<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
 'folder':'<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
};
const icon=n=>'<svg class="kzc-icon" aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+(ICONS[n]||ICONS.list)+'</svg>';
const well=(v,n)=>'<span class="kzc-well'+(v&&v!=='info'?' kzc-well--'+v:'')+'" aria-hidden="true">'+icon(n)+'</span>';
const badge=(v,text)=>'<span class="kzc-badge'+(v?' kzc-badge--'+v:'')+'"><span class="kzc-badge__dot" aria-hidden="true"></span>'+esc(text)+'</span>';
/* Enum → label map: integration invoice statuses render via t() on a literal
 * msgid — never raw enum text on a localized surface. */
const STATE_LABEL={
 draft:()=>t('draft'),finalizing:()=>t('finalizing'),finalized:()=>t('finalized'),partially_paid:()=>t('partially_paid'),paid:()=>t('paid'),paid_pending_sync:()=>t('paid_pending_sync'),voiding:()=>t('voiding'),void:()=>t('void'),written_off:()=>t('written_off'),
};
const stateLabel=s=>{const f=STATE_LABEL[s];return f?f():String(s==null?'':s);};
const empty=(ic,title,text)=>h('<div class="kzc-empty">'+well('neutral',ic)+'<h2 class="kzc-empty__title">'+esc(title)+'</h2><p class="kzc-muted">'+esc(text)+'</p></div>');
const callout=(v,title,text)=>{const c=h('<div class="kzc-callout kzc-callout--'+v+'" role="note">'+well(v==='danger'?'danger':v==='warning'?'warn':v,'alert')+'<div><p class="kzc-callout__title"></p><p class="kzc-muted"></p></div></div>').firstElementChild;c.querySelector('.kzc-callout__title').textContent=title;c.querySelector('.kzc-muted').textContent=text;return c;};
function card(iconName,title,lead){
  const c=h('<div class="kzc-card"><div class="kzc-card__header"><div><h2 class="kzc-card__title">'+(iconName?icon(iconName):'')+'</h2>'+(lead?'<p class="kzc-card__lead"></p>':'')+'</div><div class="kzc-card__header-actions"></div></div><div class="kzc-card__body"></div></div>').firstElementChild;
  c.querySelector('.kzc-card__title').appendChild(document.createTextNode(title));
  if(lead)c.querySelector('.kzc-card__lead').textContent=lead;
  return {card:c,actions:c.querySelector('.kzc-card__header-actions'),body:c.querySelector('.kzc-card__body')};
}
function btn(label,fn,ghost){const b=document.createElement('button');b.type='button';b.className='kzc-btn'+(ghost?'':' kzc-btn--primary');b.textContent=label;b.onclick=fn;return b;}

async function init(){
  const s=await api('/portal/api/session');
  if(s.success&&s.data)CSRF=s.data.csrf;
  const r=await api('/portal/api/orgs');
  if(!r.success||!r.data){el.appendChild(empty('alert',t('No access granted'),t('This account is not linked to a portal. If you expected access, contact the organisation that invited you — they can resend your sign-in link.')));return;}
  ME=r.data.me;
  const orgs=r.data.orgs;
  ORGS=orgs;
  if(!orgs.length){el.appendChild(empty('users',t('No portal section yet'),t('No portal section has been opened for your e-mail yet.')));return;}
  READY=true;
  if(orgs.length>1&&!ORG){route('pick');return;}
  if(!ORG)ORG=orgs[0].id;
  route(LANDING);
}
let READY=false,REPLY_TO=null;
async function pollBadges(){
  const org=ORG;if(!org)return;
  const r=await api('/portal/api/orgs/'+org+'/unread');
  if(!r.success||!r.data||org!==ORG)return;
  const chat=document.querySelector('.kzc-nav__link[data-view="chat"] .kzc-tab-badge');
  if(chat){chat.hidden=!(r.data.messages>0);chat.textContent=r.data.messages>0?String(r.data.messages):'';}
}
const VIEWS={start:viewStart,chat:viewChat,docs:viewDocs,tasks:viewTasks,settings:viewSettings,pick:viewOrgPick};
function focusView(){
  const h1=el&&el.querySelector('h1');
  if(!h1)return;
  if(!h1.hasAttribute('tabindex'))h1.setAttribute('tabindex','-1');
  try{h1.focus({preventScroll:true});}catch(e){h1.focus();}
}
function route(v){
  if(!READY||!Nav)return;
  let name=Nav.resolveView(v, ALLOW, !!ORG, ORGS.length>1);
  if(typeof VIEWS[name]!=='function')name='start';
  document.querySelectorAll('.kzc-nav__link[data-view]').forEach(it=>{
    it.removeAttribute('aria-current');
    it.classList.remove('is-active');
    const li=it.closest('.kzc-nav__item');
    if(li)li.classList.remove('is-active');
  });
  const tab=document.querySelector('.kzc-nav__link[data-view="'+name+'"]');
  if(tab){
    tab.setAttribute('aria-current','page');
    tab.classList.add('is-active');
    const li=tab.closest('.kzc-nav__item');
    if(li)li.classList.add('is-active');
  }
  if(POLL){clearTimeout(POLL);POLL=null;}
  if(typeof closePortalNav==='function')closePortalNav();
  root.classList.toggle('kzc-portal--chat',name==='chat');
  VIEWS[name]();
  focusView();
}

/* ── Org picker: multi-mandate accounts choose their portal section first
   * (companion parity: App.tsx orgs.pick). Re-entered via the switch on Home. ── */
function viewOrgPick(){
  VIEW_SEQ++;
  el.innerHTML='<h1>'+esc(t('Choose organisation'))+'</h1><p class="kzc-lead">'+esc(t('Your sign-in is linked to more than one organisation.'))+'</p><div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div>';
  const sel=h('<div class="kzc-orgpick"></div>').firstElementChild;
  ORGS.forEach(o=>{
    const b=h('<button type="button" class="kzc-card kzc-orgpick__btn">'+well('info','users')+'<span class="kzc-orgpick__name"></span><span class="kzc-file__chev" aria-hidden="true">'+icon('chevron-right')+'</span></button>').firstElementChild;
    b.querySelector('.kzc-orgpick__name').textContent=o.name;
    b.onclick=()=>{ORG=o.id;route(LANDING);};
    sel.appendChild(b);
  });
  el.appendChild(sel);
}
/* ── Home: consolidated to-do stack ── */
async function viewStart(){
  const seq=++VIEW_SEQ,org=ORG;
  // paint the view chrome BEFORE awaiting — a late whole-view paint must
  // never clobber a view the user already navigated to.
  el.innerHTML='<h1>'+esc(t('To do'))+'</h1><div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div><div class="kzc-start" id="kzc-start"></div>';
  const start=document.getElementById('kzc-start');
  if(ORGS.length>1){
    const orgRow0=ORGS.find(o=>o.id===org);
    const ctx=h('<p class="kzc-orgctx"><span class="kzc-muted"></span></p>').firstElementChild;
    ctx.querySelector('.kzc-muted').textContent=orgRow0?orgRow0.name:'';
    ctx.appendChild(btn(t('Switch organisation'),()=>route('pick'),true));
    start.appendChild(ctx);
  }
  pollBadges();
  const [cr,r]=await Promise.all([
    api('/portal/api/orgs/'+org+'/contact'),
    api('/portal/api/orgs/'+org+'/todo'),
  ]);
  if(seq!==VIEW_SEQ||org!==ORG||!start.isConnected)return; // superseded — never paint stale
  const contacts=(cr.data&&cr.data.contacts)||[];
  const orgRow=ORGS.find(o=>o.id===org);
  contacts.forEach(c=>{
    const line=document.createElement('p');
    line.className='kzc-start__contact';
    const who=document.createElement('span');
    who.textContent=c.name+(c.role?' · '+c.role:''); // enumraw:ok — role_label is staff-authored free text
    line.appendChild(document.createTextNode(t('Your contact person')+' '));
    line.appendChild(who);
    const mailHref=Nav?Nav.safeMailto(c.email):'';
    if(mailHref){
      const mail=document.createElement('a');
      mail.href=mailHref;
      mail.textContent=c.email;
      line.appendChild(document.createTextNode(' '));
      line.appendChild(mail);
    }else if(c.email){
      const mail=document.createElement('span');
      mail.textContent=String(c.email);
      line.appendChild(document.createTextNode(' '));
      line.appendChild(mail);
    }
    start.appendChild(line);
  });
  const bookHref=orgRow&&Nav?Nav.safeHttpUrl(orgRow.bookingUrl):'';
  if(bookHref){
    const bk=document.createElement('a');
    bk.className='kzc-btn kzc-btn--primary kzc-start__book';
    bk.href=bookHref;
    bk.target='_blank';
    bk.rel='noopener';
    bk.textContent=t('Book an appointment');
    const hint=document.createElement('span');
    hint.className='kzc-sr-only';
    hint.textContent=' '+t('(opens in a new tab)');
    bk.appendChild(hint);
    start.appendChild(bk);
  }
  if(!r.success){
    start.appendChild(todoTable([], r.message||t('Error')));
    return;
  }
  start.appendChild(todoTable((r.data&&r.data.todo)||[]));
}
/* Success feedback must outlive the view re-render: #kzc-live dies with it,
   so completions go to toasts (body-level), in-flight text to the live region. */
const ok=m=>{if(window.KZCToasts&&typeof window.KZCToasts.success==='function'){window.KZCToasts.success(m);return;}status(m);};
/* Device platform enum → proper noun (DeviceService whitelist). */
const PLATFORM_LABEL={android:()=>t('Android'),ios:()=>t('iOS')};
function cell(label){
  const td=document.createElement('td');
  td.setAttribute('data-label', label);
  return td;
}
function todoHead(){
  const head=document.createElement('thead');
  const hr=document.createElement('tr');
  [t('Item'), t('Status'), t('Due')].forEach(label=>{
    const th=document.createElement('th');
    th.scope='col';
    th.textContent=label;
    hr.appendChild(th);
  });
  const ah=document.createElement('th');
  ah.scope='col';
  ah.className='kzc-table-actions-col';
  ah.textContent=t('Actions');
  hr.appendChild(ah);
  head.appendChild(hr);
  return head;
}
function todoTableShell(caption){
  const table=document.createElement('table');
  table.className='kzc-table kzc-table--responsive';
  const cap=document.createElement('caption');
  cap.className='kzc-sr-only';
  cap.textContent=caption;
  table.appendChild(cap);
  table.appendChild(todoHead());
  return table;
}
/* Rows land under one header row per group — identical request titles still
   group correctly because the key is the request id, not the label. */
function renderGroups(body,items){
  const order=[];const groups={};
  items.forEach(it=>{
    const g=Nav?Nav.todoGroup(it):{id:'other',label:''};
    if(!groups[g.id]){groups[g.id]={label:g.label,items:[]};order.push(g.id);}
    groups[g.id].items.push(it);
  });
  order.forEach(id=>{
    const g=groups[id];
    const tr=document.createElement('tr');
    tr.className='kzc-todo-group';
    const td=document.createElement('td');
    td.colSpan=4;
    td.scope='row';
    td.textContent=g.label?t(g.label):t('Request');
    tr.appendChild(td);
    body.appendChild(tr);
    g.items.forEach(it=>body.appendChild(todoRow(it)));
  });
}
/* Each list gets its own wrap + heading; the sections grid goes two-column
   when the stage is wide enough (auto-fit, no extra breakpoint). */
function todoSection(heading,items,tableId){
  const sec=document.createElement('section');
  sec.className='kzc-start__section';
  const head=document.createElement('h2');
  head.className='kzc-start__subhead';
  head.textContent=heading;
  sec.appendChild(head);
  const wrap=document.createElement('div');
  wrap.className='kzc-table-wrap';
  const table=todoTableShell(heading);
  table.id=tableId;
  const body=document.createElement('tbody');
  if(items.length){
    renderGroups(body,items);
  }else{
    const tr=document.createElement('tr');
    const td=document.createElement('td');
    td.colSpan=4;
    const title=document.createElement('p');
    title.className='kzc-empty__title';
    title.textContent=t('All done');
    const lead=document.createElement('p');
    lead.className='kzc-muted';
    lead.textContent=t('We will let you know when we need something.');
    td.appendChild(title);
    td.appendChild(lead);
    tr.appendChild(td);
    body.appendChild(tr);
  }
  table.appendChild(body);
  wrap.appendChild(table);
  sec.appendChild(wrap);
  return sec;
}
function todoTable(items, problem){
  if(!problem&&items.length){
    const open=items.filter(it=>!Nav||Nav.todoSection(it)==='todo');
    const waiting=items.filter(it=>Nav&&Nav.todoSection(it)==='waiting');
    const grid=document.createElement('div');
    grid.className='kzc-start__tables';
    grid.appendChild(todoSection(t('Open'),open,'kzc-todo'));
    if(waiting.length)grid.appendChild(todoSection(t('Waiting for review'),waiting,'kzc-todo-waiting'));
    return grid;
  }
  const wrap=document.createElement('div');
  wrap.className='kzc-table-wrap';
  const table=todoTableShell(t('To do'));
  table.id='kzc-todo';
  const body=document.createElement('tbody');
  const tr=document.createElement('tr');
  const td=document.createElement('td');
  td.colSpan=4;
  if(problem){
    td.setAttribute('role','alert');
    td.textContent=problem;
  }else{
    const title=document.createElement('p');
    title.className='kzc-empty__title';
    title.textContent=t('All done');
    const lead=document.createElement('p');
    lead.className='kzc-muted';
    lead.textContent=t('We will let you know when we need something.');
    td.appendChild(title);
    td.appendChild(lead);
  }
  tr.appendChild(td);
  body.appendChild(tr);
  table.appendChild(body);
  wrap.appendChild(table);
  return wrap;
}
function todoRow(it){
  const model=Nav?Nav.todoRowModel(it):{title:'',hint:'',reject:'',due:'',overdue:false,state:'',deliveredAt:'',reviewedAt:'',deliveredFiles:[],note:'',actions:[]};
  const tr=document.createElement('tr');
  const item=cell(t('Item'));
  item.className='kzc-todo-item';
  const title=document.createElement('span');
  title.className='kzc-todo__title';
  title.textContent=model.title;
  item.appendChild(title);
  if(model.hint){
    const hint=document.createElement('p');
    hint.className='kzc-todo__hint kzc-muted';
    hint.textContent=model.hint;
    item.appendChild(hint);
  }
  if(model.note){
    const note=document.createElement('p');
    note.className='kzc-todo__hint kzc-muted';
    note.textContent=model.note;
    item.appendChild(note);
  }
  if(model.deliveredFiles.length){
    const files=document.createElement('p');
    files.className='kzc-todo__files kzc-muted';
    files.textContent=t('Sent')+': '+model.deliveredFiles.join(', ');
    item.appendChild(files);
  }
  if(model.reject){
    const reason=document.createElement('p');
    reason.className='kzc-field-error';
    reason.textContent=t('Rejected')+': '+model.reject;
    item.appendChild(reason);
  }
  const state=cell(t('Status'));
  if(model.state==='rejected'){
    state.appendChild(h(badge('danger', t('Rejected'))));
    if(model.reviewedAt){state.appendChild(dateLine(model.reviewedAt));}
  }else if(model.state==='delivered'){
    state.appendChild(h(badge('success', t('Sent'))));
    if(model.deliveredAt){state.appendChild(dateLine(model.deliveredAt));}
  }else if(model.state==='pending'){
    state.appendChild(h(badge('info', t('Pending'))));
  }else{
    const open=document.createElement('span');
    open.className='kzc-muted';
    open.textContent=t('Open');
    state.appendChild(open);
  }
  const due=cell(t('Due'));
  if(model.due){
    due.appendChild(document.createTextNode(model.due));
    if(model.overdue){
      due.appendChild(document.createTextNode(' '));
      due.appendChild(h(badge('danger', t('Overdue'))));
    }
  }else{
    const none=document.createElement('span');
    none.className='kzc-muted';
    none.textContent='—';
    due.appendChild(none);
  }
  const act=cell(t('Actions'));
  act.className='kzc-table-actions-col';
  const bar=document.createElement('div');
  bar.className='kzc-table-actions';
  model.actions.forEach(action=>{
    if(action==='upload')bar.appendChild(actionBtn(t('Upload'),b=>uploadForItem(it,b),'upload'));
    else if(action==='replace')bar.appendChild(actionBtn(t('Replace'),b=>uploadForItem(it,b),'replace',true));
    else if(action==='confirm')bar.appendChild(actionBtn(t('Confirm only'),b=>confirmItem(it,b),'confirm'));
    else if(action==='approve')bar.appendChild(actionBtn(t('Approve'),b=>approvalFlow(it.id,'approve',b),'approve'));
    else if(action==='reject')bar.appendChild(actionBtn(t('Reject'),b=>approvalFlow(it.id,'reject',b),'reject',true));
    else if(action==='open')bar.appendChild(actionBtn(t('Open'),()=>viewForm(it.formId||it.id),'open'));
  });
  act.appendChild(bar);
  tr.appendChild(item);
  tr.appendChild(state);
  tr.appendChild(due);
  tr.appendChild(act);
  return tr;
}
function dateLine(isoDate){
  const p=document.createElement('p');
  p.className='kzc-todo__when kzc-muted';
  p.textContent=isoDate;
  return p;
}
function actionBtn(label,fn,action,ghost){
  const b=btn(label,()=>fn(b),ghost);
  b.setAttribute('data-kzc-action',action);
  return b;
}
/* Native <dialog> prompt — design-system compliant (never window.prompt). */
function ask(title,label,okLabel){return new Promise(res=>{
  const dlg=document.createElement('dialog');dlg.className='kzc-dialog';
  dlg.innerHTML='<form method="dialog" class="kzc-dialog__form"><div class="kzc-dialog__head"><h2 class="kzc-dialog__title"></h2><button type="button" class="kzc-dialog__close" aria-label="'+esc(t('Close'))+'">'+icon('x')+'</button></div><div class="kzc-field"><label class="kzc-label"></label><input class="kzc-input" required></div><div class="kzc-dialog__actions"><button value="" class="kzc-btn" formnovalidate>'+esc(t('Cancel'))+'</button><button class="kzc-btn kzc-btn--primary"></button></div></form>';
  dlg.querySelector('.kzc-dialog__title').textContent=title;
  dlg.querySelector('.kzc-label').textContent=label;
  const inp=dlg.querySelector('input'),ok=dlg.querySelectorAll('button')[2];
  ok.textContent=okLabel;ok.value='ok';
  dlg.querySelector('.kzc-dialog__close').addEventListener('click',()=>dlg.close(''));
  dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();dlg.close('');}});
  dlg.addEventListener('close',()=>{res(dlg.returnValue==='ok'?inp.value:null);dlg.remove();});
  document.body.appendChild(dlg);dlg.showModal();inp.focus();
});}
async function confirmItem(it,b){const seq=VIEW_SEQ;if(b)b.disabled=true;const r=await post('/portal/api/requests/'+it.id+'/items/'+it.itemId+'/confirm');if(!r.success){reportError(r.message||t('Error'));if(b)b.disabled=false;return;}ok(t('Done.'));if(seq===VIEW_SEQ)viewStart();}
function uploadForItem(it,b){
  // re-render the to-do view only if the user is still on it — an upload
  // finishing after a view switch must never clobber the newer view.
  const seq=VIEW_SEQ;
  // attached to the document — a detached input can lose its change event
  const inp=document.createElement('input');inp.type='file';inp.style.display='none';
  document.body.appendChild(inp);
  const done=()=>{inp.remove();};
  inp.onchange=async()=>{
    const file=inp.files&&inp.files[0];
    if(!file){done();return;}
    if(b)b.disabled=true;
    const fd=new FormData();fd.append('file',file);fd.append('reqId',it.id);fd.append('reqItemId',it.itemId);
    status(t('Uploading…'));
    const r=await sendUpload(ORG,fd);
    if(!r.success){reportError(r.message||t('Error'));if(b)b.disabled=false;done();return;}
    ok(t('Uploaded. Thank you!'));done();if(seq===VIEW_SEQ)viewStart();
  };
  inp.addEventListener('cancel',done);
  inp.click();
}
async function approvalFlow(id,decision,b){
  const seq=VIEW_SEQ;
  status('');
  if(decision==='reject'){
    const reason=await ask(t('Reject'),t('Why are you rejecting? (short reason)'),t('Reject'));
    if(!reason){status(t('Cancelled — a reason is required.'));return;}
    if(b)b.disabled=true;
    const r=await post('/portal/api/approvals/'+id+'/decide',{decision:'reject',reason});
    if(!r.success){reportError(r.message||t('Error'));if(b)b.disabled=false;return;}
    ok(t('Rejected.'));if(seq===VIEW_SEQ)viewStart();return;
  }
  // approve: request code first, then confirm with it
  if(b)b.disabled=true;
  const s=await post('/portal/api/approvals/'+id+'/start');
  if(!s.success){reportError(s.message||t('Failed to request the code'));if(b)b.disabled=false;return;}
  const code=await ask(t('Confirm approval'),t('We sent you a confirmation code by e-mail. Enter the code:'),t('Confirm'));
  if(!code){status(t('Cancelled.'));if(b)b.disabled=false;return;}
  const cname=await ask(t('Confirm approval'),t('To approve, type your full name:'),t('Approve'));
  if(!cname||cname.trim().length<2){status(t('Cancelled.'));if(b)b.disabled=false;return;}
  const r=await post('/portal/api/approvals/'+id+'/decide',{decision:'approve',code:code.trim(),confirmName:cname.trim()});
  if(!r.success){reportError(r.message||t('Invalid code'));if(b)b.disabled=false;return;}
  ok(t('Approved. Thank you!'));
  if(seq===VIEW_SEQ)viewStart();
}
async function viewForm(id){
  const seq=++VIEW_SEQ;
  const r=await api('/portal/api/forms/'+id);
  if(seq!==VIEW_SEQ)return; // superseded — never paint over a newer view
  if(!r.success){reportError(r.message||t('Form not found.'));return;}
  const f=r.data.form;
  el.innerHTML='<h1>'+esc(t('Form'))+'</h1><div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div>';
  const c=card('clipboard-check',f.name||t('Form'),f.state==='submitted'?t('Submitted — read only.'):t('Your answers save automatically.'));
  const locked=f.state==='submitted';
  const fieldEls={};
  f.fields.forEach(fd=>{
    const ans=(f.answers||[]).find(a=>a.key===fd.key);
    const multi=fd.type==='multi_choice';
    const w=h(multi?'<fieldset class="kzc-field"><legend class="kzc-label"></legend></fieldset>':'<div class="kzc-field"><label class="kzc-label"></label></div>').firstElementChild;
    (multi?w.querySelector('legend'):w.querySelector('label')).textContent=fd.label+(fd.required?' *':'');
    const errEl=h('<p class="kzc-field-error" hidden></p>').firstElementChild;
    const setErr=msg=>{
      errEl.textContent=msg||'';errEl.hidden=!msg;
      w.querySelectorAll('input,select,textarea').forEach(x=>{if(msg)x.setAttribute('aria-invalid','true');else x.removeAttribute('aria-invalid');});
    };
    let read;
    if(multi){
      // checkbox group — the wire format is a comma-joined list of options
      // (schema validation keeps ',' out of option labels so it never breaks)
      const chosen=new Set(ans&&ans.value?ans.value.split(',').map(x=>x.trim()).filter(Boolean):[]);
      const grp=h('<div class="kzc-checkgroup" role="group"></div>').firstElementChild;
      (fd.options||[]).forEach(o=>{
        const lb=h('<label class="kzc-check"></label>').firstElementChild;
        const cb=document.createElement('input');cb.type='checkbox';cb.value=o;cb.checked=chosen.has(o);cb.disabled=locked;
        cb.onchange=()=>save();
        lb.appendChild(cb);lb.appendChild(document.createTextNode(' '+o));
        grp.appendChild(lb);
      });
      read=()=>[...grp.querySelectorAll('input:checked')].map(x=>x.value).join(',');
      w.appendChild(grp);
    }else if(fd.type==='yes_no'||fd.type==='single_choice'){
      const input=document.createElement('select');input.className='kzc-input';
      input.appendChild(new Option('—',''));
      (fd.type==='yes_no'?[[t('Yes'),'yes'],[t('No'),'no']]:(fd.options||[]).map(o=>[o,o])).forEach(([l,v])=>input.appendChild(new Option(l,v)));
      input.value=ans?ans.value:'';
      input.disabled=locked;input.onchange=()=>save();
      input.id='kzc-f-'+fd.key;w.querySelector('label').setAttribute('for',input.id);
      read=()=>input.value;
      w.appendChild(input);
    }else{
      const input=document.createElement(fd.type==='long_text'?'textarea':'input');
      input.className='kzc-input';if(fd.type==='long_text')input.rows=4;
      if(fd.type==='date')input.type='date';
      if(fd.type==='number'){input.type='number';if(fd.min!=null)input.min=fd.min;if(fd.max!=null)input.max=fd.max;}
      input.value=ans?ans.value:'';
      input.disabled=locked;input.onchange=()=>save();
      input.id='kzc-f-'+fd.key;w.querySelector('label').setAttribute('for',input.id);
      read=()=>input.value;
      w.appendChild(input);
    }
    if(fd.required&&!multi)w.querySelector('input,select,textarea').setAttribute('aria-required','true');
    w.appendChild(errEl);
    fieldEls[fd.key]=setErr;
    /* Per-field autosave: the CAS revision lives here, not in the load-time
     * answer object — a second edit must send the revision from the LAST save,
     * not the stale one (false CONFLICT). Saves serialize per field: a change
     * mid-flight sets `pending` and replays once the in-flight write lands. */
    let rev=ans?ans.revision:0,saving=false,pending=false;
    async function save(){
      if(locked)return;
      if(saving){pending=true;return;}
      saving=true;pending=false;
      const rr=await put('/portal/api/forms/'+id+'/answers',{field:fd.key,value:read(),revision:rev});
      saving=false;
      if(rr.success&&rr.data){
        rev=typeof rr.data.revision==='number'?rr.data.revision:rev+1;
        setErr('');status(t('Saved.'));
      }else if(rr.error==='CONFLICT'){
        if(rr.data&&typeof rr.data.revision==='number')rev=rr.data.revision;
        setErr(t('Changed in the meantime — please reload.'));status(t('Changed in the meantime — please reload.'));
      }else{
        const code=rr.fields&&rr.fields[fd.key];
        setErr(code==='required'?t('Required'):(rr.message||t('Error')));status(rr.message||t('Error'));
      }
      if(pending)save();
    }
    c.body.appendChild(w);
  });
  if(!locked){
    const act=h('<div class="kzc-actions"></div>').firstElementChild;
    act.appendChild(btn(t('Submit'),async()=>{
      const rr=await post('/portal/api/forms/'+id+'/submit');
      if(rr.success){status(t('Submitted. Thank you!'));route('start');return;}
      // per-field map (VALIDATION_FAILED) → mark each offender, don't just toast
      const fields=rr.fields||{};
      Object.keys(fields).forEach(k=>{if(fieldEls[k])fieldEls[k](fields[k]==='required'?t('Required'):t('Please check this field.'));});
      const bad=document.querySelector('.kzc-field [aria-invalid]');
      if(bad)bad.focus();
      status(rr.message||t('Please check required fields'));
    }));
    act.querySelector('button').setAttribute('data-kzc-action','submit');
    c.body.appendChild(act);
  }
  const back=btn(t('Back'),()=>route('start'),true);back.setAttribute('data-kzc-action','back');back.insertAdjacentHTML('afterbegin',icon('arrow-left'));
  c.actions.appendChild(back);
  el.appendChild(c.card);
}

/* ── Chat ── */
let LAST=0;
async function viewChat(){
  VIEW_SEQ++;LAST=0;
  const gen=++POLL_GEN,org=ORG;
  el.innerHTML='<h1>'+esc(t('Chat'))+'</h1><div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div>';
  const orgRow=ORGS.find(o=>o.id===org);
  /* Same shell as the staff thread: a card with a header (who you are
     talking to + why it is live) containing the canvas and composer. */
  const c=card('chat',(orgRow&&orgRow.name)||t('Chat'),t('Your conversation with the office — new replies appear automatically.'));
  c.card.classList.add('kzc-card--chat');
  c.body.appendChild(h('<div id="kzc-msgs" class="kzc-msgs"></div>'));
  c.body.appendChild(h('<form id="kzc-cf" class="kzc-composer"><label class="kzc-sr-only" for="kzc-cm">'+esc(t('Write a message…'))+'</label><textarea id="kzc-cm" class="kzc-textarea" rows="4" maxlength="4000" required autocomplete="off" placeholder="'+esc(t('Write a message…'))+'"></textarea><button class="kzc-btn kzc-btn--primary">'+esc(t('Send'))+'</button></form>'));
  el.appendChild(c.card);
  /* textarea: Enter sends, Shift+Enter = newline, IME Enter must not send. */
  document.getElementById('kzc-cm').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.target.form.requestSubmit();}});
  const rtChip=h('<p id="kzc-replyto" class="kzc-replyto" hidden></p>').firstElementChild;
  c.body.appendChild(rtChip);
  if(SHARE_DOC){rtChip.hidden=false;rtChip.textContent=t('Attachment')+': '+SHARE_DOC.name;}
  document.getElementById('kzc-cf').addEventListener('submit',async e=>{
    e.preventDefault();
    const inp=document.getElementById('kzc-cm'),body=inp.value.trim();
    if(!body)return;
    inp.value='';
    const payload={body,clientUuid:crypto.randomUUID()};
    if(REPLY_TO)payload.replyToId=REPLY_TO.id;
    if(SHARE_DOC)payload.fileRef=SHARE_DOC.fileId;
    REPLY_TO=null;SHARE_DOC=null;rtChip.hidden=true;
    const r=await post('/portal/api/orgs/'+org+'/messages',payload);
    // trigger the pending poll early on the SAME chain — never fork a second
    if(r.success){if(POLL){clearTimeout(POLL);POLL=null;}pullMessages(gen);}else status(r.message||t('Error'));
  });
  await pullMessages(gen);
}
async function pullMessages(gen){
  const org=ORG;
  if(!org||gen!==POLL_GEN)return;
  if(POLL_BUSY===gen){POLL_WANT=true;return;} // same chain already in flight — coalesce
  POLL_BUSY=gen;
  const r=await api('/portal/api/orgs/'+org+'/messages?after='+LAST).catch(()=>({success:false}));
  if(POLL_BUSY===gen)POLL_BUSY=0;
  if(POLL_WANT){POLL_WANT=false;pullMessages(POLL_GEN);return;} // one fresh pull under current gen/org
  const box=document.getElementById('kzc-msgs');
  if(!box||org!==ORG||gen!==POLL_GEN)return; // view/org switched mid-flight — drop, stop chain
  if(r.success&&r.data){
    r.data.messages.forEach(m=>{
      if(m.id<=LAST)return; // already painted — belt dedupe vs overlapping fetches
      LAST=m.id;
      const es=box.querySelector('.kzc-empty');
      if(es)es.remove();
      const row=h('<div class="kzc-msg'+(m.mine?' kzc-msg--mine':'')+(m.kind==='system'?' kzc-msg--system':'')+'"><div class="kzc-msg__quote" hidden></div><div class="kzc-msg__body"></div><div class="kzc-msg__meta"></div></div>');
      if(m.reply_to){const q=row.querySelector('.kzc-msg__quote');q.hidden=false;q.textContent=(m.reply_to.authorKind==='staff'?t('Your provider'):t('You'))+': '+(m.reply_to.preview||'');}
      const bb=row.querySelector('.kzc-msg__body');
      if(m.bodyHtml){bb.innerHTML=m.bodyHtml;/* TW-07: server-rendered whitelist only */}else{bb.textContent=m.body||'';}
      bb.querySelectorAll('.kzc-task-chip').forEach(chip=>{
        chip.style.cursor='pointer';chip.title=t('Show task');
        chip.onclick=async()=>{const tid=+chip.dataset.taskId;if(!tid)return;const tr=await api('/portal/api/orgs/'+org+'/tasks/'+tid).catch(()=>({success:false}));if(tr.success&&tr.data&&tr.data.task){chip.textContent=tr.data.task.title+' · '+tr.data.task.status;}/* invisible task → literal token stays (TW-08 no-oracle degrade) */};
      });
      if(m.uploadId||m.fileId){const a=h('<a class="kzc-msg__attach" href="#"></a>').firstElementChild;a.textContent=t('Attachment');a.onclick=ev=>{ev.preventDefault();open('/portal/api/orgs/'+org+'/chat/files/'+m.id,'_blank');};bb.appendChild(a);}
      const rb=btn(t('Reply'),()=>{REPLY_TO={id:m.id,preview:(m.body||'').slice(0,80)};const chip=document.getElementById('kzc-replyto');if(chip){chip.hidden=false;chip.textContent=t('Reply to')+': '+REPLY_TO.preview;}const ta=document.getElementById('kzc-cm');if(ta)ta.focus();},true);
      rb.classList.add('kzc-msg__reply');
      row.querySelector('.kzc-msg__meta').appendChild(rb);
      box.appendChild(row);
      row.querySelector('.kzc-msg__meta').prepend(document.createTextNode((m.mine?t('You'):(m.kind==='staff'?t('Your provider'):(m.kind==='system'?'':(m.authorName||m.author))))+' · '+new Date(m.createdAt).toLocaleString()+' '));
    });
    if(r.data.messages.length){box.scrollTop=box.scrollHeight;post('/portal/api/orgs/'+org+'/read',{lastReadId:LAST});}
    if(!box.children.length)box.appendChild(empty('chat',t('No messages yet'),t('Your message lands directly with the office.')));
    POLL=setTimeout(()=>{POLL=null;pullMessages(gen);},r.data.pollAfterMs||15000);
  }else{POLL=setTimeout(()=>{POLL=null;pullMessages(gen);},30000);}
}

/* ── Documents ── */
const fmtSize=v=>(Docs?Docs.fmtSize(v):Math.ceil(v/1024)+' KB');
const fmtWhen=iso=>{const d=iso?new Date(iso):null;return d&&!isNaN(d)?d.toLocaleString():'';};
/* Indeterminate progress row inside the upload card — visible feedback
   while fetch is in flight; the aria label carries it to screen readers. */
function uploadProgressRow(name,size){
  const row=h('<div class="kzc-file"><span class="kzc-well kzc-well--neutral" aria-hidden="true">'+icon('upload')+'</span><span class="kzc-file__text"><span class="kzc-file__name"></span><span class="kzc-file__meta kzc-muted"></span></span><span class="kzc-progress" role="progressbar"></span></div>').firstElementChild;
  row.querySelector('.kzc-file__name').textContent=name;
  row.querySelector('.kzc-file__meta').textContent=fmtSize(size)+' · '+t('Uploading…');
  row.querySelector('.kzc-progress').setAttribute('aria-label',t('Uploading…'));
  return row;
}
function sentRow(u){
  const m=Docs?Docs.uploadRowModel(u,{t,when:fmtWhen(u.createdAt)}):{name:u.fileName||'',meta:'',stateVariant:'',stateLabel:''};
  const d=h('<div class="kzc-file kzc-file--static"><span class="kzc-well kzc-well--neutral" aria-hidden="true">'+icon('file-check')+'</span><span class="kzc-file__text"><span class="kzc-file__name"></span><span class="kzc-file__meta kzc-muted"></span></span><span class="kzc-file__badge"></span></div>').firstElementChild;
  d.querySelector('.kzc-file__name').textContent=m.name;
  d.querySelector('.kzc-file__meta').textContent=m.meta;
  d.querySelector('.kzc-file__badge').appendChild(h(badge(m.stateVariant,m.stateLabel)));
  return d;
}
function paintSent(box,r){
  if(!box)return;
  box.innerHTML='';
  if(!r.success){box.appendChild(callout('danger',t('Error'),(r&&r.message)||t('Error')));return;}
  const ups=(r.data&&r.data.uploads)||[];
  if(!ups.length){box.appendChild(empty('file-check',t('Nothing sent yet'),t('Files you send appear here with their state.')));return;}
  ups.forEach(u=>box.appendChild(sentRow(u)));
}
/* Shared-file row: a download link, not a static row — these nodes live in
   the org's Dokumente share, unlike Eingang uploads. */
function fileLink(org,f){
  const wrap=h('<div class="kzc-filerow"><a class="kzc-file"><span class="kzc-well kzc-well--neutral" aria-hidden="true">'+icon('file')+'</span><span class="kzc-file__name"></span><span class="kzc-file__size"></span><span class="kzc-file__chev" aria-hidden="true">'+icon('download')+'</span></a></div>').firstElementChild;
  const a=wrap.firstElementChild;
  a.href=base+'/portal/api/orgs/'+org+'/files/'+f.id+'/download';
  a.querySelector('.kzc-file__name').textContent=f.name;
  a.querySelector('.kzc-file__size').textContent=fmtSize(f.size);
  // TW-08: share this document into the chat thread (rides sendMessage.fileRef)
  const sh=btn(t('Share in chat'),()=>{SHARE_DOC={fileId:f.id,name:f.name};route('chat');},true);
  sh.classList.add('kzc-filerow__share');
  wrap.appendChild(sh);
  return wrap;
}
let SHARE_DOC=null; // pending org-doc share — consumed by the chat composer
/* "Show N more" row under a list: one quiet button, count in the label.
   Focus stays on the button (it survives until the list is exhausted) and
   the live region announces "Showing X of Y" — the reveal is never silent. */
function moreRow(id){
  const d=document.createElement('div');
  d.className='kzc-more';
  d.id=id;
  return d;
}
async function viewDocs(){
  const seq=++VIEW_SEQ,org=ORG;
  el.innerHTML='<h1>'+esc(t('Documents'))+'</h1><div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div>';
  const uc=card('upload',t('Upload a file'),t('Files you send land in the office inbox right away.'));
  const up=btn(t('Choose file'),null);up.insertAdjacentHTML('afterbegin',icon('upload'));up.id='kzc-up';
  uc.body.appendChild(up);
  uc.body.appendChild(h('<div id="kzc-up-inflight"></div>'));
  el.appendChild(uc.card);
  const sc=card('file-check',t('Sent to the office'),t('Everything that reached the office — newest first.'));
  sc.body.appendChild(h('<div id="kzc-sent"></div>'));
  sc.body.appendChild(moreRow('kzc-sent-more'));
  el.appendChild(sc.card);
  const fc=card('file',t('Shared with you'),null);
  fc.body.appendChild(h('<nav id="kzc-crumbs" class="kzc-crumbs" aria-label="'+esc(t('Folders'))+'" hidden></nav>'));
  fc.body.appendChild(h('<div id="kzc-files"></div>'));
  fc.body.appendChild(moreRow('kzc-files-more'));
  el.appendChild(fc.card);
  /* Sent-ledger pager state. The server pages via a keyset cursor
     (?before=<last id>) so a new upload landing mid-scroll can never skip
     or duplicate a row the way an OFFSET would. */
  let sentShown=0,sentTotal=0,sentLast=0;
  const paintSentMore=()=>{
    const mb=document.getElementById('kzc-sent-more');
    if(!mb)return;
    mb.innerHTML='';
    const n=Docs?Docs.nextPageCount(sentTotal,sentShown):0;
    if(n<1)return;
    const b=btn(t('Show %s more',[n]),null,true);b.classList.add('kzc-btn--block');
    b.onclick=async()=>{
      b.disabled=true;
      const r=await api('/portal/api/orgs/'+org+'/uploads?before='+sentLast);
      if(seq!==VIEW_SEQ)return; // view switched mid-flight — this button is gone anyway
      b.disabled=false;
      if(!r.success){reportError((r&&r.message)||t('Error'));return;}
      const ups=(r.data&&r.data.uploads)||[];
      const box=document.getElementById('kzc-sent');
      ups.forEach(u=>box&&box.appendChild(sentRow(u)));
      sentShown+=ups.length;
      if(ups.length)sentLast=ups[ups.length-1].id;
      if(r.data&&typeof r.data.total==='number')sentTotal=r.data.total;
      paintSentMore();
      status(t('Showing %s of %s',[sentShown,sentTotal]));
    };
    mb.appendChild(b);
  };
  const sentSync=(r)=>{
    paintSent(document.getElementById('kzc-sent'),r);
    const ups=(r.data&&r.data.uploads)||[];
    sentShown=ups.length;
    sentLast=ups.length?ups[ups.length-1].id:0;
    sentTotal=(r.data&&typeof r.data.total==='number')?r.data.total:ups.length;
    paintSentMore();
  };
  const refreshSent=async()=>{
    const r=await api('/portal/api/orgs/'+org+'/uploads');
    if(seq!==VIEW_SEQ)return; // view switched mid-flight — drop the paint
    sentSync(r);
  };
  /* Shared list pager: the whole (small, sorted) payload is already in
     memory — paging is a slice, no second request needed. */
  let filesShown=0;
  const paintFilesMore=(files)=>{
    const mb=document.getElementById('kzc-files-more');
    if(!mb)return;
    mb.innerHTML='';
    const n=Docs?Docs.nextPageCount(files.length,filesShown):0;
    if(n<1)return;
    const b=btn(t('Show %s more',[n]),null,true);b.classList.add('kzc-btn--block');
    b.onclick=()=>{
      const box=document.getElementById('kzc-files');
      const page=Docs?Docs.pageSlice(files,filesShown):files.slice(filesShown);
      page.forEach(f=>box&&box.appendChild(fileLink(org,f)));
      filesShown+=page.length;
      paintFilesMore(files);
      status(t('Showing %s of %s',[filesShown,files.length]));
    };
    mb.appendChild(b);
  };
  /* Folder drill-down (FM-04): one request per level, path from the
     server's own payload — never client-concatenated. A superseded
     request (user tapped a folder while another load is in flight)
     drops its paint via docsSeq, same discipline as VIEW_SEQ. */
  let docsSeq=0;
  const paintCrumbs=(path)=>{
    const nav=document.getElementById('kzc-crumbs');
    if(!nav)return;
    nav.innerHTML='';
    const parts=Docs?Docs.crumbs(path):[];
    nav.hidden=parts.length===0; // breadcrumb bar: empty at root — not a picker silent-state
    if(!parts.length)return;
    const home=document.createElement('button');
    home.type='button';home.className='kzc-crumb';home.textContent=t('Documents');
    home.onclick=()=>loadDocs('');
    nav.appendChild(home);
    parts.forEach((c,i)=>{
      nav.appendChild(h('<span class="kzc-crumb__sep" aria-hidden="true">'+icon('chevron-right')+'</span>'));
      if(i===parts.length-1){
        const cur=document.createElement('span');
        cur.className='kzc-crumb kzc-crumb--current';cur.textContent=c.name;
        cur.setAttribute('aria-current','page');
        nav.appendChild(cur);
      }else{
        const b=document.createElement('button');
        b.type='button';b.className='kzc-crumb';b.textContent=c.name;
        b.onclick=()=>loadDocs(c.path);
        nav.appendChild(b);
      }
    });
  };
  const folderRow=(f)=>{
    const b=h('<button type="button" class="kzc-file kzc-file--folder"><span class="kzc-well kzc-well--neutral" aria-hidden="true">'+icon('folder')+'</span><span class="kzc-file__name"></span><span class="kzc-file__chev" aria-hidden="true">'+icon('chevron-right')+'</span></button>').firstElementChild;
    b.querySelector('.kzc-file__name').textContent=f.name;
    b.onclick=()=>loadDocs(f.path);
    return b;
  };
  const loadDocs=async(p)=>{
    const my=++docsSeq;
    const r=await api('/portal/api/orgs/'+org+'/documents'+(p?'?path='+encodeURIComponent(p):''));
    if(my!==docsSeq||seq!==VIEW_SEQ)return; // superseded — drop the paint
    const box=document.getElementById('kzc-files');
    if(!r.success){if(box)box.innerHTML='';box&&box.appendChild(callout('danger',t('Error'),(r&&r.message)||t('Error')));return;}
    const path=(r.data&&typeof r.data.path==='string')?r.data.path:(p||'');
    paintCrumbs(path);
    if(!box)return;
    box.innerHTML='';
    const folders=(r.data&&r.data.folders)||[];
    const files=(r.data&&r.data.files)||[];
    folders.forEach(f=>box.appendChild(folderRow(f)));
    if(!folders.length&&!files.length){
      box.appendChild(empty('file',t('Nothing shared yet'),path?t('This folder is empty.'):t('No documents have been shared with you yet.')));
      filesShown=0;
      paintFilesMore(files);
      return;
    }
    const first=Docs?Docs.pageSlice(files,0):files;
    first.forEach(f=>box.appendChild(fileLink(org,f)));
    filesShown=first.length;
    paintFilesMore(files);
  };
  up.onclick=()=>{
    const inp=document.createElement('input');inp.type='file';inp.style.display='none';
    document.body.appendChild(inp);
    const inflight=document.getElementById('kzc-up-inflight');
    const done=()=>{inp.remove();};
    inp.onchange=async()=>{
      const file=inp.files&&inp.files[0];
      if(!file){done();return;}
      up.disabled=true;
      if(inflight)inflight.appendChild(uploadProgressRow(file.name,file.size));
      const fd=new FormData();fd.append('file',file);
      status(t('Uploading…'));
      const r=await sendUpload(org,fd);
      done();
      if(inflight)inflight.innerHTML='';
      up.disabled=false;
      if(!r.success){reportError(r.message||t('Error'));return;}
      ok((r.data&&r.data.duplicate)?t('Sent again — the office already has this file.'):t('Uploaded. Thank you!'));
      /* Refresh just the sent list — a full viewDocs() re-render would
         clobber whatever view the user moved to during the upload, and
         would also steal focus back to the documents h1. */
      if(seq===VIEW_SEQ)refreshSent();
    };
    inp.addEventListener('cancel',done);
    inp.click();
  };
  const [ur]=await Promise.all([
    api('/portal/api/orgs/'+org+'/uploads'),
    loadDocs(''),
  ]);
  if(seq!==VIEW_SEQ)return; // superseded — never paint stale
  sentSync(ur);
}

/* ── Tasks (own section; used to live under More) ── */
/* Office progress, not the client's homework: rows stay read-only, grouped
   by the board's column order, and the only action offered is the chat. */
function taskRow(it){
  const row=h('<div class="kzc-task"><span class="kzc-task__title"></span></div>').firstElementChild;
  row.querySelector('.kzc-task__title').textContent=it.title;
  if(it.note){const n=document.createElement('p');n.className='kzc-task__note kzc-muted';n.textContent=it.note;row.appendChild(n);}
  const meta=h('<div class="kzc-task__meta"></div>').firstElementChild;
  if(it.priority==='high'||it.priority==='urgent')meta.appendChild(h(badge(it.priority==='urgent'?'danger':'warning',t(it.priority.charAt(0).toUpperCase()+it.priority.slice(1)))));
  if(it.doneAt){
    meta.appendChild(h(badge('success',t('Done')+' · '+it.doneAt)));
  }else if(it.dueDate){
    const overdue=it.dueDate<window.KanzleiCheckDates.todayIsoDate();
    meta.appendChild(h(badge(overdue?'danger':'',(overdue?t('Overdue')+' · ':'')+it.dueDate)));
  }
  if(it.assigneeName){const w=h('<span class="kzc-muted"></span>').firstElementChild;w.textContent=t('Handled by')+' '+it.assigneeName;meta.appendChild(w);}
  if(meta.children.length)row.appendChild(meta);
  return row;
}
async function viewTasks(){
  const seq=++VIEW_SEQ,org=ORG;
  el.innerHTML='<div class="kzc-pagehead"><h1>'+esc(t('Tasks'))+'</h1></div><p class="kzc-lead">'+esc(t('What the office is working on for you — for your information.'))+'</p><div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div><div id="kzc-tasklist"></div>';
  /* the one honest action, top right of the page: questions go to chat */
  const hint=h('<p class="kzc-task__hint kzc-muted"></p>').firstElementChild;
  hint.appendChild(document.createTextNode(t('Questions about a task?')+' '));
  const chatLink=document.createElement('a');
  chatLink.href='#';chatLink.textContent=t('Message us');
  chatLink.onclick=e=>{e.preventDefault();route('chat');};
  hint.appendChild(chatLink);
  el.querySelector('.kzc-pagehead').appendChild(hint);
  const list=document.getElementById('kzc-tasklist');
  const r=await api('/portal/api/orgs/'+org+'/tasks');
  if(seq!==VIEW_SEQ||org!==ORG||!list.isConnected)return;
  if(!r.success){list.appendChild(callout('danger',t('Error'),(r&&r.message)||t('Error')));return;}
  const tasks=(r.data&&r.data.tasks)||[];
  if(!tasks.length){list.appendChild(empty('check-circle',t('No tasks'),t('When the office shares progress on your file, it shows up here.')));return;}
  const order=(r.data&&r.data.boardOrder)||[];
  const groups={};const seen=[];
  tasks.forEach(it=>{if(!groups[it.statusKey]){groups[it.statusKey]=[];seen.push(it.statusKey);}groups[it.statusKey].push(it);});
  order.filter(k=>groups[k]).concat(seen.filter(k=>order.indexOf(k)<0)).forEach(k=>{
    const sec=document.createElement('div');
    sec.className='kzc-tasksec';
    const head=document.createElement('h2');
    head.className='kzc-taskgroup';
    head.textContent=groups[k][0].statusLabel;
    sec.appendChild(head);
    groups[k].forEach(it=>sec.appendChild(taskRow(it)));
    list.appendChild(sec);
  });
}

/* ── Settings: mail-in, invoices, notifications, devices, sign-out ── */
async function viewSettings(){
  const seq=++VIEW_SEQ,org=ORG;
  el.innerHTML='<h1>'+esc(t('Settings'))+'</h1><div id="kzc-live" role="status" aria-live="polite" class="kzc-status"></div>';
  const [d,ir,nr]=await Promise.all([
    api('/portal/api/devices'),
    api('/portal/api/orgs/'+org+'/intake'),
    api('/portal/api/orgs/'+org+'/invoices').catch(()=>({success:false})),
  ]);
  if(seq!==VIEW_SEQ||org!==ORG)return; // superseded — never paint stale
  if(ir.success&&ir.data&&ir.data.address){
    const ic=card('mail',t('Send documents by e-mail'),t('Attachments to this address land in your inbox for review:'));
    const code=h('<a class="kzc-mono kzc-link"></a>').firstElementChild;
    code.textContent=ir.data.address;
    code.href='mailto:'+ir.data.address;
    ic.body.appendChild(code);
    el.appendChild(ic.card);
  }
  const orgRow=ORGS.find(o=>o.id===org);
  if(orgRow&&orgRow.bookingUrl){
    const bk=h('<a class="kzc-card kzc-book kzc-linkcard" target="_blank" rel="noopener">'+well('info','calendar')+'<span class="kzc-linkcard__label"></span><span class="kzc-sr-only">'+esc(t('(opens in a new tab)'))+'</span><span class="kzc-file__chev" aria-hidden="true">'+icon('chevron-right')+'</span></a>').firstElementChild;
    bk.href=orgRow.bookingUrl;bk.querySelector('.kzc-linkcard__label').textContent=t('Book an appointment');
    el.appendChild(bk);
  }
  if(nr.success&&nr.data&&nr.data.invoices&&nr.data.invoices.length){
    const vc=card('file',t('Invoices'),null);
    nr.data.invoices.forEach(i=>{
      const row=h('<div class="kzc-kvrow"><span></span><b></b></div>').firstElementChild;
      row.querySelector('span').textContent=i.ref||('#'+i.id);
      if(i.overdue)row.querySelector('span').prepend(h(badge('danger',t('Overdue'))));
      row.querySelector('b').textContent=stateLabel(i.status);
      vc.body.appendChild(row);
    });
    el.appendChild(vc.card);
  }
  const nc=card('bell',t('E-mail notifications'),null);
  nc.body.appendChild(h('<label class="kzc-check"><input type="checkbox" id="kzc-notify"> '+esc(t('Notify me by e-mail when something new arrives'))+'</label>'));
  el.appendChild(nc.card);
  const nq=await api('/portal/api/orgs/'+org+'/notify');
  if(seq!==VIEW_SEQ||org!==ORG)return; // superseded — never paint stale
  const notifyBox=document.getElementById('kzc-notify');
  if(!notifyBox)return;
  if(nq.success&&nq.data)notifyBox.checked=!!nq.data.mailsEnabled;
  notifyBox.onchange=async e=>{await put('/portal/api/orgs/'+org+'/notify',{mailsEnabled:e.target.checked});ok(t('Saved.'));};
  const dc=card('device',t('My devices'),t('Devices linked to your sign-in — remove any you no longer use.'));
  const devs=(d.data&&d.data.devices)||[];
  if(!devs.length){dc.body.appendChild(empty('device',t('No devices'),t('No devices connected.')));}
  devs.forEach(dv=>{
    const row=h('<div class="kzc-dev"><span class="kzc-dev__label"></span><span class="kzc-actions"></span></div>').firstElementChild;
    row.querySelector('.kzc-dev__label').textContent=dv.name+(dv.platform?' ('+((PLATFORM_LABEL[dv.platform]||(()=>dv.platform))())+')':'');
    row.querySelector('.kzc-actions').appendChild(btn(t('Remove'),async()=>{const rr=await fetch(base+'/portal/api/devices/'+dv.id,{method:'DELETE',headers:{'X-KZC-CSRF':CSRF||CSRF||ck('kzc_csrf')}});if(rr.ok||rr.status===204)viewSettings();},true));
    dc.body.appendChild(row);
  });
  el.appendChild(dc.card);
  const oc=card('logout',t('Account'),null);
  const oact=h('<div class="kzc-actions"></div>').firstElementChild;
  oact.appendChild(btn(t('Sign out'),async()=>{await post('/portal/api/auth/logout');location.href=base+'/portal/login';},true));
  oc.body.appendChild(oact);
  el.appendChild(oc.card);
}
document.querySelectorAll('.kzc-nav__link[data-view]').forEach(it=>it.addEventListener('click',()=>route(it.dataset.view)));

/* Phone drawer. Desktop leaves the sidebar in the page. Decisions live in portal-nav.js. */
let portalNavState={open:false,desktop:false};
let closePortalNav=function(){};
function initPortalNav(){
  const nav=document.getElementById('kzc-portal-nav');
  const toggle=document.getElementById('kzc-portal-nav-toggle');
  if(!nav||!toggle||!Nav)return;
  const mq=window.matchMedia('(min-width: 1024px)');
  const openLabel=toggle.getAttribute('data-aria-label-open')||t('Toggle navigation menu');
  const closeLabel=toggle.getAttribute('data-aria-label-close')||t('Close navigation menu');
  let trap=null;
  const focusable=()=>Array.prototype.slice.call(nav.querySelectorAll('button:not([disabled])'));
  function apply(next){
    portalNavState={open:next.open,desktop:next.desktop};
    nav.classList.toggle('kzc-nav--open', next.open);
    if(next.inert)nav.setAttribute('inert','');
    else nav.removeAttribute('inert');
    toggle.setAttribute('aria-expanded', next.open?'true':'false');
    toggle.setAttribute('aria-label', next.open?closeLabel:openLabel);
    document.body.classList.toggle('kzc-portal-nav-open', next.open);
    if(trap){document.removeEventListener('keydown', trap);trap=null;}
    if(next.open&&!next.desktop){
      trap=function(ev){
        if(ev.key!=='Tab')return;
        const items=focusable();
        if(!items.length)return;
        const first=items[0], last=items[items.length-1];
        if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus();}
        else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus();}
      };
      document.addEventListener('keydown', trap);
    }
    if(next.focus==='nav'){const first=focusable()[0];if(first)first.focus();}
    else if(next.focus==='toggle')toggle.focus();
  }
  closePortalNav=function(){apply(Nav.nextNavState(portalNavState,{type:'close'}));};
  toggle.addEventListener('click',function(ev){
    ev.stopPropagation();
    apply(Nav.nextNavState(portalNavState,{type:'toggle'}));
  });
  document.addEventListener('keydown',function(ev){
    if(ev.key==='Escape')apply(Nav.nextNavState(portalNavState,{type:'escape'}));
  });
  document.addEventListener('click',function(ev){
    if(!portalNavState.open||portalNavState.desktop)return;
    if(nav.contains(ev.target)||toggle.contains(ev.target))return;
    apply(Nav.nextNavState(portalNavState,{type:'outside'}));
  });
  function onViewport(){
    apply(Nav.nextNavState(portalNavState,{type:'viewport',desktop:mq.matches}));
  }
  if(typeof mq.addEventListener==='function')mq.addEventListener('change', onViewport);
  else if(typeof mq.addListener==='function')mq.addListener(onViewport);
  portalNavState.desktop=mq.matches;
  onViewport();
}
initPortalNav();
init();
})();
