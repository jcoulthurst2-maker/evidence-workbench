import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeView,previewRoute,applyRoute,sameRouting,type RouteEnvelope} from '../src/operational-routing.ts';
import {authorizations,authorizationRouteScope,authorizationRouting} from '../src/authorization-profile.ts';

const env=(n=0):RouteEnvelope=>({scope:authorizationRouteScope(authorizations[n].spec),baseline:authorizationRouting(authorizations[n].spec)});
const north=env();const east=env(1);
const choice={'role':'Treating team','team':'Follow-up coordination desk'} as const;
const start=routeView(north);
const propose=(r=0)=>previewRoute(north,start,choice,r);

test('route preview is exact, frozen and leaves default teams unchanged',()=>{
 const p=propose();
 assert.equal(p.previous,'Therapy documentation desk');
 assert.equal(p.team,'Follow-up coordination desk');assert.equal(start.active.status,'bound');
 assert.equal(start.active.team(choice.role),p.previous);assert.ok(Object.isFrozen(p));
});
test('committed routing is versioned, deterministic for stored bytes and never remaps the clinician',()=>{
 const d=applyRoute(north,undefined,propose(),0),v=routeView(north,d);
 assert.equal(v.revision,1);assert.equal(v.active.status,'bound');
 assert.equal(v.active.team(choice.role),choice.team);
 assert.equal(v.active.team('Treating clinician / specialist'),null);
 assert.ok(sameRouting(v.active,routeView(north,structuredClone(d)).active));
 assert.ok(!sameRouting(v.active,start.active));
});
test('a foreign clinic, changed case and changed policy cannot replay an approved preview or ledger',()=>{
 const draft=propose(),ledger=applyRoute(north,undefined,draft,0);
 for(const scope of [east.scope,{...north.scope,caseId:'other'},{...north.scope,policy:'PA-DEMO-01 v2'}]){
  const other={...north,scope};
  assert.throws(()=>applyRoute(other,undefined,draft,0),/different case or policy/);
  assert.throws(()=>routeView(other,ledger),/Saved routing does not match/);
 }
});
test('stale case review and competing routing revisions reject before committing',()=>{
 const a=propose(),b=propose();
 assert.throws(()=>applyRoute(north,undefined,a,1),/superseded/);
 const active=applyRoute(north,undefined,b,0);
 assert.throws(()=>applyRoute(north,active,a,0),/superseded/);
});
test('changed canonical base or revision ledger cannot silently rebind the same ordinal',()=>{
 assert.equal(north.baseline.status,'bound');
 const a=propose();
 assert.throws(()=>applyRoute({...north,baseline:{...north.baseline,canonical:'new base'}},undefined,a,0),/different case or policy/);
 const active=applyRoute(north,undefined,a,0);
 const live=routeView(north,active);
 const p=previewRoute(north,live,{role:'Clinical records team',team:'Records escalation desk'},0);
 const foreignRevision=structuredClone(active);
 const row=foreignRevision.revisions[0];
 Object.assign(row,{nonce:crypto.randomUUID()});
 assert.throws(()=>applyRoute(north,foreignRevision,p,0),/superseded/);
});
test('noncatalog labels, unsupported roles, malformed history and no-op change fail closed',()=>{
 const active=applyRoute(north,undefined,propose(),0);
 assert.throws(()=>previewRoute(north,routeView(north,active),choice,0),/already assigned/);
 for(const c of [{role:'Treating clinician / specialist',team:choice.team},{role:choice.role,team:'arbitrary destination'}]){
  assert.throws(()=>previewRoute(north,start,c as typeof choice,0),/supported operational/);
 }
 for(const row of [{...active.revisions[0],revision:2},{...active.revisions[0],previous:'wrong'},
  {...active.revisions[0],team:'unqualified'},{...active.revisions[0],state:'approved'}]){
  assert.throws(()=>routeView(north,{...active,revisions:[row]}),/Saved routing does not match/);
 }
});
test('subsequent valid revisions preserve history and do not mutate baseline or prior routes',()=>{
 const initial=applyRoute(north,undefined,propose(),0);
 const p=previewRoute(north,routeView(north,initial),{role:'Clinical records team',team:'Clinic records desk'},1);
 const v2=routeView(north,applyRoute(north,initial,p,1));
 assert.deepEqual(v2.history.map(x=>[x.revision,x.previous]),[[1,'Therapy documentation desk'],[2,'Records intake']]);
 assert.equal(v2.active.status,'bound');assert.equal(v2.active.team(choice.role),choice.team);
 assert.equal(routeView(north,initial).revision,1);assert.equal(routeView(east).revision,0);
});
