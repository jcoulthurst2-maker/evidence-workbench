import type {Source} from './domain.ts';
import {resolveRouting,routingLabel} from './review-routing.ts';
import {additionalAuthorizations} from './authorization-scenarios.ts';
import type {CaseSpec,FindingSpec,PortfolioFinding} from './portfolio-engine.ts';

export const roles=['order','clinical','therapy','pharmacy','correspondence','laboratory','policy','imported-summary'] as const;
export type SourceRole=typeof roles[number];
const documents=[
 ['pa-order','Medication order','order'],
 ['pa-clinical','Specialist progress note','clinical'],
 ['pa-therapy','Previous therapy record','therapy'],
 ['pa-pharmacy','Pharmacy reconciliation','pharmacy'],
 ['pa-correspondence','State of previous request','correspondence'],
 ['pa-policy','Fictional coverage policy · PA-DEMO-01 v1','policy'],
 ['pa-imported-summary','Original imported AI summary','imported-summary'],
] as const;
export const authorizationProfile={version:'authorization-demo-v1',policy:'PA-DEMO-01 v1',caseId:'pa-2401',alias:'SY-001',request:'Initial request',author:'Synthetic Northstar Access Clinic',received:'2026-12-01',courseId:'COURSE-SY-017'} as const;
const f=(id:string,label:string,kind:FindingSpec['kind'],assertion:FindingSpec['assertion'],rule:FindingSpec['rule'],requirementLabel:string,sourceTypes:readonly SourceRole[],allowedValues?:readonly string[]):FindingSpec=>
 ({id,label,kind,assertion,rule,requirementLabel,sourceTypes,allowedValues});
const min=(n:number)=>({op:'at-least' as const,value:n});
const equals=(value:FindingSpec['assertion'])=>({op:'equals' as const,value});
const present={op:'present' as const,value:true};
export const authorizationSpec:CaseSpec={
 id:authorizationProfile.caseId, title:'Noverafin · Initial request',
 description:'Synthetic specialist request · SY-001 · Fictional Northstar plan',
 profile:authorizationProfile.version,
 documents:documents.map(([id,name])=>({id,name,url:'worklist/'+id+'.pdf'})),
 findings:[
  f('duration','Previous therapy duration','duration-days',120,min(90),'R-03 · At least 90 documented days',['therapy']),
  f('previous-medicine','Previous medicine','structured-text','Averemil',present,'R-04 · One reconciled name for the previous therapy',['therapy','pharmacy'],['Averemil','Veladine','Taluvin']),
  f('lab','Signed laboratory report','document-presence',true,equals(true),'R-05 · Source reports signed report filed; no values inferred',['laboratory']),
  f('narrative','Medical necessity opinion','manual-review','Established by AI',present,'R-06 · Manual specialist review of signed clinician rationale',['clinical']),
  f('medication','Requested medication','structured-text','Noverafin',equals('Noverafin'),'R-01 · Requested medication documented in the order',['order'],['Noverafin','Taluvin']),
  f('diagnosis','Diagnosis','structured-text','Luminara inflammatory syndrome',equals('Luminara inflammatory syndrome'),'R-02 · Explicit diagnosis in the specialist note',['clinical'],['Luminara inflammatory syndrome','Luminara inflammatory syndrome not confirmed']),
  f('outcome','Previous therapy outcome','structured-text','Stopped after limited response',present,'R-07 · Prior outcome documented by the treating team',['therapy'],['Stopped after limited response','Completed and tolerated','Stopped because of adverse effects']),
  f('correspondence','Previous request status','structured-text','Returned for missing evidence',present,'R-08 · Previous request status documented',['correspondence'],['Returned for missing evidence','New request without prior correspondence','Prior request closed without decision']),
 ],
};
export type AuthorizationRegistration=Readonly<{
 spec:CaseSpec;
 metadata:Readonly<{version:'authorization-demo-v1';policy:string;caseId:string;alias:string;request:string;author:string;received:string;courseId:string}>;
 documents:readonly (readonly [string,string,SourceRole])[];
 requests:(f:PortfolioFinding)=>{owner:string;request:string}|null;
 sample?:string;
}>;
const initial:AuthorizationRegistration={spec:authorizationSpec,metadata:authorizationProfile,documents,requests:initialRequest,sample:'pa-sample-laboratory.pdf'};
export const authorizations:readonly AuthorizationRegistration[]=[initial,...additionalAuthorizations];
export function authorizationFor(spec:CaseSpec){return authorizations.find(r=>r.spec.id===spec.id);}

export const paintAssertion=(spec:FindingSpec)=>spec.kind==='duration-days'?`${spec.assertion} days`:spec.kind==='document-presence'?(spec.assertion?'filed':'not filed'):String(spec.assertion);
export function sourceRole(source:Source,spec:CaseSpec=authorizationSpec):SourceRole|undefined {
 const record=authorizationFor(spec);if(!record)return;
 const byPage=new Map<number,{synthetic:number;alias:number;role:string[];courses:string[]}>();
 for(const p of source.passages){
  const data=byPage.get(p.page)??{synthetic:0,alias:0,role:[],courses:[]};
  if(/^SYNTHETIC DEMONSTRATION(?:\b|:)/i.test(p.text))data.synthetic+=p.text==='SYNTHETIC DEMONSTRATION: NO REAL PATIENT DATA'?1:10;
  if(/^PATIENT ALIAS(?:\b|:)/i.test(p.text))data.alias+=p.text==='PATIENT ALIAS: '+record.metadata.alias?1:10;
  if(/^SOURCE TYPE(?:\b|:)/i.test(p.text))data.role.push(p.text.startsWith('SOURCE TYPE: ')?p.text.slice(13):'');
  if(/^COURSE ID(?:\b|:)/i.test(p.text))data.courses.push(p.text);
  byPage.set(p.page,data);
 }
 const p=[...byPage.values()];
 const role=p[0]?.role[0] as SourceRole;
 if(p.length!==source.pages||!roles.includes(role)||!p.every(x=>x.synthetic===1&&x.alias===1&&x.role.length===1&&x.role[0]===role))return;
 if((role==='therapy'||role==='pharmacy')&&!p.every(x=>x.courses.length===1&&x.courses[0]==='COURSE ID: '+record.metadata.courseId))return;
 const expected=record.documents.find(([id])=>id===source.id)?.[2];
 if(expected?expected!==role:['order','policy','imported-summary'].includes(role))return;
 return role;
}
export function boundAuthorizationSources(spec:CaseSpec,sources:readonly Source[]){
 const issues:string[]=[], qualified:Source[]=[];
 const record=authorizationFor(spec);
 if(!record)return {qualified,issues:['This authorization profile is not registered.']};
 for(const s of sources){if(!sourceRole(s,spec)){issues.push('Source has a missing or different synthetic case marker, patient alias, document type, or prior course identity.');continue;}qualified.push(s);}
 for(const [id,,role] of record.documents){if(!qualified.some(s=>s.id===id&&sourceRole(s,spec)===role))issues.push('One of the required original case files is unavailable: '+id+'.');}
 const policy=qualified.find(s=>s.id===record.documents.find(d=>d[2]==='policy')?.[0]), imported=qualified.find(s=>s.id===record.documents.find(d=>d[2]==='imported-summary')?.[0]);
 const exact=(s:Source|undefined,t:string)=>s?.passages.filter(p=>p.text===t).length===1;
 if(!exact(policy,'POLICY VERSION: '+record.metadata.policy)||!spec.findings.every(f=>exact(policy,f.requirementLabel)&&policy?.passages.filter(p=>p.text.startsWith(f.requirementLabel.slice(0,4)+' ')).length===1))issues.push('Fictional policy version or rule labels do not match the qualified demonstration. Do not use the matrix.');
 if(!exact(imported,'SUMMARY PROVENANCE: Imported synthetic AI fixture; unverified at intake')||!spec.findings.every(f=>exact(imported,'AI ' + f.label + ': '+paintAssertion(f))&&imported?.passages.filter(p=>p.text.toLowerCase().startsWith(('AI '+f.label+':').toLowerCase())).length===1))issues.push('Original AI summary does not match the retained import. Do not substitute a different assertion.');
 return {qualified,issues};
}
export function authorizationRouteScope(spec:CaseSpec){
 const m=authorizationFor(spec)?.metadata;
 return {caseId:spec.id,organization:m?.author??'',policy:m?.policy??''};
}
export function authorizationRouting(spec:CaseSpec){return resolveRouting(authorizationRouteScope(spec));}
export {routingLabel};
export function documentationRequest(f:PortfolioFinding,spec:CaseSpec=authorizationSpec,routing=authorizationRouting(spec)){
 // A factual correction is not a request for another clinical document.
 if(f.status==='contradicted'&&f.documented!==null&&f.requirement==='met')return null;
 const request=authorizationFor(spec)?.requests(f);
 if(!request)return null;
 return {...request,team:routing.status==='bound'?routing.team(request.owner):null};
}
function initialRequest(f:PortfolioFinding):{owner:string;request:string}|null {
 if(f.status==='supported'&&f.requirement==='met')return null;
 if(f.id==='duration')return {owner:'Treating team',request:'Provide a signed course log with start/stop dates and any gaps for the previous therapy. The current record documents '+(f.documented==null?'no single supported duration':f.documented+' days')+'; the fictional requirement is 90 days. Do not count dispensing as completed therapy.'};
 if(f.id==='previous-medicine')return {owner:'Pharmacy reconciliation team',request:'Reconcile the prior medicine named in both cited sources. Provide a signed correction identifying the same course, with product and dates.'};
 if(f.id==='lab')return {owner:'Clinical records team',request:'Provide the signed laboratory report and date, or document that it is unavailable. Do not infer a result.'};
 if(f.id==='narrative')return {owner:'Treating clinician / specialist',request:'Supply the signed clinician rationale for manual specialist review. Evidence cannot establish medical necessity or clinical appropriateness.'};
 return {owner:'Document owner',request:'Provide one attributable, readable and unambiguous source entry for '+f.label.toLowerCase()+'.'};
}
