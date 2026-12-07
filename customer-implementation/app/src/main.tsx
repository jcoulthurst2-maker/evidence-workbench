import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {ColumnDef,flexRender,getCoreRowModel,getSortedRowModel,useReactTable,SortingState} from '@tanstack/react-table';
import * as Tabs from '@radix-ui/react-tabs';
import {Panel,PanelGroup,PanelResizeHandle} from 'react-resizable-panels';
import {Activity,ArrowLeft,ArrowRight,ArrowUpDown,Check,ChevronDown,ChevronLeft,ChevronRight,CircleAlert,ClipboardList,Download,FileText,FolderOpen,ListFilter,Minus,Plus,Search,SquareArrowOutUpRight,Upload,X} from 'lucide-react';
import type {Source,Passage} from './domain.ts';
import {parsePdf,renderPdf,warmPdfDecoder} from './pdf.ts';
import {inspectCase,applyCaseAction,recordSourceChange} from './portfolio-engine.ts';
import {authorizations,authorizationFor,authorizationRouting,authorizationRouteScope,routingLabel,documentationRequest,paintAssertion,sourceRole} from './authorization-profile.ts';
import {read,write,readRoute,commitRoute,readExportSnapshot} from './review-cache.ts';
import {previewRoute,sameRouting,teamOptions,type RouteView,type RoutePreview,type RouteEnvelope} from './operational-routing.ts';
import {routeNames} from './review-routing.ts';
import {tick,elapsed} from './timing.ts';
import './workbench.css';
import './authorization-workspace.css';
import './experience-edition.css';
const caseSpecs=authorizations.map(r=>r.spec);
const dateDisplays=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'});
type Spec=(typeof caseSpecs)[number];
type Actions=ReturnType<typeof applyCaseAction>;
type Result=ReturnType<typeof inspectCase>;
type Finding=Result['findings'][number];
type State={sources:readonly Source[];files:readonly Source[];actions:Actions;revision:number};
const initialActions=[] as unknown as Actions;
const show=(x:unknown)=>x===null||x===undefined?'Not established':typeof x==='boolean'?(x?'Yes':'No'):String(x);
const statusOf=(f:Finding)=>f.kind==='manual-review'?'Manual review':f.status==='supported'?(f.requirement==='met'?'Supported':'Requirement gap'):({contradicted:'Discrepancy',missing:'Missing evidence',conflict:'Source conflict',ambiguous:'Ambiguous',unsupported:'Unsupported'})[f.status]??f.status;
const guidance=(f:Finding)=>f.kind==='manual-review'?'The cited record does not establish this finding. Reserve the determination for a specialist.':f.status==='conflict'?'Ask the document owner to reconcile the cited passages. Keep this finding open.'
 :f.status==='ambiguous'?'Ask the document owner for an unambiguous entry. Do not infer a value.'
 :f.status==='missing'?'Request the original record documenting '+f.label.toLowerCase()+'.'
 :f.status==='unsupported'?'Request a readable source that explicitly documents '+f.label.toLowerCase()+'.'
 :f.status==='supported'&&f.requirement!=='met'?'The documented value does not meet this fictional requirement. Keep it open.'
 :f.status==='supported'?(f.id==='lab'?'The source reports filing only. No signature or laboratory result was validated.':'The documented value meets this fictional requirement.')
 :'Compare the documented value with the imported assertion before recording the source-supported correction.';
const correctionReady=(f:Finding)=>f.status==='contradicted'&&f.documented!=null&&f.evidence.length>0;
const ranked=(fs:readonly Finding[])=>[...fs].sort((a,b)=>(correctionReady(a)?0:!good(a)?1:2)-(correctionReady(b)?0:!good(b)?1:2));
const unit=(f:Finding,x:unknown)=>typeof x==='number'&&f.kind==='duration-days'?x+' days':show(x);
type ViewState={selected:string;doc:string;page:number;zoom:number;highlight:Passage|null;query:string;hit:number;mobile:string;screen:string;reason:string;revision:number};
const good=(f:Finding)=>f.status==='supported'&&f.requirement==='met';
const pretty=(x:string)=>x[0]?.toUpperCase()+x.slice(1);
function Pill({ok,children}:{ok:boolean,children:ReactNode}){return <span className={'pill '+(ok?'positive':'attention')}><i/>{children}</span>}
const downloads=(name:string,s:BlobPart,mime:string)=>{const u=URL.createObjectURL(new Blob([s],{type:mime})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);};
const IconButton=({label,children,onClick,disabled=false}:{label:string,children:ReactNode,onClick:()=>void,disabled?:boolean})=><button type="button" className="icon" aria-label={label} title={label} onClick={onClick} disabled={disabled}>{children}</button>;
type WorklistRow={spec:Spec;id:string;title:string;context:string;review:Result['review']['status'];prepared:number;docs:number;findings:number;complete:number;open:number};
type WorklistActions={openCase:(spec:Spec)=>void};
// TanStack renders a cell callback as a React component. Keep its identity
// stable while independently prepared cases arrive; otherwise mounted rows
// lose their keyboard focus even when their data and keys are unchanged.
const worklistColumns:ColumnDef<WorklistRow>[]=[{accessorKey:'title',header:'Review case',cell:({row,table})=><button className="case-open" onClick={()=>(table.options.meta as WorklistActions).openCase(row.original.spec)}><strong>{row.original.title}</strong><small>{row.original.id.toUpperCase()} · {row.original.context}</small></button>},{accessorKey:'open',header:'Status',cell:({row,table})=><div className="queue-disposition"><Pill ok={!row.original.open}>{row.original.open?row.original.open+' open':'Checks passed'}</Pill><small>{row.original.review==='recorded-open'?'Review recorded':row.original.review==='stale'?'Review needs refresh':row.original.prepared?row.original.prepared+' correction(s) ready':'Not yet reviewed'}</small></div>},{accessorKey:'complete',header:'Documentation',cell:({row,table})=><span>{row.original.complete}/{row.original.findings} documented</span>},{accessorKey:'docs',header:'Sources',cell:({getValue})=><span className="inline"><FileText size={15}/>{String(getValue())}</span>},{id:'next',header:'',enableSorting:false,cell:({row,table})=><button className="icon open-cell" aria-label={'Open '+row.original.title} onClick={()=>(table.options.meta as WorklistActions).openCase(row.original.spec)}><ArrowRight size={17}/></button>}];
function routeEnvelope(spec:Spec):RouteEnvelope{return {scope:authorizationRouteScope(spec),baseline:authorizationRouting(spec)};}
function App(){
 const [narrow,setNarrow]=useState(()=>matchMedia('(max-width: 900px)').matches);
 useEffect(()=>{const m=matchMedia('(max-width: 900px)');const switchMode=()=>setNarrow(m.matches);m.addEventListener('change',switchMode);return()=>m.removeEventListener('change',switchMode);},[]);
 const [all,setAll]=useState<Record<string,State>>({}),[id,setId]=useState(''),[selected,setSelected]=useState(''),[doc,setDoc]=useState(''),[page,setPage]=useState(1),[zoom,setZoom]=useState(100),[highlight,setHighlight]=useState<Passage|null>(null),[rendered,setRendered]=useState(''),[renderError,setRenderError]=useState(''),[query,setQuery]=useState(''),[hit,setHit]=useState(0),[workQuery,setWorkQuery]=useState(''),[onlyOpen,setOnlyOpen]=useState(false),[sorting,setSorting]=useState<SortingState>([]);
 const [remaining,setRemaining]=useState<number>(caseSpecs.length),[unavailable,setUnavailable]=useState(0),[retry,setRetry]=useState(0);
 const [mobile,setMobile]=useState('document'),[reason,setReason]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const corrections=useRef<Record<string,{revision:number;reason:string}>>({});
 const [screen,setScreen]=useState('findings'),[note,setNote]=useState('');
 const canvas=useRef<HTMLCanvasElement>(null),file=useRef<HTMLInputElement>(null),lock=useRef(false),views=useRef<Record<string,ViewState>>({}),stage=useRef<HTMLDivElement>(null);
 const spec=caseSpecs.find(c=>c.id===id), state=id?all[id]:undefined;
 const registration=spec&&authorizationFor(spec), metadata=registration?.metadata;
 const env=spec&&routeEnvelope(spec);
 const [localRoute,setLocalRoute]=useState<RouteView|null>(null),[routeReadError,setRouteReadError]=useState('');
 const [editingRoute,setEditingRoute]=useState(false),[draftRoute,setDraftRoute]=useState<RoutePreview|null>(null);
 const [editRole,setEditRole]=useState<typeof routeNames[number]>('Treating team'),[editTeam,setEditTeam]=useState<typeof teamOptions[number]>(teamOptions[0]);
 const routing=routeReadError?({status:'hold',reason:routeReadError} as const):localRoute?.active??env?.baseline;
 const inspections=useMemo(()=>Object.fromEntries(caseSpecs.flatMap(s=>all[s.id]?[[s.id,inspectCase(s,all[s.id].sources,all[s.id].actions)]]:[])) as Record<string,Result>,[all]);
 const report=id?inspections[id]:undefined, finding=report?.findings.find(f=>f.id===selected);
 const documentTab=useRef<HTMLButtonElement>(null);
 const queueSearch=useRef<HTMLInputElement>(null);
 const reviewReason=useRef<HTMLTextAreaElement>(null),workHeading=useRef<HTMLHeadingElement>(null);
 const [focusIntent,setFocusIntent]=useState<'review'|'source'|'work'|null>(null);
 useLayoutEffect(()=>{
  if(!focusIntent||!id)return;
  const target=focusIntent==='review'?reviewReason.current:focusIntent==='source'?stage.current:workHeading.current;
  target?.focus({preventScroll:true});
  target?.scrollIntoView({block:'nearest',inline:'nearest'});
  setFocusIntent(null);
 },[focusIntent,id]);
 const returnToQueue=useRef(false);
 useLayoutEffect(()=>{
  if(id||!returnToQueue.current)return;
  returnToQueue.current=false;
  queueSearch.current?.focus({preventScroll:true});
 },[id]);
 const source=state?.sources.find(s=>s.id===doc);
 const key=source?source.id+':'+source.sha256+':'+page:'';
 const matches=useMemo(()=>query.trim()?(source?.passages??[]).filter(p=>p.text.toLowerCase().includes(query.trim().toLowerCase())):[],[source,query]);
 // Report a case as ready only after every base and saved source passed real
 // intake. Prepare cases independently; unrelated PDFs cannot block the queue.
 useEffect(()=>{let mounted=true;const ctl=new AbortController();setRemaining(caseSpecs.length);setUnavailable(0);warmPdfDecoder();
  async function prepare(s:Spec){
   const started=tick();
   try{
    const cache=read<Actions>(s.id);
    // Attach rejection handling immediately while PDFs are loading.
    const cached=cache.then(value=>({value}),error=>({error}));
    const collection=s.documents.filter(d=>!d.optional);
    const base=await Promise.all(collection.map(async d=>{
     const network=tick(), fetchController=new AbortController();
     const stop=()=>fetchController.abort();let bytes:Uint8Array;
     const deadline=setTimeout(stop,27000);ctl.signal.addEventListener('abort',stop,{once:true});if(ctl.signal.aborted)stop();
     try{
      const r=await fetch(import.meta.env.BASE_URL+d.url,{signal:fetchController.signal});
      if(!r.ok)throw Error('Source unavailable: '+d.name);
      bytes=new Uint8Array(await r.arrayBuffer());
     }catch(err){if(fetchController.signal.aborted&&!ctl.signal.aborted)throw Error('Timed out retrieving '+d.name+'. Retry preparation.');throw err;}
     finally{clearTimeout(deadline);ctl.signal.removeEventListener('abort',stop);}
     elapsed('sample fetch',network);
     return parsePdf(d.id,d.name,bytes);
    }));
    const stored=await cached;if('error' in stored)throw stored.error;
    const data=stored.value,supplements:Source[]=[];
    for(const f of data?.documents??[]){
     const d=await parsePdf(f.id,f.name,f.bytes);
     if(d.sha256!==f.sha256)throw Error('Saved document fingerprint mismatch.');
     supplements.push(d);
    }
    const prepared=inspectCase(s,[...base,...supplements],data?.actions??initialActions);
    if(prepared.issues.length)throw Error(prepared.issues[0]);
    if(mounted){elapsed('case preparation',started);setAll(all=>all[s.id]?all:{...all,[s.id]:{sources:[...base,...supplements],files:supplements,actions:data?.actions??initialActions,revision:data?.revision??0}});}
   }catch(error){
    if(mounted){setUnavailable(n=>n+1);setError(s.title+' could not open. '+(error instanceof Error?error.message:'Try preparing the worklist again.'));}
   }finally{if(mounted)setRemaining(n=>n-1);}
  }
  // Prepare the flagship first. Other cases share the one decoder only after
  // its first interactive row is ready; an unavailable flagship does not block them.
  void prepare(caseSpecs[0]).then(()=>{if(mounted)void Promise.all(caseSpecs.slice(1).map(prepare));});
  return()=>{mounted=false;ctl.abort();};
 },[retry]);
 useEffect(()=>{if(!source||!key||!canvas.current)return;let active=true;setRenderError('');setRendered('');const target=canvas.current,temp=document.createElement('canvas');renderPdf(source,page,temp).then(()=>{if(active){target.width=temp.width;target.height=temp.height;target.getContext('2d')!.drawImage(temp,0,0);setRendered(key);}}).catch(e=>{if(active)setRenderError(String(e));});return()=>{active=false;};},[source,page,key,narrow]);
 useEffect(()=>{if(rendered!==key||!highlight||!stage.current)return;const el=stage.current;const marker=el.querySelector<HTMLElement>('.pdf-mark');if(marker){const box=marker.getBoundingClientRect(),clip=el.getBoundingClientRect();if(box.top<clip.top+8||box.bottom>clip.bottom-10)el.scrollTop=Math.max(0,el.scrollTop+box.top-clip.top-28);}},[key,rendered,highlight,zoom,narrow]);
 function leaveCase(){
  if(busy)return;
  if(id&&state)views.current[id]={selected,doc,page,zoom,highlight,query,hit,mobile,screen,reason,revision:state.revision};
  setFocusIntent(null);returnToQueue.current=true;
  setId('');setNotice('');setError('');
 }
 function openCase(s:Spec){
  void act(async()=>{
   const seed=all[s.id];if(!seed)return;
   const cached=await read<Actions>(s.id);
   let active=seed;
   if((cached?.revision??0)!==seed.revision){
    const stableIds=new Set(s.documents.filter(d=>!d.optional).map(d=>d.id));
    const base=seed.sources.filter(src=>stableIds.has(src.id));
    const files:Source[]=[];
    for(const f of cached?.documents??[]){const src=await parsePdf(f.id,f.name,f.bytes);if(src.sha256!==f.sha256)throw Error('Saved document fingerprint mismatch.');files.push(src);}
    active={sources:[...base,...files],files,actions:cached?.actions??initialActions,revision:cached?.revision??0};
    const validation=inspectCase(s,active.sources,active.actions);if(validation.issues.length)throw Error(validation.issues[0]);
    setAll(all=>({...all,[s.id]:active}));
   }
   let applied:RouteView|null=null, problem='';
   try{applied=await readRoute(routeEnvelope(s));}catch(e){problem=e instanceof Error?e.message:'Unable to read local routing.';}
   setLocalRoute(applied);setRouteReadError(problem);setEditingRoute(false);setDraftRoute(null);
   setId(s.id);setError('');setNotice('');setZoom(100);setMobile('document');setScreen('findings');setNote('');
   const candidate=inspectCase(s,active.sources,active.actions);
   const saved=views.current[s.id];
   const selectedFinding=saved&&candidate.findings.find(f=>f.id===saved.selected);
   const restoredSource=saved&&active.sources.find(src=>src.id===saved.doc);
   if(saved&&selectedFinding&&restoredSource&&saved.revision===active.revision){
    setSelected(saved.selected);setDoc(saved.doc);setPage(Math.min(saved.page,restoredSource.pages));setZoom(saved.zoom);
    setHighlight(saved.highlight);setQuery(saved.query);setHit(saved.hit);setMobile(saved.mobile);setScreen(saved.screen);setReason(saved.reason);
   }else{
    const first=ranked(candidate.findings)[0];if(first)choose(first,active,s.id);
   }
  });
 }
 function updateReason(value:string){setReason(value);if(finding&&state)corrections.current[id+'/'+finding.id]={revision:state.revision,reason:value};}
 function choose(f:Finding,active=state,caseId=id){setSelected(f.id);const draft=corrections.current[caseId+'/'+f.id];setReason(draft&&draft.revision===active?.revision?draft.reason:'');setQuery('');setHit(0);
  const e=f.evidence[0];if(e)locate(e,true);else{setHighlight(null);setDoc((caseId===id&&active?.sources.some(s=>s.id===doc))?doc:(active?.sources[0]?.id??''));setPage(1);setMobile('document');}
 }
 function locate(e:Finding['evidence'][number],fromChoice=false){setDoc(e.sourceId);setPage(e.page);setHighlight({page:e.page,index:e.index,text:e.excerpt,box:e.box});setMobile('document');if(narrow&&fromChoice&&mobile!=='document')requestAnimationFrame(()=>documentTab.current?.focus({preventScroll:true}));}
 function pageTo(n:number){setPage(n);setHighlight(null);}
 function searchAt(text:string,index=0){setQuery(text);setHit(index);const p=(source?.passages??[]).filter(p=>text.trim()&&p.text.toLowerCase().includes(text.toLowerCase().trim()))[index];if(p){setHighlight(p);setPage(p.page);}else setHighlight(null);}
 async function act(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError(e instanceof Error?e.message:String(e));}finally{lock.current=false;setBusy(false);}}
 async function commit(next:State){if(!state)throw Error('Open a case first');await write(id,state.revision,{revision:next.revision,actions:next.actions,documents:next.files.map(({id,name,bytes,sha256})=>({id,name,bytes,sha256}))});setAll(o=>({...o,[id]:next}));}
 function change(){void act(async()=>{if(!spec||!state||!report||!finding||!correctionReady(finding)||finding.documented==null||!reason.trim())return;
  const actions=applyCaseAction(spec,state.sources,state.actions,{type:'correct',findingId:finding.id,value:finding.documented,reason,expectedRevision:report.revision,expectedFingerprint:report.fingerprint});
  await commit({...state,actions,revision:state.revision+1});delete corrections.current[id+'/'+finding.id];setReason('');setNotice('Correction saved. The imported assertion is unchanged.');
 });}
 function finish(){void act(async()=>{if(!spec||!state||!report)return;
  const actions=applyCaseAction(spec,state.sources,state.actions,{type:'review-open',reason:'Specialist reviewed this revision; unresolved items remain open.',expectedRevision:report.revision,expectedFingerprint:report.fingerprint});
  await commit({...state,actions,revision:state.revision+1});setNotice('Review recorded. Open items are unchanged; nothing was submitted.');
 });}
 function addNote(){void act(async()=>{if(!spec||!state||!report)return;
  const actions=applyCaseAction(spec,state.sources,state.actions,{type:'note',reason:note,expectedRevision:report.revision,expectedFingerprint:report.fingerprint});
  await commit({...state,actions,revision:state.revision+1});setNote('');setNotice('Reviewer note recorded. No requirement was resolved.');});
 }
 function reviewRouting(){
  if(!env||!localRoute||!state)return;
  try{setDraftRoute(previewRoute(env,localRoute,{role:editRole,team:editTeam},state.revision));setError('');}
  catch(e){setDraftRoute(null);setError(e instanceof Error?e.message:'Could not prepare this routing change.');}
 }
 function confirmRouting(){void act(async()=>{
  if(!env||!draftRoute)return;
  const next=await commitRoute(env,draftRoute);
  setLocalRoute(next);setDraftRoute(null);setEditingRoute(false);
  setNotice('Local routing revision '+next.revision+' applied. Documentation requirements are unchanged; nothing was sent.');
 });}
 const selectedRequest=finding&&documentationRequest(finding,spec,routing);
 function useWork(view:'matrix'|'requests'|'history'){
  setScreen(view);if(narrow)setMobile('findings');setFocusIntent('work');
 }
 function highlightedSource(){
  if(!finding?.evidence.length)return;
  locate(finding.evidence[0]);setFocusIntent('source');
 }
 function nextReview(){
  if(finding&&correctionReady(finding)){
   if(narrow)setMobile('document');setFocusIntent('review');
  }else if(selectedRequest){useWork('requests');}
  else{useWork('history');}
 }
 const issues=report?.findings.filter(f=>!good(f)).length??0;
 const canRecord=!!report&&!report.issues.length&&!['recorded-open','reviewed'].includes(report.review.status);
 const rows=useMemo(()=>caseSpecs.flatMap(s=>{const p=inspections[s.id];if(!p)return[];const open=p.findings.filter(f=>!good(f)).length;return [{spec:s,id:s.id,title:s.title,context:s.description,review:p.review.status,prepared:p.findings.filter(correctionReady).length,docs:all[s.id].sources.length,findings:p.findings.length,complete:p.findings.filter(f=>f.documented!=null).length,open}]}).filter(r=>(!onlyOpen||r.open>0)&&(`${r.id} ${r.title} ${r.context}`).toLowerCase().includes(workQuery.toLowerCase())).sort((a,b)=>b.prepared-a.prepared||b.open-a.open),[all,inspections,onlyOpen,workQuery]);

 const table=useReactTable({data:rows,columns:worklistColumns,meta:{openCase},state:{sorting},onSortingChange:setSorting,autoResetAll:false,getRowId:row=>row.id,getCoreRowModel:getCoreRowModel(),getSortedRowModel:getSortedRowModel()});

 const sourceButtons=state?.sources.map(s=><button key={s.id} className={'source '+(s.id===doc?'active':'')} aria-pressed={s.id===doc} onClick={()=>{setDoc(s.id);setQuery('');pageTo(1);setMobile('document');}}><FileText size={15}/><span>{s.name}<small>{sourceRole(s,spec)??'unqualified'} · {s.pages} page{s.pages===1?'':'s'}</small></span></button>);
 const nav=report&&<div className="navigator">
  <div className="pa-nav" role="group" aria-label="Authorization workspace">
   {[['findings','Findings'],['summary','Summary'],['matrix','Requirements'],['requests','Requests'],['history','History']].map(([view,label])=><button key={view} type="button" aria-pressed={screen===view} onClick={()=>setScreen(view)}>{label}</button>)}
  </div>
  {narrow&&mobile!=='document'&&finding?.evidence.length? <button type="button" className="text-action source-return" onClick={highlightedSource}><FileText size={14}/> Return to highlighted source</button>:null}
  {screen==='findings'&&<>
   <div className="pane-title">Case findings <span>{report.findings.length}</span></div>
   {ranked(report.findings).map(f=><button className={'finding-link '+(selected===f.id?'active':'')} aria-pressed={selected===f.id} key={f.id} onClick={()=>choose(f)}>{good(f)?<Check size={16}/>:<CircleAlert size={16}/>}<span>{f.label}<small>{statusOf(f)}</small></span><ChevronRight size={14}/></button>)}
   <div className="pane-title">Source documents <span>{state?.sources.length}</span></div>
   {sourceButtons}{registration?.sample&&<a className="sample-link" href={import.meta.env.BASE_URL+(registration.sample.startsWith('worklist/')?registration.sample:'worklist/'+registration.sample)} download>{spec?.id==='pa-2401'?'Get fictional laboratory supplement':'Get fictional follow-up document'}</a>}<button className="text-action" disabled={busy} onClick={()=>file.current?.click()}><Upload size={15}/> Add synthetic PDF</button>
  </>}
  {screen==='summary'&&metadata&&<div className="pa-section"><h2>Authorization summary</h2><p>Preparation only. Fictional patient, product and policy.</p>
   <dl><dt>Case and patient alias</dt><dd>{spec?.id.toUpperCase()} · {metadata.alias}</dd><dt>Request</dt><dd>{metadata.request} · {metadata.received}</dd><dt>Requesting location</dt><dd>{metadata.author}</dd><dt>Policy</dt><dd>{metadata.policy} · fictional</dd></dl>
   {report.findings.filter(f=>f.kind!=='manual-review').map(f=><button className="pa-line" key={f.id} onClick={()=>choose(f)}><span>{f.label}</span><strong>{unit(f,f.documented)}</strong></button>)}
   <div className="pa-meta">Case identifiers and request metadata are fixture intake fields, not clinical facts. Click a documented value to see its source.</div>
  </div>}
  {screen==='matrix'&&<div className="pa-section"><h2 ref={workHeading} tabIndex={-1}>Requirements and evidence</h2><p>Each fictional criterion is evaluated separately from the imported claim. “Met” is not coverage or approval.</p>
   <table className="pa-matrix"><thead><tr><th scope="col">Criterion</th><th scope="col">Assessment</th></tr></thead><tbody>
   {report.findings.map(f=><tr key={f.id}><th scope="row"><button onClick={()=>choose(f)}>{f.requirementLabel}</button></th><td><Pill ok={f.requirement==='met'}>{f.kind==='manual-review'?'Manual':pretty(f.requirement)}</Pill><small>{f.documented==null?'No verified value':unit(f,f.documented)} · {f.evidence.length} citation{f.evidence.length===1?'':'s'}</small></td></tr>)}
   </tbody></table>
  </div>}
  {screen==='requests'&&<div className="pa-section"><h2 ref={workHeading} tabIndex={-1}>Missing information</h2><p>Use the draft for the responsible team. Nothing is sent from Evidence.</p>
   {routing&&<div className="pa-routing"><small>Documentation routing</small><strong>{routingLabel(routing)}</strong><p>{routing.status==='hold'?routing.reason:'Fictional protocol for this clinic. Does not change documentation requirements.'}</p></div>}
   {env&&localRoute?.active.status==='bound'&&<section className="route-editor" aria-label="Local routing settings">
    {!editingRoute?<button type="button" className="secondary" disabled={busy} onClick={()=>{setEditingRoute(true);setDraftRoute(null);}}>Edit routing</button>:<>
     <h3>Route an information request</h3><p>Changes apply only to this fictional case and policy. Specialist review stays manual.</p>
     <div className="route-fields"><label>Operational role<select value={editRole} disabled={busy} onChange={e=>{setEditRole(e.target.value as typeof editRole);setDraftRoute(null);}}>{routeNames.map(role=><option key={role}>{role}</option>)}</select></label>
      <label>New team<select value={editTeam} disabled={busy} onChange={e=>{setEditTeam(e.target.value as typeof editTeam);setDraftRoute(null);}}>{teamOptions.map(team=><option key={team}>{team}</option>)}</select></label></div>
     <div className="route-actions"><button type="button" className="secondary" disabled={busy} onClick={reviewRouting}>Preview change</button>
      <button type="button" className="text-action" disabled={busy} onClick={()=>{setEditingRoute(false);setDraftRoute(null);}}>Discard change</button></div>
     {draftRoute&&<div className="route-proof" role="status"><strong>Preview · not applied</strong><p>{draftRoute.role}: {draftRoute.previous??'Default role (no team)'} → {draftRoute.team}</p></div>}
     {draftRoute&&<button type="button" className="primary" disabled={busy} onClick={confirmRouting}>Confirm routing change</button>}
    </>}
    {localRoute.history.length>0&&<details><summary>Routing history</summary><ol>{[...localRoute.history].reverse().map(entry=><li key={entry.nonce}>r{entry.revision} · {entry.role}: {entry.previous??'Default role (no team)'} → {entry.team}</li>)}</ol></details>}
   </section>}
   <button className="secondary" onClick={()=>exportReport('requests')} disabled={busy}><Download size={16}/> Download missing-information request</button>
   {ranked(report.findings).flatMap(f=>{const r=documentationRequest(f,spec,routing);return r?[<section key={f.id} className="pa-request"><button className="pa-line" onClick={()=>choose(f)}><strong>{f.label}</strong><ChevronRight size={16}/></button><small>{r.owner}{r.team&&<> · {r.team}</>}</small><p>{r.request}</p></section>]:[]})}
  </div>}
  {screen==='history'&&<div className="pa-section"><h2 ref={workHeading} tabIndex={-1}>Review history</h2>
   <p>{report.review.status==='recorded-open'?'Reviewed with open items · not submitted':report.review.status==='stale'?'Prior review is stale after changes':'Review not yet recorded'}</p>
   {state?.actions.length?<ol className="pa-history">{[...state.actions].reverse().map(action=><li key={action.revision}><strong>{action.type==='correct'?'Source-supported correction':action.type==='review-open'?'Review with open items':action.type==='note'?'Reviewer note':'Source set changed'} · #{action.revision}</strong><small>{dateDisplays.format(new Date(action.at))}</small><p>{action.reason}</p>{action.type==='correct'&&<p>{show(action.previous)} → {show(action.value)}</p>}{action.type==='sources-changed'&&<p>Added: {action.addedSourceIds.map(x=>state.sources.find(s=>s.id===x)?.name??x).join(', ')||'None'}</p>}</li>)}</ol>:<p className="pa-meta">No reviewer actions recorded.</p>}
   <div className="review-form"><label>Case note<textarea maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label><button className="secondary" disabled={busy||note.trim().length<5} onClick={addNote}>Save reviewer note</button></div>
  </div>}
 </div>;
 const viewer=<div className="viewer"><div className="viewer-head"><div><span className="micro">SOURCE DOCUMENT</span><strong>{source?.name??'No selected source'}</strong></div><IconButton label="Add synthetic PDF" onClick={()=>file.current?.click()} disabled={busy}><Upload size={17}/></IconButton></div><div className="viewer-controls"><div className="mini-controls"><IconButton label="Previous page" disabled={page<=1} onClick={()=>pageTo(page-1)}><ChevronLeft size={16}/></IconButton><span>{page} / {source?.pages??0}</span><IconButton label="Next page" disabled={!source||page>=source.pages} onClick={()=>pageTo(page+1)}><ChevronRight size={16}/></IconButton></div><div className="mini-controls end"><IconButton label="Zoom out" disabled={zoom<=75} onClick={()=>setZoom(zoom-25)}><Minus size={16}/></IconButton><button className="zoom-text" onClick={()=>setZoom(100)} aria-label={`${zoom}% · Reset zoom`}>{zoom}%</button><IconButton label="Zoom in" disabled={zoom>=200} onClick={()=>setZoom(zoom+25)}><Plus size={16}/></IconButton></div></div><div className="source-search"><Search size={15}/><input aria-label="Search PDF text" placeholder="Search this PDF" value={query} onChange={e=>searchAt(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&matches.length)searchAt(query,(hit+1)%matches.length)}}/>{query&&<span role="status">{matches.length?`${hit+1}/${matches.length}`:'No matches'}</span>}{matches.length>1&&<IconButton label="Next text match" onClick={()=>searchAt(query,(hit+1)%matches.length)}><ChevronDown size={14}/></IconButton>}</div><div className="pdf-stage" ref={stage} tabIndex={0} role="region" aria-label="Original source preview">{renderError?<p role="alert">{renderError}</p>:source?<div className="paper" style={{width:zoom+'%'}}><canvas ref={canvas} aria-label={'Original PDF page '+page} style={{visibility:key===rendered?'visible':'hidden'}}/>{key!==rendered&&<span className="loading" role="status">Preparing the original page…</span>}{key===rendered&&highlight?.page===page&&<span className="pdf-mark" aria-hidden="true" style={{left:100*highlight.box[0]+'%',top:100*highlight.box[1]+'%',width:100*highlight.box[2]+'%',height:100*highlight.box[3]+'%'}}/>}</div>:<p>No source selected. Choose a case document or add a matching fictional PDF.</p>}</div>{highlight&&<div className="evidence-strip"><FileText size={14}/><span>{highlight.text}</span></div>}</div>;
 function revealContext(kind:'imported-summary'|'policy'){
  if(!registration||!state||!finding||!spec)return;
  const described=registration.documents.find(row=>row[2]===kind);
  const original=state.sources.find(s=>s.id===described?.[0]);
  const definition=spec.findings.find(f=>f.id===finding.id);
  if(!original||!definition)return;
  const value=kind==='policy'?definition.requirementLabel:'AI '+definition.label+': '+paintAssertion(definition);
  const passage=original.passages.find(p=>p.text===value);
  if(passage)locate({sourceId:original.id,sha256:original.sha256,page:passage.page,index:passage.index,box:passage.box,excerpt:passage.text});
 }
 function evidenceContext(){return <div className="pa-reference-actions"><button className="text-action" onClick={()=>revealContext('imported-summary')}><FileText size={14}/> Original AI summary</button><button className="text-action" onClick={()=>revealContext('policy')}><FileText size={14}/> Fictional policy</button></div>}
 const detail=finding&&<div className="detail"><span className="micro">SELECTED FINDING</span><h2>{finding.label}</h2><Pill ok={good(finding)}>{statusOf(finding)}</Pill><dl><div><dt>Imported assertion</dt><dd>{unit(finding,finding.original)}</dd></div><div><dt>{good(finding)||finding.status==='supported'?'Working value':'Working value (not verified)'}</dt><dd>{unit(finding,finding.current)}</dd></div><div><dt>Documented value</dt><dd>{unit(finding,finding.documented)}</dd></div><div><dt>Fictional requirement</dt><dd>{finding.requirementLabel}<small>{finding.requirement==='met'?'Met':finding.requirement==='unmet'?'Unmet':pretty(finding.requirement)}</small></dd></div></dl>{evidenceContext()}<h3>Linked evidence</h3>{finding.evidence.length?finding.evidence.map(e=><button key={e.sha256+':'+e.page+':'+e.index} className="excerpt" onClick={()=>locate(e)}><span><FileText size={14}/>{state?.sources.find(z=>z.id===e.sourceId)?.name} · p. {e.page}<SquareArrowOutUpRight size={13}/></span><q>{e.excerpt}</q></button>):<p className="empty">No qualifying passage. Request the original supporting record.</p>}<h3>Reviewer action</h3>{correctionReady(finding)?<div className="review-form"><label>Prepared source-supported correction <output aria-label="Source-supported value">{unit(finding,finding.documented)}</output></label><label>Review reason<textarea ref={reviewReason} value={reason} maxLength={1000} onChange={e=>updateReason(e.target.value)} placeholder="Why does the source support this value?"/></label><button className="primary" disabled={busy||reason.trim().length<5} onClick={change}>Save correction</button></div>:<p className="next-action">{guidance(finding)}</p>}{selectedRequest&&<div className="context-request"><strong>{selectedRequest.team??selectedRequest.owner}</strong><p>{selectedRequest.request}</p></div>}</div>;
 const prepared=finding&&<section className="prepared-finding" aria-label="Prepared finding">
  <div className="prepared-selector"><label htmlFor="finding-switch">Finding</label><select id="finding-switch" value={selected} onChange={e=>{const f=report?.findings.find(f=>f.id===e.target.value);if(f)choose(f);}}>{ranked(report?.findings??[]).map(f=><option value={f.id} key={f.id}>{f.label} · {statusOf(f)}</option>)}</select></div>
  <div className="fast-values"><div><small>Imported</small><strong>{unit(finding,finding.original)}</strong></div><div><small>Documented</small><strong>{unit(finding,finding.documented)}</strong></div><div><small>Fictional rule · {pretty(finding.requirement)}</small><strong>{finding.requirementLabel}</strong></div></div>
 </section>;
 const waypoint=finding&&<section className="case-waypoint" aria-label="Current review task">
  <div className="waypoint-context"><Pill ok={good(finding)}>{statusOf(finding)}</Pill><div><strong>{finding.label}</strong>
   <small>{correctionReady(finding)?'Check the original passage before saving a reason.':selectedRequest?'Documentation still needs attention. No finding is cleared here.':'Check review history and remaining open items.'}</small></div></div>
  <div className="waypoint-actions">
   <button type="button" className="primary" onClick={nextReview}>{correctionReady(finding)?'Review source and reason':selectedRequest?'Review missing information':'Review case status'}<ArrowRight aria-hidden="true" size={15}/></button>
   <button type="button" className="secondary waypoint-requirements" onClick={()=>useWork('matrix')}>Requirements and evidence</button>
   {correctionReady(finding)&&selectedRequest&&<button type="button" className="secondary waypoint-requests" onClick={()=>useWork('requests')}>Open requests</button>}
  </div>
 </section>;
 const mobileReview=finding&&<section className="inline-mobile-review" aria-labelledby="inline-review-title">
  <h2 id="inline-review-title">Reviewer action</h2>
  {(finding.evidence.length>1)&&<div className="mobile-citations">{finding.evidence.map(e=><button key={e.sha256+':'+e.page+':'+e.index} className="excerpt" onClick={()=>{locate(e);stage.current?.focus({preventScroll:false});}}><span><FileText size={14}/>{state?.sources.find(z=>z.id===e.sourceId)?.name} · p. {e.page}</span><q>{e.excerpt}</q></button>)}</div>}
  <p className="review-caption">{guidance(finding)}</p>
  {correctionReady(finding)&&<div className="review-form"><label>Review reason<textarea ref={reviewReason} value={reason} maxLength={1000} onChange={e=>updateReason(e.target.value)} placeholder="Why does the source support this value?"/></label><button className="primary" disabled={busy||reason.trim().length<5} onClick={change}>Save correction</button></div>}
  <p className="review-caption">{report?.review.status==='recorded-open'?'Review recorded. Unmet criteria remain open.':canRecord?issues?'Record the case review without clearing '+issues+' open requirement(s).':'Record an explicit review of this source revision.':'Record review separately from documentation readiness.'}</p>
  <button className="secondary" disabled={busy||!canRecord} onClick={finish}>Record review with open items</button>
  {selectedRequest&&<details className="context-request"><summary>What to request · {selectedRequest.team??selectedRequest.owner}</summary><p>{selectedRequest.request}</p></details>}
  <details className="supporting-records"><summary>Imported assertion and policy sources</summary>{evidenceContext()}<button className="text-action" onClick={()=>{const e=finding.evidence[0];if(e)locate(e);}} disabled={!finding.evidence.length}>Return to cited clinical evidence</button></details>
 </section>;
 function exportReport(kind:'packet'|'requests'='packet'){void act(async()=>{
  if(!spec||!report||!state||!env||!routing)return;
  const requireCurrentExport=async()=>{
   const snap=await readExportSnapshot(env);
   if(snap.caseRevision!==state.revision)throw Error('Another tab changed this review. Reopen before exporting.');
   if(!sameRouting(routing,snap.route.active))throw Error('Another tab changed this routing. Reopen the case before exporting.');
  };
  await requireCurrentExport();
  const {writeAuthorizationPdf}=await import('./authorization-packet.ts');
  const bytes=await writeAuthorizationPdf(kind,{spec,report,state},routing);
  await requireCurrentExport();
  downloads(id+(kind==='packet'?'-authorization-preparation.pdf':'-missing-information-request.pdf'),bytes.buffer as ArrayBuffer,'application/pdf');
  setNotice(kind==='packet'?'Authorization preparation packet downloaded. Not submitted.':'Draft missing-information request downloaded. Not sent.');
 });}
 return <div className={id?"app experience-case":"app experience-queue"}>
 <header className="app-header"><button className="brand" onClick={leaveCase} aria-label="Evidence case queue"><span className="mark"><Activity size={19}/></span><strong>Evidence</strong></button><span className="header-divider"/><span className="system-name">Prior Authorization Workbench</span><span className="sandbox">Staging · synthetic</span></header>
 {error&&<div className="toast error" role="alert">{error}<button className="icon" onClick={()=>setError('')} aria-label="Dismiss error"><X size={17}/></button></div>}{notice&&<div className="toast" role="status">{notice}<button className="icon" onClick={()=>setNotice('')} aria-label="Dismiss message"><X size={17}/></button></div>}
 {!id?<main className="queue-page" id="case-queue"><div className="queue-head"><span className="micro">MEDICATION ACCESS / OPERATIONS</span><h1>Authorization work queue</h1><p>Prepare the request, verify the supporting records, and hand off outstanding information. Synthetic training only.</p></div><div className="queue-tool"><label><Search size={16}/><input aria-label="Search cases" ref={queueSearch} placeholder="Search case, medication or ID" value={workQuery} onChange={e=>setWorkQuery(e.target.value)}/></label><button className="secondary" aria-pressed={onlyOpen} onClick={()=>setOnlyOpen(!onlyOpen)}><ListFilter size={15}/>{onlyOpen?'Open only':'All cases'}</button></div>{(remaining>0||unavailable>0)&&<div className="queue-state">
  {remaining>0?<p role="status">Preparing {remaining} {remaining===1?'case':'cases'}: checking PDFs and saved reviews.</p>:<><p role="status">{unavailable} {unavailable===1?'case needs':'cases need'} attention before review.</p><button className="secondary" onClick={()=>{setError('');setRetry(n=>n+1);}}>Retry preparation</button></>}
 </div>}{!rows.length?<p className="empty queue-empty">{remaining?'Prepared cases will appear as their sources become available.':Object.keys(all).length?'No cases match this view.':'No case is ready to review.'}</p>:<><table className="queue-table"><thead>{table.getHeaderGroups().map(h=><tr key={h.id}>{h.headers.map(c=><th key={c.id} scope="col" aria-sort={c.column.getIsSorted()==='asc'?'ascending':c.column.getIsSorted()==='desc'?'descending':undefined}>{c.column.getCanSort()?<button onClick={c.column.getToggleSortingHandler()}>{flexRender(c.column.columnDef.header,c.getContext())}<ArrowUpDown size={13}/></button>:flexRender(c.column.columnDef.header,c.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(r=><tr key={r.id}>{r.getVisibleCells().map(cell=><td key={cell.id}>{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}</tr>)}</tbody></table><div className="mobile-queue">{table.getRowModel().rows.map(({original:r})=><button className="mobile-row" key={r.id} onClick={()=>openCase(r.spec)}><span><small>{r.id} · {r.docs} sources</small><strong>{r.title}</strong><span>{r.complete}/{r.findings} documented{r.review==='recorded-open'?' · Review recorded':r.review==='stale'?' · Review needs refresh':r.prepared?' · '+r.prepared+' correction(s) ready':''}</span></span><Pill ok={!r.open}>{r.open?r.open+' open':'Checks passed'}</Pill><ChevronRight size={17}/></button>)}</div></>}</main>:spec&&report&&state&&<>
 <div className="case-header"><button className="icon" aria-label="Back to cases" onClick={leaveCase}><ArrowLeft size={19}/></button><div className="case-title"><span>{spec.id}</span><h1>{spec.title}</h1></div><div className="case-state"><Pill ok={!issues}>{issues?issues+' open':'Checks passed'}</Pill><span>{report.review.status==='recorded-open'?'Review recorded':report.review.status==='stale'?'Review needs refresh':report.findings.length+' findings'}</span></div><button className="secondary export-desktop" disabled={busy} onClick={()=>exportReport()}><Download size={16}/> Preparation packet</button></div>
 {narrow&&prepared}
 {(!narrow||mobile==='document')&&waypoint}
 <input ref={file} hidden type="file" accept="application/pdf,.pdf" aria-label="Synthetic PDF" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(!f)return;void act(async()=>{if(state.sources.length>=10)throw Error('This synthetic case supports up to ten source documents.');const bytes=new Uint8Array(await f.arrayBuffer());if(state.sources.reduce((n,s)=>n+s.bytes.length,bytes.length)>24*1024*1024)throw Error('The case exceeds 24 MB of PDFs.');const s=await parsePdf(crypto.randomUUID(),f.name,bytes);if(state.sources.some(x=>x.sha256===s.sha256))throw Error('This source PDF is already present.');const sources=[...state.sources,s];const actions=recordSourceChange(spec,state.sources,sources,state.actions,'A new synthetic source document was received.');await commit({...state,sources,actions,files:[...state.files,s],revision:state.revision+1});const fresh=inspectCase(spec,sources,actions);const previous=fresh.findings.find(f=>f.id===selected);if(previous)choose(previous,{...state,sources,actions,revision:state.revision+1});else{setDoc(s.id);setPage(1);setHighlight(null);setQuery('');setMobile('document');}setNotice('Evidence added and all findings re-evaluated.');});}}/>
 {!narrow&&<div className="desktop-workspace"><PanelGroup direction="horizontal"><Panel defaultSize={21} minSize={17} maxSize={34}>{nav}</Panel><PanelResizeHandle className="resizer"/><Panel defaultSize={50} minSize={34}>{viewer}</Panel><PanelResizeHandle className="resizer"/><Panel defaultSize={29} minSize={22} maxSize={39}>{detail}<div className="desktop-review-action"><button className="secondary" disabled={busy||!canRecord} onClick={finish}><Check size={16}/> Record review with open items</button></div></Panel></PanelGroup></div>}
 {narrow&&<Tabs.Root className="mobile-workspace" value={mobile} onValueChange={setMobile}><Tabs.List className="workspace-tabs" aria-label="Case views"><Tabs.Trigger ref={documentTab} value="document"><FileText size={16}/> Document</Tabs.Trigger><Tabs.Trigger value="findings"><ClipboardList size={16}/> Case work</Tabs.Trigger></Tabs.List><Tabs.Content value="document" forceMount>{viewer}</Tabs.Content><Tabs.Content value="findings" forceMount>{nav}</Tabs.Content></Tabs.Root>}
 {narrow&&mobile==='document'&&mobileReview}
 <div className="mobile-footer"><div><small>DOCUMENTATION STATUS</small><strong>{issues?issues+' unresolved · not clearance':'No unresolved finding'}</strong></div><button className="primary" aria-label="Download authorization packet" disabled={busy} onClick={()=>exportReport()}><Download size={16}/> Packet</button></div></>}
 </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
