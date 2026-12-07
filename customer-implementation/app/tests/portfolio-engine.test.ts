import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import test from 'node:test';
import type {Source} from '../src/domain.ts';
import {caseSpecs,inspectCase,applyCaseAction,recordSourceChange} from '../src/portfolio-engine.ts';
import type {CaseSpec} from '../src/portfolio-engine.ts';

// The browser uses the original geometry-bounded parsePdf. This adapter only
// gets actual fixture content into the pure rules using the PDF.js text items.
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const docs = new Map<string, Source>();
async function fixture(id:string):Promise<Source>{
  if(docs.has(id))return docs.get(id)!;
  const bytes=new Uint8Array(await readFile(new URL('../public/worklist/'+id+'.pdf',import.meta.url)));
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const task=pdfjs.getDocument({data:bytes.slice(),useSystemFonts:true,disableFontFace:true,isEvalSupported:false});
  try {
    const pdf=await task.promise;
    const out: Source['passages'][number][]=[];
    for(let n=1;n<=pdf.numPages;n++){
      const p=await pdf.getPage(n);
      const text=await p.getTextContent();
      for(const x of text.items)if('str' in x&&x.str.trim())
        out.push({page:n,index:out.length,text:x.str.trim(),box:[0.08,0.15+out.length*0.035,0.6,0.022]});
    }
    const s:Source={id,name:id+'.pdf',sha256,bytes,passages:out,pages:pdf.numPages};
    docs.set(id,s);return s;
  } finally { await task.destroy(); }
}
function synthetic(spec: CaseSpec,id:string,...lines:string[]):Source{
  const rows=[`WORKLIST CASE: ${spec.id}`,...lines], bytes=new TextEncoder().encode(rows.join('\n'));
  const sha256=createHash('sha256').update(bytes).digest('hex');
  return {id,name:id+'.pdf',sha256,bytes,pages:1,passages:rows.map((text,index)=>({page:1,index,text,box:[0.08,0.15+index*0.035,0.8,0.02]}))};
}
const reason='Checked the exact supporting statement line.';
const status=(x:ReturnType<typeof inspectCase>)=>x.findings.map(y=>y.status);

test('actual fixture corpus derives all three synthetic case summaries and exact passage anchors',async()=>{
  const [a,b,c]=caseSpecs;
  const first=await fixture(a.documents[0].id);
  const f=inspectCase(a,[first]);
  assert.deepEqual(status(f),['contradicted','supported','supported']);
  assert.deepEqual(f.findings.map(x=>x.evidence[0]?.page),[1,2,2]);
  assert.deepEqual(f.findings.map(x=>[x.documented,x.requirement]),[[12,'unmet'],[76,'met'],[true,'met']]);
  for(const item of f.findings)for(const e of item.evidence){
    assert.equal(first.passages.find(p=>p.page===e.page&&p.index===e.index)?.text,e.excerpt);
    assert.equal(e.sha256,first.sha256);
    assert.equal(e.sourceId,first.id);
  }
  const q=inspectCase(b,[await fixture(b.documents[0].id)]);
  assert.deepEqual(status(q),['supported','contradicted','supported']);
  assert.deepEqual(q.findings.map(x=>[x.documented,x.requirement]),[[28,'met'],[58,'unmet'],['2026-11-07','met']]);
  const cSources=await Promise.all(c.documents.filter(d=>!d.optional).map(d=>fixture(d.id)));
  const r=inspectCase(c,cSources);
  assert.deepEqual(status(r),['ambiguous','conflict','unsupported','missing']);
  assert.deepEqual(r.findings.map(x=>x.documented),[null,null,null,null]);
  assert.equal(r.findings[0].evidence.length,2);
  assert.equal(r.findings[1].evidence.length,2);
  assert.throws(()=>applyCaseAction(c,cSources,[],{type:'review',reason}),/resolve every/i);
  assert.throws(()=>applyCaseAction(c,cSources,[],{type:'correct',findingId:'score',value:82,reason}),/single supported/i);
  const replacement=await fixture(c.documents.find(d=>d.optional)!.id);
  assert.deepEqual(status(inspectCase(c,[replacement])),['supported','supported','supported','supported']);
  assert.equal(inspectCase(c,[...cSources,replacement]).findings[1].status,'conflict');
});

test('correction records previous value and cited revision; a supported finding can still miss the threshold', async()=>{
  const [a]=caseSpecs, first=await fixture(a.documents[0].id), initial=inspectCase(a,[first]);
  assert.throws(()=>applyCaseAction(a,[first],[],{type:'review',reason}),/resolve every/i);
  assert.throws(()=>applyCaseAction(a,[first],[],{type:'correct',findingId:'duration',value:13,reason}),/single supported/i);
  assert.throws(()=>applyCaseAction(a,[first],[],{type:'correct',findingId:'duration',value:'12',reason}),/single supported/i);
  assert.throws(()=>applyCaseAction(a,[first],[],{type:'correct',findingId:'duration',value:12,reason,expectedFingerprint:'different'}),/case changed/i);
  const corrections=applyCaseAction(a,[first],[],{type:'correct',findingId:'duration',value:12,reason,expectedRevision:initial.revision,expectedFingerprint:initial.fingerprint});
  assert.deepEqual([corrections[0].type,corrections[0].revision,corrections[0].fingerprint],['correct',1,initial.fingerprint]);
  assert.equal(corrections[0].type==='correct'&&corrections[0].previous,21);
  const revised=inspectCase(a,[first],corrections);
  assert.deepEqual([revised.findings[0].current,revised.findings[0].status,revised.findings[0].requirement,revised.disposition],[12,'supported','unmet','review required']);
  assert.throws(()=>applyCaseAction(a,[first],corrections,{type:'review',reason,expectedRevision:0}),/case changed/i);
  const actions=applyCaseAction(a,[first],corrections,{type:'review',reason});
  assert.equal(inspectCase(a,[first],actions).review.status,'reviewed');
  assert.throws(()=>applyCaseAction(a,[first],actions,{type:'review',reason}),/already reviewed/i);
  assert.equal(inspectCase(a,[],actions).review.status,'stale');
  const next=synthetic(a,'replacement','Observation duration: 20 days','Workload readiness score: 76/100','Intake acknowledgment: filed');
  assert.equal(inspectCase(a,[next],actions).review.status,'stale');
  assert.equal(inspectCase(a,[next],actions).findings[0].status,'contradicted');
  const recorrected=applyCaseAction(a,[next],actions,{type:'correct',findingId:'duration',value:20,reason});
  assert.equal(inspectCase(a,[next],recorrected).review.status,'stale');
  const approved=applyCaseAction(a,[next],recorrected,{type:'review',reason});
  assert.equal(inspectCase(a,[next],approved).review.status,'reviewed');
  assert.equal(inspectCase(a,[first],approved).review.status,'stale');
});

test('strict complete line, ranges, dates, unsupported text and mixed scope fail closed',async()=>{
  const [a,b]=caseSpecs;
  const bad=synthetic(a,'bad','Observation duration: 12 days (draft only)','Workload readiness score: 101/100','Intake acknowledgment: filed, maybe');
  assert.deepEqual(status(inspectCase(a,[bad])),['unsupported','unsupported','unsupported']);
  const day=synthetic(a,'exact-units','Observation duration: 1 day');
  assert.equal(inspectCase(a,[day]).findings[0].documented,1);
  const ranges=synthetic(a,'ranges','Observation duration: 0 days','Workload readiness score: 060/100','Intake acknowledgment: not filed');
  const below=inspectCase(a,[ranges]);
  assert.deepEqual(status(below),['unsupported','unsupported','contradicted']);
  assert.equal(below.findings[2].documented,false);
  assert.equal(below.findings[2].requirement,'unmet');
  const ds=synthetic(b,'invalid-date','Observation duration: 28 days','Workload readiness score: 58/100','Verified handoff date: 2026-02-30');
  assert.equal(inspectCase(b,[ds]).findings[2].status,'unsupported');
  const injected=synthetic(a,'duplicate-lines','Observation duration: 21 days','Observation duration: about 21 days');
  assert.equal(inspectCase(a,[injected]).findings[0].status,'unsupported');
  const wrong=await fixture(b.documents[0].id);
  const r=inspectCase(a,[wrong]); assert.equal(r.issues.length,1);
  assert.deepEqual(status(r),['missing','missing','missing']);
  const good=await fixture(a.documents[0].id);
  assert.equal(inspectCase(a,[good,wrong]).issues.length,1);
  assert.equal(inspectCase(a,[good,good]).issues.length,1);
  assert.throws(()=>applyCaseAction(a,[good,wrong],[],{type:'correct',findingId:'duration',value:12,reason}),/source or case-scope/i);
  assert.throws(()=>inspectCase(a,[good],[{type:'review',revision:3,at:'2026-12-01T00:00:00.000Z',reason,fingerprint:'anything'}]),/invalid/i);
});

test('recorded source-set change stales specialist review even when original bytes return',async()=>{
  const [a,b]=caseSpecs;
  const one=await fixture(a.documents[0].id);
  const wrong=await fixture(b.documents[0].id);
  const correct=applyCaseAction(a,[one],[],{type:'correct',findingId:'duration',value:12,reason});
  const review=applyCaseAction(a,[one],correct,{type:'review',reason});
  assert.throws(()=>recordSourceChange(a,[one],[wrong],review,reason),/different-case/i);
  const removed=recordSourceChange(a,[one],[],review,reason);
  assert.equal(inspectCase(a,[],removed).review.status,'stale');
  const restored=recordSourceChange(a,[],[one],removed,reason);
  const evaluated=inspectCase(a,[one],restored);
  assert.equal(evaluated.review.status,'stale');
  assert.equal(evaluated.findings[0].current,12);
  assert.equal(restored[2].type,'sources-changed');
  assert.deepEqual(restored[2].type==='sources-changed'&&restored[2].removedSourceIds,[one.id]);
  assert.deepEqual(restored[3].type==='sources-changed'&&restored[3].addedSourceIds,[one.id]);
  assert.equal(inspectCase(a,[one],applyCaseAction(a,[one],restored,{type:'review',reason})).review.status,'reviewed');
});
