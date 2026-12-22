// Fictional cases only. Keep operational history separate from source review.
export const cases = {
  'PA-2401': ['Noverafin', 'Verify prior therapy dates', 'Which dated record supports actual treatment duration?'],
  'PA-2402': ['Serevanta', 'Confirm renewal evidence', 'Which dated follow-up documents the change from baseline?'],
  'PA-2403': ['Taluvin', 'Reconcile denial evidence', 'Which document addresses the reason in the prior determination?']
};
export const owners = ['Access specialist','Clinical reviewer','Appeals lead'];
export const actions = {
  draft: ['Start follow-up','waiting'],
  waiting: ['Record reply','review'],
  review: ['Resolve follow-up','resolved'],
  resolved: ['Reopen','draft']
};
const reasons = ['Missing information','Conflicting records','Wrong document','Deadline at risk'];
const hours = [1,4,24,48,72];
const key = 'evidence.synthetic.followups.v1';
export function next(current,event,now=Date.now()){
  const t=current || {phase:'draft',owner:owners[0],due:null,history:[]};
  let {phase,owner,due}=t;
  let note=event;
  if(owners.includes(event) && phase!=='resolved') owner=event;
  else if(hours.includes(event) && phase!=='resolved'){
    due=now+3600000*event;
    note='Due '+new Date(due).toISOString();
  } else if(reasons.includes(event) && ['review','waiting'].includes(phase)){
    phase='waiting';
    if(event==='Deadline at risk') owner=owners[2];
    note='Follow up again • '+event;
  } else if(event===actions[phase][0]){
    if(phase==='draft' && !(due>now)) throw Error('Choose a future follow-up time first.');
    phase=actions[phase][1];
    if(['resolved','draft'].includes(phase)) due=null;
  } else throw Error('Invalid or duplicate action');
  return {phase,owner,due,history:[...t.history,{at:now,note,owner}]};
}
export function priority(t,now=Date.now()){
  return t.phase==='resolved'?4:!t.due?3:t.due<=now?0:t.due-now<=86400000?1:2;
}
export function restore(raw){
  const src=JSON.parse(raw||'{}'), data={};
  for(const id of Object.keys(cases)){
    const t=src[id];
    if(!t)continue;
    if(!Object.hasOwn(actions,t.phase)||!owners.includes(t.owner)||!Array.isArray(t.history)||
      !(t.due===null||Number.isFinite(t.due))||!t.history.every(h=>Number.isFinite(h.at)&&owners.includes(h.owner)&&typeof h.note==='string'))throw Error('Invalid saved history');
    data[id]=t;
  }
  return data;
}
if(typeof document!=='undefined') mount();
function mount(){
  let data={}, volatile=false, selected='', filter='All',open=false;
  try{data=restore(localStorage.getItem(key))}catch{volatile=true}
  const host=document.createElement('div'), root=host.attachShadow({mode:'open'});
  const date=n=>new Date(n).toLocaleString();
  const focusKey=(el,key)=>{el.dataset.focusKey=key;return el};
  function change(id,event){
    try{data[id]=next(data[id],event)}catch(e){root.querySelector('output').textContent=e.message;return}
    if(!volatile)try{localStorage.setItem(key,JSON.stringify(data))}catch{volatile=true}
    filter='All'; render();
  }
  function render(){
    const focused=root.activeElement?.dataset.focusKey;
    const restoreFocus=()=>{if(focused){const target=[...root.querySelectorAll('[data-focus-key]')].find(el=>el.dataset.focusKey===focused&&!el.disabled)||root.querySelector('[data-focus-key=toggle]');target?.focus({preventScroll:true})}};
    root.innerHTML=`<style>
    :host{display:block;margin:18px 0;font:14px/1.55 system-ui;color:#173b3b}
    *,*::before,*::after{box-sizing:border-box}section{min-width:0;border:1px solid #c9d9d6;border-radius:14px;background:#fff;padding:16px}
    button,select{cursor:pointer;color:inherit;font:inherit;border:1px solid #c3d4d1;background:white;border-radius:8px;padding:8px 12px}
    button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #12635c;outline-offset:3px}
    button:disabled{opacity:.55;cursor:not-allowed}
    button:hover,button[aria-pressed=true]{background:#e0f4ed}
    .bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}
    strong{font-size:17px;margin-right:auto} small{font-size:13px;color:#45625e}
    .primary{color:white;background:#12635c}.primary:hover{background:#084b48}
    .row{width:100%;min-width:0;overflow-wrap:anywhere;display:flex;justify-content:space-between;text-align:left;gap:8px;flex-wrap:wrap;margin:6px 0}
    output,.late{color:#a4381c}article{border-top:1px solid #dde6e3;margin-top:16px;padding-top:14px}
    ol{padding-left:20px;max-height:190px;overflow:auto;overflow-wrap:anywhere}p{margin:8px 0}
    @media(max-width:480px){section{padding:12px}button,select{min-height:44px;max-width:100%}.row{align-items:flex-start}.row span{width:100%}.primary{flex:1 0 100%}}
    </style><section><div class="bar"><strong>Follow-up desk</strong></div><small></small><output role="status"></output></section>`;
    const box=root.querySelector('section');
    function add(parent,tag,text,cls=''){
      const el=document.createElement(tag);el.textContent=text;el.className=cls;parent.append(el);return el;
    }
    function btn(parent,label,fn,cls=''){const el=add(parent,'button',label,cls);el.onclick=fn;return el}
    function options(parent,label,values,cb){
      const sel=focusKey(add(parent,'select',''),'select-'+label);sel.setAttribute('aria-label',label);
      add(sel,'option',label);for(const val of values)add(sel,'option',val);
      sel.onchange=()=>{if(sel.selectedIndex)cb(values[sel.selectedIndex-1])};
    }
    const records=Object.keys(cases).map(id=>({id,...(data[id]||{owner:owners[0],phase:'draft',history:[],due:null})}))
      .sort((a,b)=>priority(a)-priority(b)||a.due-b.due);
    const late=records.filter(t=>priority(t)===0).length;
    const toggle=focusKey(btn(box.firstChild,open?'Hide follow-ups':'View follow-ups',()=>{open=!open;render()}),'toggle');
    toggle.setAttribute('aria-expanded',String(open));
    box.querySelector('small').textContent=late+' overdue · '+records.filter(t=>t.phase==='waiting').length+' waiting · '+records.filter(t=>t.phase==='review').length+' replies to review · Synthetic only · '+(volatile?'Temporary session. Local history unavailable.':'Follow-ups saved in this browser only.');
    if(!open){restoreFocus();return;}
    const nav=add(box,'div','','bar');
    for(const f of ['All','Overdue','Waiting','Review','Resolved'])focusKey(btn(nav,f,()=>{filter=f;selected='';render()}),'filter-'+f).setAttribute('aria-pressed',String(f===filter));
    const visible=records.filter(t=>filter==='All'||(filter==='Overdue'?priority(t)===0:t.phase===filter.toLowerCase()));
    if(!visible.length)add(box,'p','No follow-ups in this view.');
    for(const t of visible){
      const row=focusKey(btn(box,'',()=>{selected=t.id;render()},'row'),'case-'+t.id);
      row.setAttribute('aria-pressed',String(t.id===selected));
      add(row,'span',t.id+' · '+cases[t.id][0]+' · '+t.owner);
      add(row,'span',t.phase+' · '+(t.due?['Overdue','Due soon','Due'][priority(t)]+' '+date(t.due):t.phase==='resolved'?'Closed task':'No due time'),priority(t)===0?'late':'');
    }
    const t=visible.find(r=>r.id===selected);if(!t){restoreFocus();return;}
    const id=t.id, act=e=>change(id,e), panel=add(box,'article','');
    add(panel,'strong',cases[id][1]);add(panel,'p',cases[id][2]);
    add(panel,'small','Practice task only. Verify replies in the case below. These actions do not send messages, modify source findings or establish coverage.');
    const bar=add(panel,'div','','bar');
    panel.append(box.querySelector('output'));
    if(t.phase!=='resolved'){
      options(bar,'Assign to',owners,act);
      options(bar,'Due in',hours.map(n=>n+' h'),v=>act(parseInt(v,10)));
    }
    if(['review','waiting'].includes(t.phase))options(bar,'Follow up again',reasons,act);
    const label=actions[t.phase][0];
    const primary=focusKey(btn(bar,label,()=>act(label),'primary'),'primary');
    if(t.phase==='review'){
      const confirm=add(panel,'label',' I reviewed the reply and it addresses this task.');
      const check=document.createElement('input');check.type='checkbox';focusKey(check,'confirm');confirm.prepend(check);
      primary.disabled=true;check.onchange=()=>{primary.disabled=!check.checked};
    }
    focusKey(btn(bar,'Open case',()=>{
      const target=[...document.querySelectorAll('.case-open,.mobile-row')].find(b=>b.getClientRects().length&&b.textContent.toUpperCase().includes(id));
      if(target)target.click();else root.querySelector('output').textContent=' Case hidden or still loading. Clear the work queue search and select All cases, then retry.';
    }),'open-case');
    if(t.history.length){
      const list=add(panel,'ol','');
      for(const h of [...t.history].reverse())add(list,'li',date(h.at)+' · '+h.owner+' · '+h.note);
    }
    restoreFocus();
  }
  const attach=()=>{const head=document.querySelector('.queue-head');if(head&&head.nextElementSibling!==host)head.after(host)};
  render();attach();new MutationObserver(attach).observe(document.getElementById('root'),{childList:true,subtree:true});
  setInterval(()=>{if(host.isConnected&&!root.activeElement&&!root.querySelector("input:checked"))render()},60000);
}
