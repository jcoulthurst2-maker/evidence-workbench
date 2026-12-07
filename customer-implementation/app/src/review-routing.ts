// Operational routing only. No patient records, policy definitions, reviewer
// authority or arbitrary executable rules are accepted by this boundary.
export const routeNames = [
  'Treating team', 'Pharmacy reconciliation team', 'Clinical records team',
] as const;
type Role = typeof routeNames[number];
type Scope = Readonly<{caseId:string; organization:string; policy:string}>;
type Binding = Scope & Readonly<{protocolId:string; version:number}>;
type Profile = Readonly<{
  id:string; organization:string; version:number; lifecycle:'qualified-fixture'|'retired';
  teams:Readonly<Partial<Record<Role,string>>>;
}>;

const profiles:readonly Profile[] = [
  {id:'NORTHSTAR-REQUESTS',organization:'Synthetic Northstar Access Clinic',version:1,lifecycle:'retired',
   teams:{'Clinical records team':'Records intake'}},
  {id:'NORTHSTAR-REQUESTS',organization:'Synthetic Northstar Access Clinic',version:2,lifecycle:'qualified-fixture',
   teams:{'Treating team':'Therapy documentation desk','Clinical records team':'Records intake',
    'Pharmacy reconciliation team':'Medication reconciliation desk'}},
  {id:'EASTFIELD-REQUESTS',organization:'Synthetic Eastfield Access Clinic',version:1,lifecycle:'qualified-fixture',
   teams:{'Treating team':'Continuity desk','Clinical records team':'Monitoring records desk'}},
  {id:'HARBORSIDE-REQUESTS',organization:'Synthetic Harborside Access Clinic',version:1,lifecycle:'qualified-fixture',
   teams:{'Clinical records team':'Documentation intake','Pharmacy reconciliation team':'Pharmacy history desk'}},
];
const bindings:readonly Binding[] = [
  {caseId:'pa-2401',organization:'Synthetic Northstar Access Clinic',policy:'PA-DEMO-01 v1',protocolId:'NORTHSTAR-REQUESTS',version:2},
  {caseId:'pa-2402',organization:'Synthetic Eastfield Access Clinic',policy:'PA-DEMO-02 v1',protocolId:'EASTFIELD-REQUESTS',version:1},
  {caseId:'pa-2403',organization:'Synthetic Harborside Access Clinic',policy:'PA-DEMO-03 v1',protocolId:'HARBORSIDE-REQUESTS',version:1},
];

type Hold = Readonly<{status:'hold'; reason:string}>;
type Bound = Readonly<{status:'bound'; id:string; version:number; localRevision?:number; canonical:string; team:(owner:string)=>string|null}>;
export type Routing = Hold|Bound;
const safeLabel=(label:unknown):label is string=>typeof label==='string'&&/^[A-Za-z][A-Za-z0-9 /-]{2,47}$/.test(label);
const hold=(reason:string):Hold=>({status:'hold',reason});

export function resolveRouting(scope:Scope, assigned:readonly Binding[]=bindings, available:readonly Profile[]=profiles):Routing {
  // Duplicate assignments are ambiguous, even if one happens to match.
  const candidates=assigned.filter(b=>b.caseId===scope.caseId);
  if(candidates.length!==1)return hold('Routing assignment missing or ambiguous. Confirm the responsible team manually.');
  const [b]=candidates;
  if(b.organization!==scope.organization||b.policy!==scope.policy)return hold('Routing scope changed. Confirm the responsible team before using this draft.');
  if(!/^[A-Z][A-Z0-9-]{2,35}$/.test(b.protocolId)||!Number.isSafeInteger(b.version)||b.version<1)return hold('Routing version is invalid. Confirm the responsible team manually.');
  const exact=available.filter(p=>p.id===b.protocolId&&p.organization===scope.organization&&p.version===b.version);
  if(exact.length!==1||exact[0].lifecycle!=='qualified-fixture')return hold('Pinned routing version unavailable or retired. Confirm the responsible team manually.');
  const p=exact[0], entries=Object.entries(p.teams);
  if(entries.some(([owner,label])=>!(routeNames as readonly string[]).includes(owner)||!safeLabel(label)))
    return hold('Routing profile contains an unsupported team. Confirm the responsible team manually.');
  // No configured queue may replace the treating clinician's specialist review.
  const routes=new Map<string,string>(entries as [string,string][]);
  const canonical=JSON.stringify(['review-routing-v1',b.caseId,b.organization,b.policy,p.id,p.version,
    routeNames.filter(role=>routes.has(role)).map(role=>[role,routes.get(role)])]);
  return {status:'bound',id:p.id,version:p.version,canonical,team:(owner:string)=>routes.get(owner)??null};
}
export const routingLabel=(r:Routing)=>r.status==='bound'?r.id+' v'+r.version+(r.localRevision?' / local r'+r.localRevision:''):'Routing on hold';
