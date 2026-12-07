import type { Passage, Source } from './domain.ts';
import {boundAuthorizationSources,sourceRole} from './authorization-profile.ts';
import type {SourceRole} from './authorization-profile.ts';

export type PortfolioValue = string | number | boolean;
export type FindingKind = 'duration-days' | 'workload-score' | 'document-presence' | 'verified-date' | 'structured-text' | 'manual-review';
export type FindingStatus = 'supported' | 'contradicted' | 'missing' | 'ambiguous' | 'conflict' | 'unsupported';
export type RequirementStatus = 'met' | 'unmet' | 'undetermined';
export type FindingSpec = Readonly<{
  id: string; label: string; kind: FindingKind; assertion: PortfolioValue; requirementLabel: string;
  rule: Readonly<{ op: 'at-least' | 'on-or-before' | 'equals' | 'present'; value: PortfolioValue }>;
  sourceTypes?: readonly SourceRole[];
  allowedValues?: readonly string[];
}>;
export type CaseSpec = Readonly<{
  id: string; title: string; description: string;
  profile?: 'authorization-demo-v1';
  documents: readonly Readonly<{ id: string; name: string; url: string; optional?: boolean }>[];
  findings: readonly FindingSpec[];
}>;
type AuditStamp = Readonly<{ revision: number; reason: string; at: string; fingerprint: string }>;
export type CorrectionAction = AuditStamp & Readonly<{
  type: 'correct'; findingId: string; previous: PortfolioValue; value: PortfolioValue;
}>;
export type ReviewAction = AuditStamp & Readonly<{ type: 'review' | 'review-open' }>;
export type CaseNoteAction = AuditStamp & Readonly<{ type: 'note' }>;
export type SourceChangeAction = AuditStamp & Readonly<{ type: 'sources-changed'; previousFingerprint: string; addedSourceIds: readonly string[]; removedSourceIds: readonly string[]; replacedSourceIds: readonly string[] }>;
export type PortfolioAction = CorrectionAction | ReviewAction | CaseNoteAction | SourceChangeAction;
type Expectations = Readonly<{ expectedRevision?: number; expectedFingerprint?: string }>;
export type CaseActionRequest = Expectations & (
  | Readonly<{ type: 'correct'; findingId: string; value: PortfolioValue; reason: string }>
  | Readonly<{ type: 'review' | 'review-open' | 'note'; reason: string }>
);
export type PortfolioEvidence = Readonly<{
  sourceId: string; sha256: string; page: number; index: number;
  excerpt: string; box: Passage['box'];
}>;
export type PortfolioFinding = Readonly<{
  id: string; label: string; kind: FindingKind; original: PortfolioValue; current: PortfolioValue;
  documented: PortfolioValue | null; status: FindingStatus; requirement: RequirementStatus;
  evidence: readonly PortfolioEvidence[]; requirementLabel: string;
}>;
export type CaseInspection = Readonly<{
  caseId: string; revision: number; fingerprint: string; issues: readonly string[];
  disposition: 'review required' | 'reviewed'; findings: readonly PortfolioFinding[];
  review: Readonly<{ status: 'not-reviewed' | 'reviewed' | 'recorded-open' | 'stale'; action: ReviewAction | null }>;
}>;

const document = (id: string, name: string, optional = false) =>
  ({ id, name, url: 'worklist/' + id + '.pdf', ...(optional ? {optional} : {}) });
const days = (assertion: number, minimum: number): FindingSpec => ({
  id: 'duration', label: 'Observation duration', kind: 'duration-days', assertion,
  rule: {op:'at-least',value:minimum}, requirementLabel: `At least ${minimum} documented days`,
});
const score = (assertion: number, minimum: number): FindingSpec => ({
  id: 'score', label: 'Workload readiness score', kind: 'workload-score', assertion,
  rule: {op:'at-least',value:minimum}, requirementLabel: `Administrative QA score at least ${minimum} out of 100`,
});
const acknowledgment = (assertion: boolean): FindingSpec => ({
  id:'acknowledgment', label:'Intake acknowledgment', kind:'document-presence', assertion,
  rule:{op:'equals',value:true}, requirementLabel:'Intake acknowledgment marked filed in the source register',
});
const handoff = (assertion: string, deadline: string): FindingSpec => ({
  id:'handoff-date', label:'Verified handoff date', kind:'verified-date', assertion,
  rule:{op:'on-or-before',value:deadline}, requirementLabel:`Documented handoff no later than ${deadline}`,
});
export const caseSpecs: readonly CaseSpec[] = [
  {id:'intake-timeline',title:'Intake timeline',description:'Check an onboarding record against the original administrative assertions.',
    documents:[document('intake-timeline','Fictional onboarding source')],
    findings:[days(21,14),score(76,70),acknowledgment(true)]},
  {id:'workload-handoff',title:'Workload handoff',description:'Review a staffing handoff and separate a documentation discrepancy from a missed threshold.',
    documents:[document('workload-handoff','Fictional staffing worksheet')],
    findings:[days(28,21),score(78,60),handoff('2026-11-07','2026-11-10')]},
  {id:'register-triage',title:'Register triage',description:'Inspect a packet with competing entries and missing documentation. Do not choose a preferred source blindly.',
    documents:[document('register-primary','Fictional intake register'),document('register-secondary','Fictional parallel worksheet'),
      document('register-verified-replacement','Fictional replacement register',true)],
    findings:[days(15,10),score(82,75),acknowledgment(true),handoff('2026-11-14','2026-11-15')]},
];

const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const HASH = /^[a-f0-9]{64}$/;
const cleanReason = (value: string) => typeof value === 'string' && value.trim().length >= 5 &&
  value.trim().length <= 1000 && !/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(value);
function date(value: unknown): value is string {
  if(typeof value !== 'string' || !/^20\d{2}-\d\d-\d\d$/.test(value))return false;
  const [y,m,d]=value.split('-').map(Number);
  return m>=1&&m<=12&&d>=1&&d<=new Date(Date.UTC(y,m,0)).getUTCDate();
}
function validValue(kind: FindingKind, value: unknown): value is PortfolioValue {
  if (kind==='document-presence') return typeof value==='boolean';
  if (kind==='verified-date') return date(value);
  if(kind==='structured-text'||kind==='manual-review')return typeof value==='string'&&/^[A-Za-z][A-Za-z0-9 /'().-]{1,79}$/.test(value);
  return Number.isSafeInteger(value) && typeof value==='number' &&
    (kind==='duration-days' ? value>=1&&value<=366 : value>=0&&value<=100);
}

const integer = /^(0|[1-9]\d{0,2})$/;
function parseValue(kind: FindingKind, raw: string): PortfolioValue | null {
  let value: unknown = null;
  if (kind==='duration-days') {
    const match = /^(0|[1-9]\d{0,2}) (day|days)$/.exec(raw);
    if(match&&(match[1]==='1')===(match[2]==='day'))value=Number(match[1]);
  } else if (kind==='workload-score') {
    const match = /^(0|[1-9]\d{0,2})\/100$/.exec(raw);
    if(match && integer.test(match[1]))value=Number(match[1]);
  } else if (kind==='document-presence') {
    value = raw==='filed'?true:raw==='not filed'?false:null;
  } else if(kind!=='manual-review'){
    value=raw;
  }
  return validValue(kind,value)?value:null;
}

function ref(source: Source, p: Passage): PortfolioEvidence {
  return {sourceId:source.id,sha256:source.sha256,page:p.page,index:p.index,excerpt:p.text,box:[...p.box]};
}
function goodPassage(p: Passage, pages: number) {
  return Number.isInteger(p.page)&&p.page>=1&&p.page<=pages&&Number.isInteger(p.index)&&p.index>=0&&
    typeof p.text==='string'&&p.text.length>0&&p.text.length<=500&&Array.isArray(p.box)&&p.box.length===4&&
    p.box.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&p.box[2]>0&&p.box[3]>0&&
    p.box[0]+p.box[2]<=1.0001&&p.box[1]+p.box[3]<=1.0001;
}

function checkSources(spec: CaseSpec, sources: readonly Source[]) {
  const issues: string[] = [], qualified: Source[] = [];
  const seenIds = new Set<string>(), seenBytes = new Set<string>();
  if (sources.length > 12) return {qualified,issues:['Use no more than 12 documents in one worklist case.']};
  for (const s of sources) {
    if(!ID.test(s.id)||!HASH.test(s.sha256)||!(s.bytes instanceof Uint8Array)||s.bytes.length===0||
       s.bytes.length>20*1024*1024||!Number.isInteger(s.pages)||s.pages<1||s.pages>50||
       !Array.isArray(s.passages)||s.passages.length===0||s.passages.length>20000) {
      issues.push('A source is missing a supported PDF identity or readable text.');continue;
    }
    if(seenIds.has(s.id)||seenBytes.has(s.sha256)){
      issues.push('A source is duplicated. Remove the duplicate before review.');continue;
    }
    seenIds.add(s.id);seenBytes.add(s.sha256);
    const seenLocators=new Set<string>(), pages=new Map<number,string[]>();
    let valid=true;
    for (const p of s.passages) {
      const locator=`${p.page}:${p.index}`;
      if(!goodPassage(p,s.pages)||seenLocators.has(locator)){valid=false;break;}
      seenLocators.add(locator);
      let headings=pages.get(p.page);
      if(!headings){headings=[];pages.set(p.page,headings);}
      if(/^WORKLIST CASE(?:\b|:)/i.test(p.text))headings.push(p.text);
    }
    if(!valid||pages.size!==s.pages||[...pages.values()].some(h=>h.length!==1||h[0]!==`WORKLIST CASE: ${spec.id}`)){
      issues.push('A source has an unsupported passage layout or does not identify this exact case on every page.');continue;
    }
    qualified.push(s);
  }
  if(spec.profile==='authorization-demo-v1'){
    const bound=boundAuthorizationSources(spec,qualified);
    return {qualified:bound.qualified,issues:[...issues,...bound.issues]};
  }
  return {qualified,issues};
}

function evaluateRequirement(f: FindingSpec, documented: PortfolioValue | null): RequirementStatus {
  if (documented===null) return 'undetermined';
  if(f.rule.op==='present')return 'met';
  let met: boolean;
  if(f.rule.op==='at-least'&&typeof documented==='number'&&typeof f.rule.value==='number')met=documented>=f.rule.value;
  else if(f.rule.op==='on-or-before'&&date(documented)&&date(f.rule.value))met=documented<=f.rule.value;
  else if(f.rule.op==='equals')met=documented===f.rule.value;
  else return 'undetermined';
  return met?'met':'unmet';
}

function observe(f: FindingSpec, sources: readonly Source[], current: PortfolioValue, roles: ReadonlyMap<string,SourceRole|undefined>): PortfolioFinding {
  const records: {value: PortfolioValue | null; evidence: PortfolioEvidence}[] = [];
  for(const s of sources){
    if(f.sourceTypes&&!f.sourceTypes.includes(roles.get(s.id)!))continue;
    for(const p of s.passages){
    const colon=p.text.indexOf(':');
    const sameField=colon>=0 && p.text.slice(0,colon).trim().toLowerCase()===f.label.toLowerCase();
    // Recognize our field mention but never interpret a nested, malformed or partial value.
    if(!sameField && p.text.toLowerCase()!==f.label.toLowerCase() &&
       !p.text.toLowerCase().startsWith(f.label.toLowerCase()+' '))continue;
    const prefix=f.label+': ';
    const value=p.text.startsWith(prefix)?parseValue(f.kind,p.text.slice(prefix.length)):null;
    records.push({value:f.allowedValues&&!(typeof value==='string'&&f.allowedValues.includes(value))?null:value,evidence:ref(s,p)});
  }}
  const valid=records.filter(r=>r.value!==null);
  const values=new Set(valid.map(r=>r.value));
  let status: FindingStatus;
  let documented: PortfolioValue | null=null;
  if (values.size>1)status='conflict';
  else if (!records.length)status='missing';
  else if(valid.length!==records.length)status='unsupported';
  else if(valid.length>1)status='ambiguous';
  else { documented=valid[0].value;status=documented===current?'supported':'contradicted'; }
  return {id:f.id,label:f.label,kind:f.kind,original:f.assertion,current,documented,status,
    requirement:evaluateRequirement(f,documented),evidence:records.map(r=>r.evidence),requirementLabel:f.requirementLabel};
}

function caseFingerprint(spec: CaseSpec, sources: readonly Source[]) {
  // Byte digests are calculated by the original hardened PDF intake, not by
  // the user or by the rules. Include source IDs and case rule definitions to
  // make source replacement/retirement or a rule change stale a prior review.
  return JSON.stringify(['portfolio-v1',spec.id,
    spec.findings.map(f=>spec.profile?[f.id,f.kind,f.assertion,f.rule.op,f.rule.value,f.sourceTypes,f.allowedValues]:[f.id,f.kind,f.assertion,f.rule.op,f.rule.value]),
    sources.map(s=>[s.id,s.sha256]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
}

export function inspectCase(spec: CaseSpec, sources: readonly Source[], actions: readonly PortfolioAction[] = []): CaseInspection {
  const fingerprint=caseFingerprint(spec,sources);
  const {qualified,issues}=checkSources(spec,sources);
  const current=new Map(spec.findings.map(f=>[f.id,f.assertion]));
  let revision=0, lastReview: ReviewAction | null=null, latestEvidenceChange=0;
  for(const a of actions){
    if(!a||a.revision!==revision+1||!cleanReason(a.reason)||typeof a.fingerprint!=='string'||
       typeof a.at!=='string'||!Number.isFinite(Date.parse(a.at)))throw Error('This review history is invalid.');
    if(a.type==='correct'){
      const f=spec.findings.find(f=>f.id===a.findingId);
      if(!f||!validValue(f.kind,a.value)||a.previous!==current.get(f.id)||a.previous===a.value)throw Error('This correction history is invalid.');
      current.set(f.id,a.value);latestEvidenceChange=a.revision;
    } else if(a.type==='review'||(a.type==='review-open'&&spec.profile)) lastReview=a;
    else if(a.type==='note'&&spec.profile){ /* A note neither verifies a fact nor changes a requirement. */ }
    else if(a.type==='sources-changed'){
      const entries=[a.addedSourceIds,a.removedSourceIds,a.replacedSourceIds];
      if(typeof a.previousFingerprint!=='string'||a.previousFingerprint===a.fingerprint||
         !entries.every(ids=>Array.isArray(ids)&&ids.every(id=>typeof id==='string'&&ID.test(id)))||
         !entries.some(ids=>ids.length))throw Error('This source history is invalid.');
      latestEvidenceChange=a.revision;
    }
    else throw Error('This review history is invalid.');
    revision=a.revision;
  }
  const roles=new Map(spec.profile?qualified.map(s=>[s.id,sourceRole(s,spec)] as const):[]);
  const findings=spec.findings.map(f=>observe(f,spec.profile&&issues.length?[]:qualified,current.get(f.id)!,roles));
  const ready=issues.length===0&&findings.every(f=>f.status==='supported'&&(!spec.profile||f.requirement==='met'));
  const currentReview=lastReview!==null && lastReview.fingerprint===fingerprint && lastReview.revision>latestEvidenceChange;
  const fresh=ready&&currentReview&&lastReview?.type==='review';
  const openReview=!!spec.profile&&issues.length===0&&currentReview&&lastReview?.type==='review-open';
  return {caseId:spec.id,revision,fingerprint,findings,issues,
    disposition:fresh?'reviewed':'review required',
    review:{status:fresh?'reviewed':openReview?'recorded-open':lastReview?'stale':'not-reviewed',action:lastReview}};
}

export function applyCaseAction(spec: CaseSpec, sources: readonly Source[], actions: readonly PortfolioAction[], requested: CaseActionRequest): readonly PortfolioAction[] {
  const result=inspectCase(spec,sources,actions);
  if ((requested.expectedRevision!==undefined&&requested.expectedRevision!==result.revision)||
      (requested.expectedFingerprint!==undefined&&requested.expectedFingerprint!==result.fingerprint))throw Error('The case changed. Inspect the current evidence again.');
  if(!cleanReason(requested.reason))throw Error('Enter a review reason between 5 and 1,000 characters.');
  if(result.issues.length)throw Error('Resolve source or case-scope problems before recording a review action.');
  const audit={revision:result.revision+1,reason:requested.reason.trim(),at:new Date().toISOString(),fingerprint:result.fingerprint};
  if(requested.type==='correct'){
    const finding=result.findings.find(f=>f.id===requested.findingId);
    if(!finding||finding.status!=='contradicted'||!validValue(finding.kind,requested.value)||requested.value!==finding.documented)
      throw Error('A correction must match a single supported source value. Do not guess.');
    return [...actions,{...audit,type:'correct',findingId:finding.id,previous:finding.current,value:requested.value}];
  }
  if(spec.profile&&requested.type==='note')return [...actions,{...audit,type:'note'}];
  if(spec.profile&&requested.type==='review-open'){
    if(result.review.status==='recorded-open'||result.review.status==='reviewed')throw Error('A review was already recorded for this revision.');
    return [...actions,{...audit,type:'review-open'}];
  }
  if(requested.type!=='review'||!result.findings.every(f=>f.status==='supported'&&(!spec.profile||f.requirement==='met')))throw Error('Resolve every documentation finding before marking this case reviewed.');
  if(result.review.status==='reviewed')throw Error('This exact finding and source revision is already reviewed.');
  return [...actions,{...audit,type:'review'}];
}

/** Record accepted source-set changes even when no finding values changed.
 * This keeps a prior review stale if an earlier source set is later restored.
 * Rejected replacements should leave both sources and audit records untouched.
 */
export function recordSourceChange(spec: CaseSpec, previous: readonly Source[], next: readonly Source[], actions: readonly PortfolioAction[], reason: string): readonly PortfolioAction[] {
  if(!cleanReason(reason))throw Error('Enter a source change reason between 5 and 1,000 characters.');
  const before=inspectCase(spec,previous,actions), after=inspectCase(spec,next,actions);
  if(after.issues.length)throw Error('The replacement has invalid, duplicated or different-case PDF evidence.');
  if(before.fingerprint===after.fingerprint)throw Error('The source set did not change.');
  const beforeById=new Map(previous.map(s=>[s.id,s.sha256])), afterById=new Map(next.map(s=>[s.id,s.sha256]));
  return [...actions,{type:'sources-changed',revision:before.revision+1,reason:reason.trim(),at:new Date().toISOString(),
    previousFingerprint:before.fingerprint,fingerprint:after.fingerprint,
    addedSourceIds:[...afterById.keys()].filter(id=>!beforeById.has(id)).sort(),
    removedSourceIds:[...beforeById.keys()].filter(id=>!afterById.has(id)).sort(),
    replacedSourceIds:[...beforeById].filter(([id,sha])=>afterById.has(id)&&afterById.get(id)!==sha).map(([id])=>id).sort()}];
}
