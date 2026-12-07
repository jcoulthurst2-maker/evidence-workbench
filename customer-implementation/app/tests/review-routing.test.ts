import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveRouting,routingLabel} from '../src/review-routing.ts';
import type {Routing} from '../src/review-routing.ts';

const north={caseId:'pa-2401',organization:'Synthetic Northstar Access Clinic',policy:'PA-DEMO-01 v1'};
const east={caseId:'pa-2402',organization:'Synthetic Eastfield Access Clinic',policy:'PA-DEMO-02 v1'};
const binding={...north,protocolId:'NORTHSTAR-REQUESTS',version:2};
const profile={id:binding.protocolId,organization:north.organization,version:2,lifecycle:'qualified-fixture' as const,
 teams:{'Clinical records team':'Records intake','Treating team':'Therapy documentation desk'}};
function bound(r:Routing){assert.equal(r.status,'bound');if(r.status!=='bound')throw Error(r.reason);return r;}
test('exact active org profiles isolated; clinician role remains manual',()=>{
 const a=bound(resolveRouting(north)), b=bound(resolveRouting(east));
 assert.equal(routingLabel(a),'NORTHSTAR-REQUESTS v2');
 assert.equal(a.team('Clinical records team'),'Records intake');
 assert.equal(b.team('Clinical records team'),'Monitoring records desk');
 assert.equal(a.team('Treating clinician / specialist'),null);
 assert.equal(b.team('Treating clinician'),null);
 assert.notEqual(a.canonical,b.canonical);
 assert.equal(resolveRouting({...north,organization:east.organization}).status,'hold');
 assert.equal(resolveRouting({...north,caseId:'unregistered'}).status,'hold');
});
test('changed source policy, missing pin and retired version produce holds without fallback',()=>{
 assert.equal(resolveRouting({...north,policy:'PA-DEMO-01 v2'}).status,'hold');
 assert.equal(resolveRouting(north,[{...binding,version:1}],[{...profile,version:1,lifecycle:'retired'},profile]).status,'hold');
 assert.equal(resolveRouting(north,[{...binding,version:3}],[profile]).status,'hold');
 assert.equal(resolveRouting(north,[binding],[{...profile,organization:east.organization}]).status,'hold');
});
test('ambiguous bindings and profile revisions are never selected',()=>{
 assert.equal(resolveRouting(north,[binding,{...binding,version:3}],[profile]).status,'hold');
 assert.equal(resolveRouting(north,[binding],[profile,profile]).status,'hold');
 assert.equal(resolveRouting(north,[{...binding,version:NaN}],[profile]).status,'hold');
});
test('config does not accept clinician overrides, policy overrides, or arbitrary team syntax',()=>{
 for(const teams of [{...profile.teams,'Treating clinician':'Outsourced reviewer'},
  {...profile.teams,coverage:'Met'}, {'Clinical records team':'<script> bad'}]){
  assert.equal(resolveRouting(north,[binding],[{...profile,teams}]).status,'hold');
 }
});
test('canonical scope/revision are deterministic and independently distinguishable',()=>{
 const a=bound(resolveRouting(north,[binding],[profile]));
 const b=bound(resolveRouting(north,[binding],[{...profile,teams:{
  'Treating team':'Therapy documentation desk','Clinical records team':'Records intake'}}]));
 const c=bound(resolveRouting(north,[{...binding,version:3}],[{...profile,version:3}]));
 assert.equal(a.canonical,b.canonical);
 assert.notEqual(a.canonical,c.canonical);
});
