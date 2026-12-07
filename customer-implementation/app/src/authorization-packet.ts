/** Minimal self-contained letter PDF for bounded fictional outputs. No remote fonts,
 * forms, actions, hidden layers or user-controlled PDF syntax. */
import {authorizationFor,authorizationRouting,routingLabel,documentationRequest,sourceRole} from './authorization-profile.ts';
import type {CaseInspection,CaseSpec,PortfolioAction,PortfolioFinding} from './portfolio-engine.ts';
import type {Source} from './domain.ts';

type Packet=Readonly<{spec:CaseSpec;report:CaseInspection;state:{sources:readonly Source[];actions:readonly PortfolioAction[]}}>;
type Color=readonly [number,number,number];
const ink=[.075,.17,.21] as const, soft=[.25,.36,.41] as const;
const teal=[.09,.37,.33] as const, amber=[.38,.22,.08] as const;
const pale=[.93,.96,.96] as const, white=[1,1,1] as const;
const HEX = '0123456789abcdef';
const ext:Readonly<Record<string,number>>={'€':128,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'…':133,'™':153};
function glyphs(s:string):string {
 return [...s].map(c=>{
  const cp=c.codePointAt(0)!;
  return cp===9||cp===10||cp===13?' ':cp>=32&&cp<=126||cp>=160&&cp<=255||ext[c]!==undefined?c:'[U+'+cp.toString(16).toUpperCase().padStart(4,'0')+']';
 }).join('');
}
function pdfHex(s:string) {
 return '<'+[...glyphs(s)].map(c=>{const v=ext[c]??c.codePointAt(0)!;return HEX[v>>>4]+HEX[v&15];}).join('')+'>';
}
function width(s:string,pt:number){return [...s].reduce((w,c)=>w+(/[ilI1 .|]/.test(c)?.27:/[MWmw@]/.test(c)?.95:/[A-Z0-9]/.test(c)?.69:.58),0)*pt;}
function wrap(s:string,pt:number,max=507):string[]{
 const encoded=glyphs(s);const res:string[]=[];let line='';
 for(const word of encoded.split(/\s+/)){
  if(width(word,pt)>max){
   if(line)res.push(line);
   line='';
   for(const char of word){if(width(line+char,pt)>max){res.push(line);line='';}line+=char;}
  }else{
   if(line&&width(line+' '+word,pt)>max){res.push(line);line='';}
   line+=(line?' ':'')+word;
  }
 }
 return line?[...res,line]:res;
}
function pdfObject(pages:readonly (readonly string[])[]):Uint8Array {
 const objects:string[]=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(5+2*i)+' 0 R').join(' ')+'] >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
 ];
 pages.forEach((p,i)=>{
  const stream=p.join('\n')+'\n';
  objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(6+2*i)+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
 });
 let bytes='%PDF-1.4\n';const offsets=[0];
 objects.forEach((o,i)=>{offsets.push(bytes.length);bytes+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
 const xref=bytes.length;
 bytes+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return new TextEncoder().encode(bytes);
}
const text=(s:string,x:number,y:number,pt:number,bold=false,color:Color=ink)=>
 `BT /${bold?'F2':'F1'} ${pt} Tf ${color.join(' ')} rg 1 0 0 1 ${x} ${y} Tm ${pdfHex(s)} Tj ET`;
const block=(x:number,y:number,w:number,h:number,color:Color)=>`${color.join(' ')} rg ${x} ${y} ${w} ${h} re f`;
const show=(f:PortfolioFinding,v:unknown)=>v==null?'Not established':typeof v==='boolean'?(v?'Filed (source or assertion status)':'Not filed'):String(v)+(f.kind==='duration-days'?' days':'');
const title=(f:PortfolioFinding)=> (f.requirementLabel.split(' · ')[0])+' | '+f.label;
const stateOf=(f:PortfolioFinding)=> f.kind==='manual-review'?'Manual review; not determined':
 (f.requirement==='met'?'Documentation met':f.requirement==='unmet'?'Requirement unmet':'Requirement undetermined')+' | '+
 (f.status==='supported'?'Source-supported review value':f.status==='contradicted'?'Assertion discrepancy; correction not recorded':f.status==='conflict'?'Conflicting evidence':f.status==='missing'?'Missing evidence':f.status==='ambiguous'?'Ambiguous evidence':'Unsupported evidence');
export async function writeAuthorizationPdf(kind:'packet'|'requests',{spec,report,state}:Packet,routing=authorizationRouting(spec)){
 const registration=authorizationFor(spec);
 const metadata=registration?.metadata;
 if(!metadata)throw Error('This authorization profile is not available for export.');
 const displayId=spec.id.toUpperCase();
 // Audit identifier only: not a digital signature, sensitive-data boundary or approval.
 const snapshot=JSON.stringify(['evidence-preparation-v1',report.revision,report.fingerprint,
  state.actions,routing.status==='bound'?routing.canonical:routing]);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(snapshot));
 const fingerprint=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 const name=kind==='packet'?'Authorization preparation packet':'Missing-information request';
 const byId=new Map(state.sources.map(s=>[s.id,s]));
 const requests=report.findings.flatMap(f=>{const r=documentationRequest(f,spec,routing);return r?[{f,...r}]:[];});
 const openCount=report.findings.filter(f=>f.status!=='supported'||f.requirement!=='met').length;
 const pages:string[][]=[];
 let page:string[]=[], y=0;
 function next(){
  page=[];pages.push(page);
  page.push(block(0,696,612,96,ink),text('EVIDENCE   /   MEDICATION ACCESS OPERATIONS',48,754,10,true,[.59,.82,.78]),
   text(name,48,720,23,true,white),text('SYNTHETIC TRAINING CASE   |   NOT SUBMITTED OR APPROVED',48,670,9,true,amber));
  y=644;
 }
 function room(n:number){if(y-n<65)next();}
 function line(s:string,pt=10,bold=false,color:Color=ink,x=48){const leading=pt+5;for(const a of wrap(s,pt,555-x)){room(leading);page.push(text(a,x,y,pt,bold,color));y-=leading;}}
 function section(k:string,s:string){room(70);y-=12;page.push(block(48,y-5,510,23,pale),text(k+'   '+s,55,y+2,11,true,teal));y-=22;}
 function field(k:string,v:string){line(k,9,true,soft);line(v,11);y-=5;}
 next();
 field('CASE / FICTIONAL PATIENT ALIAS',displayId+' · '+metadata.alias+' | '+spec.title);
 field('REQUEST METADATA (FIXTURE INTAKE)',metadata.request+' · '+metadata.received+' · '+metadata.author);
 field('FICTIONAL POLICY',metadata.policy+' · Not a real coverage policy.');
 if(kind==='requests')line('Draft clinical-team handoff · Send outside Evidence only after specialist review.',9,false,soft);
 field('RECORD REVISION','#'+report.revision+' | '+state.sources.length+' scoped source(s)');
 field('PREPARATION STATUS',
  report.review.status==='recorded-open'?'Reviewer recorded this revision with open items. '+openCount+' finding(s) remain open.':
  report.review.status==='stale'?'Prior review is stale after source or finding changes. '+openCount+' finding(s) require attention.':
  'Draft · '+openCount+' finding(s) require attention.');
 line('Documentation preparation only. Does not establish medical necessity, clinical appropriateness, coverage, signature authenticity, submission, or payer approval.',10,false,soft);
 if(kind==='packet'){
  section('01','Request and previous treatment');
  for(const id of spec.id==='pa-2401'?['medication','diagnosis','duration','previous-medicine','outcome','correspondence']:report.findings.filter(f=>f.kind!=='manual-review').map(f=>f.id)){
   const f=report.findings.find(x=>x.id===id);if(f)line(f.label+': '+show(f,f.documented)+(f.documented==null?' (see evidence matrix)':' (documented field)'));
  }
  line('A pharmacy dispense or date range alone does not verify completion, dose, adherence or outcome. Structured source facts are scoped to the fictional case and, where required, the same fictional course.',9,false,soft);
  section('02','Requirement-by-requirement evidence');
  const policy=byId.get(registration!.documents.find(d=>d[2]==='policy')?.[0]??'');
  const original=byId.get(registration!.documents.find(d=>d[2]==='imported-summary')?.[0]??'');
  for(const f of report.findings){
   room(100);
   line(title(f),12,true);
   const rule=policy?.passages.find(p=>p.text===f.requirementLabel);
   line(f.requirementLabel+(rule?' [Policy p. '+rule.page+']':''),9,false,soft);
   line(stateOf(f),9,true,f.requirement==='met'?teal:amber);
   const originalLine=original?.passages.find(p=>p.text.startsWith('AI '+f.label+': '));
   line('Original imported assertion: '+show(f,f.original)+(originalLine?' [Import p. '+originalLine.page+']':''));
   line((f.status==='supported'?'Current working value: ':'Current working value (not verified): ')+show(f,f.current)+' | Documented value: '+show(f,f.documented));
   if(f.id==='lab'&&f.documented!==null)line('The source reports filing status only; a signature or laboratory result was not validated.',9,false,soft);
   if(!f.evidence.length)line('No qualifying source passage. No value inferred.',9,false,soft);
   for(const e of f.evidence.slice(0,12)){
    const s=byId.get(e.sourceId);line((s?.name??e.sourceId)+' · page '+e.page+' · passage '+(e.index+1)+': '+e.excerpt,9,false,soft,57);
   }
   if(f.evidence.length>12)line('Additional citations in workspace: '+(f.evidence.length-12)+'.',9,false,soft);
   y-=9;
  }
 }
 section(kind==='packet'?'03':'01','Requests for the responsible teams');
 if(routing.status==='hold')line('Documentation routing on hold. '+routing.reason+' Suggested roles are not assignments.',9,false,soft);
 if(!requests.length)line('No open information request on this supported synthetic record set.');
 for(const {f,owner,request,team} of requests){
  room(55);line(title(f)+' · '+(team??owner),11,true);line(request);
  const refs=f.evidence.slice(0,6).map(e=>(byId.get(e.sourceId)?.name??e.sourceId)+' p. '+e.page);
  if(refs.length)line('References: '+refs.join('; '),9,false,soft);
  y-=7;
 }
 if(kind==='packet'){
  section('04','Reviewer history and verified corrections');
  if(!state.actions.length)line('No reviewer actions recorded.');
  for(const a of state.actions){
   room(55);
   line('#'+a.revision+' | '+a.at.slice(0,16).replace('T',' ')+' UTC | '+(a.type==='correct'?'Recorded correction '+a.findingId:a.type==='sources-changed'?'Source set changed':a.type==='note'?'Reviewer note':'Review recorded with open items'),10,true);
   if(a.type==='correct')line('Previous: '+String(a.previous)+'; reviewed: '+String(a.value)+'. Current evidence re-evaluated above.');
   if(a.type==='sources-changed')line('Added: '+(a.addedSourceIds.map(x=>byId.get(x)?.name??x).join(', ')||'none'));
   line(a.reason,9,false,soft);
   y-=6;
  }
  section('05','Source register');
  for(const s of state.sources){
   room(36);
   line(s.name+' · '+sourceRole(s,spec)+' · '+s.pages+' page'+(s.pages===1?'':'s'),10,true);
   line('SHA-256 '+s.sha256,9,false,soft);y-=5;
  }
  line('Fictional AI fixture preserved as imported; no live AI or arbitrary clinical text inference. Unsupported content requires manual verification. Unsupported Unicode characters in reviewer notes are printed as reversible code points.',9,false,soft);
 }
 pages[0].push(text('Preparation SHA-256 '+fingerprint+'  |  '+routingLabel(routing),48,20,8,false,soft));
 pages.forEach((p,i)=>p.push(block(48,51,510,1,pale),text(displayId+'   /   SYNTHETIC DRAFT   /   NEVER TRANSMITTED',48,34,8,false,soft),text(String(i+1)+' / '+pages.length,522,34,8,false,soft)));
 return pdfObject(pages);
}
