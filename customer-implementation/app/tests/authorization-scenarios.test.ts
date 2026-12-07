import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import type {Source} from '../src/domain.ts';
import type {AuthorizationRegistration} from '../src/authorization-profile.ts';
import {authorizations,authorizationFor,documentationRequest,sourceRole} from '../src/authorization-profile.ts';
import {additionalAuthorizations} from '../src/authorization-scenarios.ts';
import {inspectCase,applyCaseAction,recordSourceChange} from '../src/portfolio-engine.ts';
const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
const digest=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
async function fixture(id:string):Promise<Source>{
 const bytes=new Uint8Array(await readFile(new URL('../public/worklist/'+id+'.pdf',import.meta.url)));
 const task=pdfjs.getDocument({data:bytes.slice(),useSystemFonts:true,disableFontFace:true,isEvalSupported:false});
 try{
  const doc=await task.promise;const passages:Source['passages'][number][]=[];
  for(let page=1;page<=doc.numPages;page++){
   let index=0;for(const x of (await (await doc.getPage(page)).getTextContent()).items)
    if('str' in x&&x.str.trim()){passages.push({page,index,text:x.str.trim(),box:[.08,.05+index*.03,.60,.022]});index++;}
  }
  return{id,name:id+'.pdf',bytes,sha256:digest(bytes),pages:doc.numPages,passages};
 }finally{await task.destroy();}
}
const [renewal,denied]=additionalAuthorizations;
const [renewalSources,deniedSources]=await Promise.all(additionalAuthorizations.map(row=>Promise.all(row.documents.map(([id])=>fixture(id)))));
const reason='Reviewed the original dated page. The imported assertion stays in the case history.';
const get=(r:ReturnType<typeof inspectCase>,id:string)=>r.findings.find(f=>f.id===id)!;
const named=(row:AuthorizationRegistration,suffix:string)=>row.documents.find(([id])=>id.endsWith('-'+suffix))?.[0];
const results=(r:ReturnType<typeof inspectCase>)=>r.findings.map(f=>[f.id,f.status,f.requirement]);

test('registry uniquely scopes three cases with independent metadata, sources and policy',()=>{
 assert.equal(authorizations.length,3);
 const sources=authorizations.flatMap(r=>r.documents.map(([id])=>id));
 assert.equal(new Set(sources).size,sources.length);
 for(const fl of ['caseId','policy','alias','courseId'] as const)
  assert.equal(new Set(authorizations.map(r=>r.metadata[fl])).size,3);
 assert.equal(authorizationFor(renewal.spec),renewal);
 assert.equal(authorizationFor(denied.spec),denied);
});
test('renewal prepares seven checks from seven actual scoped PDFs',()=>{
 const r=inspectCase(renewal.spec,renewalSources);
 assert.deepEqual(r.issues,[]);
 assert.deepEqual(results(r),[
  ['duration','contradicted','met'],['outcome','contradicted','unmet'],['lab','missing','undetermined'],['followup-date','contradicted','unmet'],
  ['medication','supported','met'],['diagnosis','supported','met'],['correspondence','supported','met']
 ]);
 assert.deepEqual([get(r,'duration').original,get(r,'duration').documented,get(r,'duration').evidence[0].page],[120,150,2]);
 assert.deepEqual([get(r,'followup-date').original,get(r,'followup-date').documented],['2026-12-01','2026-12-03']);
 assert.equal(documentationRequest(get(r,'duration'),renewal.spec),null);
 assert.match(documentationRequest(get(r,'outcome'),renewal.spec)?.request??'',/no improvement/i);
});
test('renewal correction records duration without rewriting follow-up outcome or intake status',()=>{
 const actions=applyCaseAction(renewal.spec,renewalSources,[],{type:'correct',findingId:'duration',value:150,reason});
 const r=inspectCase(renewal.spec,renewalSources,actions);
 assert.deepEqual([get(r,'duration').original,get(r,'duration').current,get(r,'duration').requirement],[120,150,'met']);
 assert.equal(get(r,'outcome').requirement,'unmet');
 assert.equal(get(r,'correspondence').documented,'Pending supporting records');
 assert.equal(get(r,'lab').requirement,'undetermined');
 assert.throws(()=>applyCaseAction(renewal.spec,renewalSources,[],{type:'correct',findingId:'followup-date',value:'2026-12-01',reason}),/single supported/);
});
test('denial retains original historical decision and exact reason on letter page two',()=>{
 const r=inspectCase(denied.spec,deniedSources);
 assert.deepEqual(r.issues,[]);
 assert.deepEqual(results(r),[
  ['denial-reason','contradicted','met'],['previous-medicine','conflict','undetermined'],['lab','missing','undetermined'],
  ['duration','unsupported','undetermined'],['narrative','unsupported','undetermined'],['medication','supported','met'],['correspondence','supported','met']
 ]);
 assert.equal(get(r,'denial-reason').evidence[0].sourceId,'pa-denied-correspondence');
 assert.equal(get(r,'denial-reason').evidence[0].page,2);
 assert.equal(get(r,'denial-reason').documented,'Previous therapy history incomplete');
 assert.equal(get(r,'correspondence').documented,'Denied');
 assert.equal(documentationRequest(get(r,'denial-reason'),denied.spec),null);
 const debate=applyCaseAction(denied.spec,deniedSources,[],{type:'correct',findingId:'denial-reason',value:'Previous therapy history incomplete',reason});
 const post=inspectCase(denied.spec,deniedSources,debate);
 assert.equal(get(post,'denial-reason').original,'Missing laboratory report');
 assert.equal(get(post,'correspondence').current,'Denied');
 assert.equal(get(post,'previous-medicine').evidence.length,2);
 assert.equal(get(post,'narrative').documented,null);
});
test('separate supplements update filing only; no false renewal clearance or historical denial reversal',async()=>{
 for(const [row,base] of [[renewal,renewalSources],[denied,deniedSources]] as const){
  const review=applyCaseAction(row.spec,base,[],{type:'review-open',reason});
  const supp=await fixture(row.sample!.replace(/\.pdf$/,''));
  const next=[...base,supp];
  const recorded=recordSourceChange(row.spec,base,next,review,reason);
  const r=inspectCase(row.spec,next,recorded);
  assert.equal(r.review.status,'stale');
  assert.equal(get(r,'lab').requirement,'met');
  assert.equal(get(r,'lab').documented,true);
  assert.equal(get(r,'lab').evidence.length,1);
  assert.equal(r.disposition,'review required');
  if(row===renewal){assert.equal(get(r,'outcome').requirement,'unmet');assert.equal(get(r,'followup-date').requirement,'unmet');}
  else {assert.equal(get(r,'correspondence').documented,'Denied');assert.equal(get(r,'previous-medicine').status,'conflict');}
 }
});
test('wrong case, same case with different episode, and mismarked second pages fail closed',()=>{
 const cross=renewalSources.find(x=>x.id===named(renewal,'therapy'))!;
 assert.equal(sourceRole(cross,renewal.spec),'therapy');
 assert.equal(sourceRole(cross,denied.spec),undefined);
 assert.throws(()=>recordSourceChange(denied.spec,deniedSources,[...deniedSources,cross],[],reason),/invalid/);
 const mixed={...cross,passages:cross.passages.map(p=>p.page===2&&p.text==='COURSE ID: COURSE-SY-018'?{...p,text:'COURSE ID: COURSE-SY-019'}:p)};
 assert.equal(sourceRole(mixed,renewal.spec),undefined);
 const mix=[...renewalSources.filter(x=>x.id!==cross.id),mixed];
 const broken=inspectCase(renewal.spec,mix);
 assert(broken.issues.length>0);
 assert(broken.findings.every(x=>x.documented===null&&x.evidence.length===0));
});
