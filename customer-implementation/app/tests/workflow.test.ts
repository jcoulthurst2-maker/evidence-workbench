import test from 'node:test';
import assert from 'node:assert/strict';
import {addNote, example,importCase,phase,readiness,requests,reviewText,reviseRequirement} from '../src/workflow.ts';
import {correct,evaluate,packet,removeSource,replaceSource} from '../src/engine.ts';
import type {Source} from '../src/domain.ts';
const setup=()=>importCase(JSON.stringify(example));
const doc=(days:number,id='note',episode='E-2046',text?:string):Source=>({id,name:id+'.pdf',pages:1,bytes:new Uint8Array([1]),sha256:id,passages:[{page:1,index:0,text:text??`Therapy episode ${episode} | completed duration: ${days} days.`,box:[.1,.1,.5,.03]}]});
test('import preserves verbatim assertion, provenance and normalized value separately',()=>{
 const c=setup();assert.equal(c.claim.assertion,example.claim.assertion);assert.equal(c.claim.origin,example.claim.origin);assert.equal(c.claim.original,120);
});
test('unsupported types, invalid units, missing evidence and failed imports fail safely',()=>{
 const x=setup();assert.equal(phase(x,evaluate(x)),'intake'); assert.equal(evaluate(x).evidence.length,0);
 for(const change of [{kind:'coverage'},{unit:'months'},{value:-1},{assertion:''}])assert.throws(()=>importCase(JSON.stringify({...example,claim:{...example.claim,...change}})));
 assert.throws(()=>importCase('{'));
});
test('explicitly distinct hyphenated episode is not a partial match',()=>{
 const c=replaceSource(setup(),doc(120,'other','E-2046-NEXT'));
 assert.equal(evaluate(c).evidence.length,0);assert.equal(evaluate(c).requirement,'undetermined');
});
test('exact threshold met but only reviewed version may proceed',()=>{
 const c=replaceSource(setup(),doc(90));assert.equal(evaluate(c).requirement,'met');assert.equal(phase(c,evaluate(c)),'resolve');
 const accepted=correct(c,90,'Saw 90 in original PDF');assert.equal(phase(accepted,evaluate(accepted)),'deliver');
 assert.equal(correct(accepted,90,'Repeat click'),accepted);
 assert.equal(evaluate(addNote(accepted,'Administrative note')).disposition,'reviewed');
});
test('fictional requirement change invalidates review without rewriting source or claim',()=>{
 const c=correct(replaceSource(setup(),doc(90)),90,'Original checked');const x=reviseRequirement(c,100,'2','New synthetic requirement');
 assert.equal(evaluate(x).accuracy,'supported');assert.equal(evaluate(x).requirement,'unmet');assert.equal(evaluate(x).disposition,'review required');assert.equal(x.ruleActions?.[0].previous.minimum,90);assert.throws(()=>reviseRequirement(x,90,'1','Old version'));
 assert.equal(evaluate(addNote(x,'Acknowledged')).requirement,'unmet');
});
test('unsupported ancillary source and conflict never become ready through notes',()=>{
 const c=correct(replaceSource(setup(),doc(120)),120,'Reviewed');
 const q=replaceSource(c,doc(60,'new'));assert.equal(evaluate(q).accuracy,'conflict');
 const n=addNote(q,'Review with owner');assert.equal(evaluate(n).disposition,'review required');assert.ok(requests(n)[0].includes('Reconcile'));
 const r=removeSource(n,'note','Superseded explicit note');assert.equal(evaluate(r).documented,60);assert.equal(evaluate(r).requirement,'unmet');
 const text=reviewText(r);assert.match(text,/Retired \| note\.pdf/);assert.match(text,/Open documentation findings/);assert.match(text,/Superseded explicit note/);
 assert.equal(packet(r).claim.original,120);assert.equal(packet(r).reviewNotes.length,1);
});
test('stale finding cannot advance workflow',()=>{
 const c=correct(replaceSource(setup(),doc(120)),120,'Reviewed');
 const old=evaluate(c), n=reviseRequirement(c,121,'2','Synthetic change');
 assert.equal(readiness(old),'Documentation ready for handoff');assert.equal(phase(n,old),'verify');
});
