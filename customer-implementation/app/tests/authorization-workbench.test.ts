import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import type {Source} from '../src/domain.ts';
import {authorizationSpec as spec,documentationRequest} from '../src/authorization-profile.ts';
import {inspectCase,applyCaseAction,recordSourceChange} from '../src/portfolio-engine.ts';
import {writeAuthorizationPdf} from '../src/authorization-packet.ts';
const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
const digest=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
async function fixture(id:string):Promise<Source>{
 const bytes=new Uint8Array(await readFile(new URL('../public/worklist/'+id+'.pdf',import.meta.url)));
 const task=pdfjs.getDocument({data:bytes.slice(),useSystemFonts:true,disableFontFace:true,isEvalSupported:false});
 try{
  const doc=await task.promise;const passages:Source['passages'][number][]=[];
  for(let page=1;page<=doc.numPages;page++)for(const x of (await (await doc.getPage(page)).getTextContent()).items)
   if('str' in x&&x.str.trim())passages.push({page,index:passages.length,text:x.str.trim(),box:[.08,.05+passages.length*.03,.60,.02]});
  return{id,name:id+'.pdf',bytes,sha256:digest(bytes),pages:doc.numPages,passages};
 }finally{await task.destroy();}
}
const base=await Promise.all(spec.documents.map(d=>fixture(d.id)));
const f=(r:ReturnType<typeof inspectCase>,id:string)=>r.findings.find(f=>f.id===id)!;
function fabricated(id:string,role:string,extra:string[],course?:string) {
 const text=['WORKLIST CASE: pa-2401','SYNTHETIC DEMONSTRATION: NO REAL PATIENT DATA','PATIENT ALIAS: SY-001','SOURCE TYPE: '+role,...course?['COURSE ID: '+course]:[],...extra];
 const bytes=new TextEncoder().encode(text.join('\n'));
 return {id,name:id+'.pdf',bytes,sha256:digest(bytes),pages:1,passages:text.map((text,index)=>({page:1,index,text,box:[.1,.1+index*.03,.6,.017] as const}))};
}
const reason='Exact source line was checked; the synthetic requirement remains separate.';
test('authorization real PDF case verifies the exact eight scoped statuses',()=>{
 const r=inspectCase(spec,base);
 assert.deepEqual(r.issues,[]);
 assert.deepEqual(r.findings.map(f=>[f.id,f.status,f.requirement]),[
  ['duration','contradicted','unmet'],['previous-medicine','conflict','undetermined'],['lab','missing','undetermined'],['narrative','unsupported','undetermined'],
  ['medication','supported','met'],['diagnosis','supported','met'],['outcome','supported','met'],['correspondence','supported','met']
 ]);
 assert.deepEqual([f(r,'duration').original,f(r,'duration').documented],[120,60]);
 for(const x of r.findings)for(const e of x.evidence){
  const s=base.find(s=>s.id===e.sourceId)!;
  assert.equal(s.sha256,e.sha256);
  assert.equal(s.passages.find(p=>p.page===e.page&&p.index===e.index)?.text,e.excerpt);
  assert.notEqual(e.sourceId,'pa-imported-summary');
 }
});
test('duration correction preserves original and never resolves the unmet rule',()=>{
 const acts=applyCaseAction(spec,base,[],{type:'correct',findingId:'duration',value:60,reason});
 const r=inspectCase(spec,base,acts);
 assert.deepEqual([f(r,'duration').original,f(r,'duration').current,f(r,'duration').documented,f(r,'duration').requirement],[120,60,60,'unmet']);
 assert.throws(()=>applyCaseAction(spec,base,[],{type:'correct',findingId:'duration',value:120,reason}),/single supported/);
 assert.throws(()=>applyCaseAction(spec,base,[],{type:'correct',findingId:'previous-medicine',value:'Averemil',reason}),/single supported/);
 assert.throws(()=>applyCaseAction(spec,base,[],{type:'correct',findingId:'narrative',value:'Established by AI',reason}),/single supported/);
});
test('lab supplemental filing marker supports documented presence only; subsequent review stales',async()=>{
 let acts=applyCaseAction(spec,base,[],{type:'review-open',reason});
 assert.equal(inspectCase(spec,base,acts).review.status,'recorded-open');
 const source=await fixture('pa-sample-laboratory');
 const next=[...base,source];
 acts=recordSourceChange(spec,base,next,acts,reason);
 const r=inspectCase(spec,next,acts);
 assert.equal(r.review.status,'stale');
 assert.equal(f(r,'lab').status,'supported');
 assert.equal(f(r,'lab').requirement,'met');
 assert.equal(f(r,'lab').evidence.length,1);
 assert.equal(f(r,'lab').evidence[0].excerpt,'Signed laboratory report: filed');
 assert.equal(f(r,'previous-medicine').status,'conflict');
 assert.equal(documentationRequest(f(r,'lab')),null);
});
test('real source orphans and policy mismatch fail closed',()=>{
 for(const sid of ['pa-policy','pa-imported-summary','pa-therapy']){
  const r=inspectCase(spec,base.filter(x=>x.id!==sid));assert(r.issues.length);
  assert(r.findings.every(f=>f.documented===null&&f.evidence.length===0));
 }
 const damaged=base.map(s=>s.id!=='pa-policy'?s:{...s,passages:s.passages.map(p=>p.text.includes('90 documented')?{...p,text:p.text.replace('90','30')}:p)});
 assert.equal(inspectCase(spec,damaged).findings[0].documented,null);
});
test('another course, patient alias, duplicate role, or duplicate original summary fails closed',()=>{
 for(const s of [
  fabricated('wrong-course','therapy',['Previous therapy duration: 90 days'],'COURSE-SY-999'),
  fabricated('wrong-patient','laboratory',['Patient Alias: SY-999','Signed laboratory report: filed']),
  fabricated('ambiguous-role','laboratory',['source type: therapy','Signed laboratory report: filed']),
  fabricated('second-summary','imported-summary',['AI Previous therapy duration: 90 days']),
 ]){
  assert.throws(()=>recordSourceChange(spec,base,[...base,s],[],reason),/invalid/);
 }
});
test('valid role but unrelated field and unsupported negation do not clear gaps',()=>{
 const unrelated=fabricated('unrelated','clinical',['Signed laboratory report: filed','Previous therapy duration: 121 days']);
 const r=inspectCase(spec,[...base,unrelated]);
 assert.equal(r.issues.length,0);
 assert.equal(f(r,'lab').status,'missing');
 assert.equal(f(r,'duration').documented,60);
 const negated=fabricated('negated','laboratory',['Signed laboratory report: not filed yet']);
 const s=inspectCase(spec,[...base,negated]);
 assert.equal(f(s,'lab').status,'unsupported');
 assert.equal(f(s,'lab').requirement,'undetermined');
});
test('contradictory fresh same-course supplemental and reviewer note do not clear holds',()=>{
 const conflict=fabricated('fresh-course-report','therapy',['Previous therapy duration: 95 days'],'COURSE-SY-017');
 const docs=[...base,conflict];let acts=applyCaseAction(spec,base,[],{type:'correct',findingId:'duration',value:60,reason});
 acts=recordSourceChange(spec,base,docs,acts,reason);
 acts=applyCaseAction(spec,docs,acts,{type:'note',reason});
 const r=inspectCase(spec,docs,acts);const d=f(r,'duration');
 assert.equal(d.original,120);assert.equal(d.current,60);assert.equal(d.documented,null);
 assert.equal(d.status,'conflict');assert.equal(d.requirement,'undetermined');assert.equal(d.evidence.length,2);
});
test('factual documentation thresholds are separate from review and unsupported prose never infers diagnosis',()=>{
 const negated=fabricated('negated-diagnosis','clinical',['Diagnosis: Not Luminara inflammatory syndrome']);
 const r=inspectCase(spec,[...base,negated]);
 assert.equal(f(r,'diagnosis').status,'unsupported');
 assert.equal(f(r,'diagnosis').requirement,'undetermined');
 assert.throws(()=>applyCaseAction(spec,base,[],{type:'review-open',reason,expectedRevision:4}),/changed/);
});
test('native PDFs contain selectable full text and retain the unresolved gaps',async()=>{
 const actions=applyCaseAction(spec,base,[],{type:'correct',findingId:'duration',value:60,reason});
 const report=inspectCase(spec,base,actions);
 for(const kind of ['packet','requests'] as const){
  const bytes=await writeAuthorizationPdf(kind,{spec,report,state:{sources:base,actions}});
  const task=pdfjs.getDocument({data:bytes,useSystemFonts:true,disableFontFace:true,isEvalSupported:false});
  try{
   const d=await task.promise;let text='';
   for(let p=1;p<=d.numPages;p++)text+=' '+(await (await d.getPage(p)).getTextContent()).items.map(x=>'str'in x?x.str:'').join(' ');
   assert(text.includes('NOT SUBMITTED OR APPROVED'));
   assert(text.includes('Provide the signed laboratory report'));
   assert(text.includes('Reconcile the prior medicine'));
   if(kind==='packet'){
    for(const needle of ['120 days','60 days','Requirement unmet','Conflicting evidence','SHA-256','Current working value','Medical necessity','Reviewer history'])assert(text.includes(needle),needle);
    assert(d.numPages>=2);
   }else assert.equal(d.numPages,1);
  }finally{await task.destroy();}
 }
});
