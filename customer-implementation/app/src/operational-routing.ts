/** Versioned local handoff configuration for fictional fixtures only.
 * This is not a clinical policy engine, authorization system, or signed audit log.
 */
import {routeNames,type Routing} from './review-routing.ts';

type Role=typeof routeNames[number];
type Scope=Readonly<{caseId:string;organization:string;policy:string}>;
export const teamOptions=['Clinic documentation desk','Clinic records desk','Clinic pharmacy desk',
 'Follow-up coordination desk','Records escalation desk','Pharmacy follow-up desk'] as const;
type Team=typeof teamOptions[number];
type Selection=Readonly<{role:Role;team:Team}>;
type Revision=Readonly<{revision:number;nonce:string;role:Role;team:Team;previous:string|null;reviewRevision:number}>;
type Ledger=Readonly<{schema:'operational-routing-v1';scope:string;base:string;revisions:readonly Revision[]}>;
export type RouteEnvelope=Readonly<{scope:Scope; baseline:Routing}>;
export type RouteView=Readonly<{revision:number;active:Routing;history:readonly Revision[]}>;
export type RoutePreview=Readonly<Selection & {scope:string; baseline:string; currentCanonical:string; expected:number;
 previous:string|null;nonce:string;reviewRevision:number}>;

const validRole=(role:unknown):role is Role=>(routeNames as readonly unknown[]).includes(role);
const validTeam=(team:unknown):team is Team=>(teamOptions as readonly unknown[]).includes(team);
const validNonce=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const validRevision=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const plainKeys=(o:object,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const scopeKey=(scope:Scope)=>JSON.stringify([scope.caseId,scope.organization,scope.policy]);
const maxRevisions=24;

function validate(env:RouteEnvelope,data:unknown): Ledger|null {
 if(data===undefined)return null;
 if(env.baseline.status!=='bound')throw Error('This case has no qualified baseline routing.');
 const raw=data as Partial<Ledger>;
 const hold=()=>{throw Error('Saved routing does not match this case or policy. Use manual coordination until the local record is checked.');};
 if(!raw||typeof raw!=='object'||!plainKeys(raw,['schema','scope','base','revisions'])||raw.schema!=='operational-routing-v1'||
  raw.scope!==scopeKey(env.scope)||raw.base!==env.baseline.canonical||!Array.isArray(raw.revisions)||!raw.revisions.length||raw.revisions.length>maxRevisions)return hold();
 const previous=new Map<string,string>();const seen=new Set<string>();
 for(const [index,row] of raw.revisions.entries()){
  if(!row||typeof row!=='object'||!plainKeys(row,['revision','nonce','role','team','previous','reviewRevision'])||row.revision!==index+1||!validNonce(row.nonce)||seen.has(row.nonce)||
   !validRole(row.role)||!validTeam(row.team)||!validRevision(row.reviewRevision)||
   row.previous!==(previous.get(row.role)??env.baseline.team(row.role))||row.team===row.previous)return hold();
  seen.add(row.nonce);previous.set(row.role,row.team);
 }
 return raw as Ledger;
}
export function routeView(env:RouteEnvelope,data?:unknown):RouteView {
 const ledger=validate(env,data);
 const baseline=env.baseline;
 if(!ledger||baseline.status!=='bound')return {revision:0,active:baseline,history:[]};
 const current=new Map<string,string>();
 for(const change of ledger.revisions)current.set(change.role,change.team);
 const revision=ledger.revisions.length;
 return {revision,history:ledger.revisions,active:{status:'bound',id:baseline.id,version:baseline.version,localRevision:revision,
  canonical:JSON.stringify(['enterprise-routing-v1',baseline.canonical,ledger.scope,
   ledger.revisions.map(r=>[r.nonce,r.role,r.previous,r.team,r.reviewRevision])]),
  team:owner=>current.get(owner)??baseline.team(owner)}};
}
export function previewRoute(env:RouteEnvelope,current:RouteView,choice:Selection,reviewRevision:number,nonce:string=crypto.randomUUID()):RoutePreview {
 if(env.baseline.status!=='bound'||current.active.status!=='bound'||!validRole(choice.role)||!validTeam(choice.team)||!validRevision(reviewRevision)||!validNonce(nonce))throw Error('Choose a supported operational role and team to preview.');
 if(current.revision>=maxRevisions)throw Error('The practice revision limit is reached. Coordinate with the responsible team manually.');
 const previous=current.active.team(choice.role);
 if(choice.team===previous)throw Error('This team is already assigned. Choose a different team.');
 return Object.freeze({role:choice.role,team:choice.team,scope:scopeKey(env.scope),baseline:env.baseline.canonical,currentCanonical:current.active.canonical,
  expected:current.revision,previous,nonce,reviewRevision});
}
export function applyRoute(env:RouteEnvelope,data:unknown,draft:RoutePreview,reviewRevision:number):Ledger {
 const current=routeView(env,data);
 if(!draft||env.baseline.status!=='bound'||draft.scope!==scopeKey(env.scope)||draft.baseline!==env.baseline.canonical)throw Error('This routing preview belongs to a different case or policy.');
 if(current.active.status!=='bound'||current.active.canonical!==draft.currentCanonical||current.revision!==draft.expected||reviewRevision!==draft.reviewRevision)throw Error('Another change superseded this routing preview. Reopen the case and preview again.');
 const reviewed=previewRoute(env,current,draft,reviewRevision,draft.nonce);
 if(reviewed.previous!==draft.previous||current.history.some(r=>r.nonce===draft.nonce))throw Error('This routing preview is invalid or already used.');
 return {schema:'operational-routing-v1',scope:draft.scope,base:draft.baseline,revisions:[...current.history,
  {revision:current.revision+1,nonce:reviewed.nonce,role:reviewed.role,previous:reviewed.previous,team:reviewed.team,reviewRevision}]};
}
export function sameRouting(a:Routing,b:Routing){
 return a.status==='bound'&&b.status==='bound'?a.canonical===b.canonical:
  a.status==='hold'&&b.status==='hold'&&a.reason===b.reason;
}
