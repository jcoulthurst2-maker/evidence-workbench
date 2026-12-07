import type {AuthorizationRegistration,SourceRole} from './authorization-profile.ts';
import type {FindingSpec,PortfolioFinding} from './portfolio-engine.ts';

/** These two single-case scopes are synthetic, not real policies or clinical pathways. */
const renewalSources=[
 ['pa-renewal-order','Renewal medication order','order'],
 ['pa-renewal-clinical','Renewal specialist follow-up','clinical'],
 ['pa-renewal-therapy','Current course record','therapy'],
 ['pa-renewal-pharmacy','Dispensing note','pharmacy'],
 ['pa-renewal-correspondence','Renewal intake correspondence','correspondence'],
 ['pa-renewal-policy','Fictional renewal policy · PA-DEMO-02 v1','policy'],
 ['pa-renewal-imported','Original imported renewal summary','imported-summary'],
] as const satisfies readonly (readonly [string,string,SourceRole])[];
const deniedSources=[
 ['pa-denied-order','Original medication order','order'],
 ['pa-denied-clinical','Treating clinician note','clinical'],
 ['pa-denied-therapy','Previous course history','therapy'],
 ['pa-denied-pharmacy','Dispensing reconciliation record','pharmacy'],
 ['pa-denied-correspondence','Original fictional denial letter','correspondence'],
 ['pa-denied-policy','Fictional review policy · PA-DEMO-03 v1','policy'],
 ['pa-denied-imported','Original imported denial summary','imported-summary'],
] as const satisfies readonly (readonly [string,string,SourceRole])[];
const F=(id:string,label:string,kind:FindingSpec['kind'],assertion:FindingSpec['assertion'],rule:FindingSpec['rule'],requirementLabel:string,sourceTypes:readonly SourceRole[],allowedValues?:readonly string[]):FindingSpec=>
 ({id,label,kind,assertion,rule,requirementLabel,sourceTypes,allowedValues});
const Eq=(value:FindingSpec['assertion'])=>({op:'equals' as const,value});
const AtLeast=(value:number)=>({op:'at-least' as const,value});
const By=(value:string)=>({op:'on-or-before' as const,value});
const Present={op:'present' as const,value:true};
const records=(items:readonly (readonly [string,string,SourceRole])[])=>items.map(([id,name])=>({id,name,url:'worklist/'+id+'.pdf'}));
const generic=(f:PortfolioFinding)=>({owner:'Document owner',request:'Provide one readable, attributable source entry for '+f.label.toLowerCase()+'.'});
const open=(f:PortfolioFinding)=>f.status!=='supported'||f.requirement!=='met';

export const additionalAuthorizations:readonly AuthorizationRegistration[]=[
 {
  metadata:{version:'authorization-demo-v1',policy:'PA-DEMO-02 v1',caseId:'pa-2402',alias:'SY-002',request:'Renewal preparation',author:'Synthetic Eastfield Access Clinic',received:'2026-12-04',courseId:'COURSE-SY-018'},
  documents:renewalSources,sample:'pa-renewal-lab-supplement.pdf',
  spec:{id:'pa-2402',title:'Serevanta · Renewal',description:'Synthetic continuity review · SY-002 · Fictional Eastfield plan',profile:'authorization-demo-v1',
   documents:records(renewalSources),findings:[
    F('duration','Current treatment duration','duration-days',120,AtLeast(120),'R-03 · At least 120 documented days in this course',['therapy']),
    F('outcome','Current treatment outcome','structured-text','Improvement reported',Eq('Improvement reported'),'R-04 · Follow-up note reports a documented improvement',['clinical'],['Improvement reported','No improvement reported']),
    F('lab','Signed monitoring report','document-presence',true,Eq(true),'R-05 · Source reports monitoring report filed; no lab value inferred',['laboratory']),
    F('followup-date','Recorded follow-up date','verified-date','2026-12-01',By('2026-12-01'),'R-06 · Follow-up documented by 2026-12-01',['clinical']),
    F('medication','Requested medication','structured-text','Serevanta',Eq('Serevanta'),'R-01 · Requested medication documented in the renewal order',['order'],['Serevanta','Teruvan']),
    F('diagnosis','Diagnosis','structured-text','Orvena inflammatory syndrome',Eq('Orvena inflammatory syndrome'),'R-02 · Explicit diagnosis in the follow-up note',['clinical'],['Orvena inflammatory syndrome','Orvena inflammatory syndrome not confirmed']),
    F('correspondence','Renewal intake status','structured-text','Pending supporting records',Present,'R-07 · Renewal intake status from the correspondence',['correspondence'],['Pending supporting records','Administrative review scheduled']),
   ]},
  requests(f){
   if(!open(f))return null;
   if(f.id==='duration'){
    if(f.documented!=null&&f.requirement==='met')return null;
    return {owner:'Treating team',request:'Provide one attributable course log with the documented duration. Do not infer continuous use from the dispensing note.'};
   }
   if(f.id==='outcome')return {owner:'Treating clinician',request:'Provide an attributable follow-up entry reconciling the outcome. The current note reports no improvement; readiness and treatment decisions remain for human review.'};
   if(f.id==='lab')return {owner:'Clinical records team',request:'Attach the signed monitoring report or document its unavailability. The workbench checks the source-reported filing status, not a signature or test value.'};
   if(f.id==='followup-date')return {owner:'Clinical records team',request:'Locate a contemporaneous follow-up note dated on or before the fictional cutoff or document the available date without backdating it.'};
   return generic(f);
  },
 },
 {
  metadata:{version:'authorization-demo-v1',policy:'PA-DEMO-03 v1',caseId:'pa-2403',alias:'SY-003',request:'Post-denial documentation review',author:'Synthetic Harborside Access Clinic',received:'2026-12-05',courseId:'COURSE-SY-019'},
  documents:deniedSources,sample:'pa-denied-lab-supplement.pdf',
  spec:{id:'pa-2403',title:'Taluvin · Denial follow-up',description:'Synthetic prior determination · SY-003 · Fictional Harborside plan',profile:'authorization-demo-v1',
   documents:records(deniedSources),findings:[
    F('denial-reason','Denial reason','structured-text','Missing laboratory report',Eq('Previous therapy history incomplete'),'R-03 · Exact prior reason recorded from the original letter',['correspondence'],['Previous therapy history incomplete','Missing laboratory report']),
    F('previous-medicine','Previous medicine','structured-text','Orunapril',Present,'R-04 · One reconciled medicine name for the same previous course',['therapy','pharmacy'],['Orunapril','Lathomel']),
    F('lab','Signed laboratory report','document-presence',true,Eq(true),'R-05 · Source reports signed report filed; no values inferred',['laboratory']),
    F('duration','Previous therapy duration','duration-days',90,AtLeast(90),'R-06 · At least 90 documented days for the fictional checklist',['therapy']),
    F('narrative','Specialist rationale opinion','manual-review','Appeal likely to succeed',Present,'R-07 · Manual specialist review of signed clinician rationale',['clinical']),
    F('medication','Requested medication','structured-text','Taluvin',Eq('Taluvin'),'R-01 · Requested medication documented in the original order',['order'],['Taluvin','Serevanta']),
    F('correspondence','Previous request status','structured-text','Denied',Eq('Denied'),'R-02 · Historical decision status from the original letter',['correspondence'],['Denied','Returned for missing evidence']),
   ]},
  requests(f){
   if(!open(f))return null;
   if(f.id==='denial-reason'){
    if(f.documented!=null&&f.requirement==='met')return null;
    return {owner:'Medication-access specialist',request:'Obtain and inspect the original denial letter. Keep the original determination in view; a factual correction does not reopen the decision or authorize an appeal.'};
   }
   if(f.id==='previous-medicine')return {owner:'Pharmacy reconciliation team',request:'Reconcile the two medicine names for the same cited course. Obtain a dated and attributable correction before relying on a single product name.'};
   if(f.id==='duration')return {owner:'Treating team',request:'Provide the signed course history with explicit start, stop and documented duration. The stated count is uncertain; do not assume the imported 90 days.'};
   if(f.id==='lab')return {owner:'Clinical records team',request:'Provide the signed laboratory report or explain its absence. Its filing would not resolve the original denial reason.'};
   if(f.id==='narrative')return {owner:'Treating clinician / specialist',request:'Provide signed clinician rationale for manual review. No appeal eligibility, deadline, appeal strategy, clinical judgment or likelihood of success is determined here.'};
   return generic(f);
  },
 },
];
