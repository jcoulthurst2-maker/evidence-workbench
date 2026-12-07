import type {Case, Source, Claim, Rule, EvidenceRef, Finding} from './domain.ts';
export async function sha256(bytes:Uint8Array):Promise<string>{const digest=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes).buffer);return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
export function fingerprint(sources:readonly Source[]):string{return JSON.stringify(sources.map(s=>[s.id,s.sha256]).sort((a,b)=>a[0].localeCompare(b[0])));}
function validDays(x:number){return Number.isSafeInteger(x)&&x>=0&&x<=36500;}
export function createCase(id:string,claim:Claim,rule:Rule,sources:readonly Source[]):Case{if(!/^[A-Za-z0-9-]{1,40}$/.test(id)||!validDays(claim.original)||!validDays(rule.minimum)||claim.kind!=='therapy-days'||rule.kind!==claim.kind||rule.episode!==claim.episode||! /^[A-Za-z0-9-]{1,40}$/.test(claim.episode)||!claim.origin.trim()||!claim.id.trim()||!rule.id.trim()||!rule.version.trim())throw Error('Unsupported or invalid structured claim or rule.');if(new Set(sources.map(s=>s.id)).size!==sources.length||new Set(sources.map(s=>s.sha256)).size!==sources.length)throw Error('Duplicate source identity.');return {id,claim:{...claim},rule:{...rule},sources:[...sources],corrections:[],archivedSources:[],sourceActions:[],revision:0};}
// Narrow v0.1 contract: one explicit completed-duration field on a single text item.
// No natural-language inference, addition of therapy periods, or payer-policy interpretation.
export function evaluate(c:Case):Finding{
 const evidence:EvidenceRef[]=[]; const issues:string[]=[]; const fp=fingerprint(c.sources);
 const escaped=c.claim.episode.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const exact=new RegExp(`^Therapy episode ${escaped} \\| completed duration: (0|[1-9]\\d{0,4}) days\\.$`,'i');
 const relevant=new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-])`,'i');
 // Case-insensitive matching is limited to explicit, standalone demonstration fields.
 for(const s of c.sources) for(const p of s.passages){
  if(!relevant.test(p.text))continue;
  const m=exact.exec(p.text.trim()); const n=m?Number(m[1]):null;
  const accepted=n!==null&&validDays(n);
  evidence.push({sourceId:s.id,sha256:s.sha256,page:p.page,index:p.index,excerpt:p.text,box:p.box,days:accepted?n:null,...(!accepted?{reason:'Unsupported or ambiguous episode wording'}:{})});
 }
 const values=[...new Set(evidence.flatMap(e=>e.days===null?[]:[e.days]))];
 const ambiguous=evidence.some(e=>e.days===null);
 const documented=values.length===1&&!ambiguous?values[0]:null;
 const currentClaim=c.corrections.at(-1)?.revised??c.claim.original;
 let accuracy:Finding['accuracy']='unverified';
 if(values.length>1){accuracy='conflict';issues.push('Conflicting documented durations; a specialist must reconcile the sources.');}
 else if(ambiguous){issues.push('Episode wording is ambiguous or unsupported; no automated interpretation.');}
 else if(documented===null){issues.push('No supported source passage found for this episode.');}
 else if(documented===currentClaim){accuracy='supported';}
 else {accuracy='contradicted';issues.push(`Proposed duration differs from documented duration by ${Math.abs(currentClaim-documented)} days.`);}
 const requirement=documented===null?'undetermined':documented>=c.rule.minimum?'met':'unmet';
 if(requirement==='unmet')issues.push(`Documented duration is ${c.rule.minimum-documented!} days below the fictional requirement.`);
 const last=c.corrections.at(-1);
 const mostRecentMaterialRevision=Math.max(0,...c.sourceActions.map(a=>a.revision),...(c.ruleActions??[]).map(a=>a.revision));
 const onlyNotesSinceReview=last && new Set((c.notes??[]).filter(n=>n.revision>last.revision&&n.revision<=c.revision).map(n=>n.revision)).size===c.revision-last.revision;
 const reviewed=accuracy==='supported'&&requirement==='met'&&last?.sourceFingerprint===fp&&last.revision>=mostRecentMaterialRevision&&onlyNotesSinceReview;
 return {accuracy,requirement,disposition:reviewed?'reviewed':'review required',currentClaim,documented,originalClaim:c.claim.original,evidence,issues,sourceFingerprint:fp,revision:c.revision};
}
export function correct(c:Case,revised:number,reason:string):Case{if(!validDays(revised)||!reason.trim())throw Error('A valid duration and review explanation are required.');const f=evaluate(c);if(f.documented!==revised)throw Error('A correction must match an unambiguous source value.');if(c.corrections.at(-1)?.revision===c.revision&&f.currentClaim===revised)return c;return {...c,revision:c.revision+1,corrections:[...c.corrections,{revision:c.revision+1,previous:f.currentClaim,revised,reason:reason.trim(),at:new Date().toISOString(),sourceFingerprint:f.sourceFingerprint}]};}
export function replaceSource(c:Case,s:Source,reason='Additional synthetic documentation received.'):Case{const prior=c.sources.find(x=>x.id===s.id);if(prior?.sha256===s.sha256)return c;if(c.sources.some(x=>x.id!==s.id&&x.sha256===s.sha256))throw Error('This document is already present.');if(!reason.trim())throw Error('Source change requires an explanation.');const revision=c.revision+1;return {...c,revision,sources:[...c.sources.filter(x=>x.id!==s.id),s],archivedSources:prior?[...c.archivedSources,prior]:c.archivedSources,sourceActions:[...c.sourceActions,{revision,action:prior?'replace':'add',sourceId:s.id,previousSha256:prior?.sha256??null,newSha256:s.sha256,reason:reason.trim(),at:new Date().toISOString()}]};}
export function removeSource(c:Case,id:string,reason:string):Case{const prior=c.sources.find(s=>s.id===id);if(!prior)return c;if(!reason.trim())throw Error('Document retirement requires an explanation.');const revision=c.revision+1;return {...c,revision,sources:c.sources.filter(s=>s.id!==id),archivedSources:[...c.archivedSources,prior],sourceActions:[...c.sourceActions,{revision,action:'retire',sourceId:id,previousSha256:prior.sha256,newSha256:null,reason:reason.trim(),at:new Date().toISOString()}]};}
export function packet(c:Case){const finding=evaluate(c);return {schema:'evidence-review/0.2',notice:'Synthetic demonstration only. Not an authorization determination.',caseId:c.id,revision:c.revision,claim:c.claim,rule:c.rule,sources:c.sources.map(({id,name,sha256,pages})=>({id,name,sha256,pages})),archivedSources:c.archivedSources.map(({id,name,sha256,pages})=>({id,name,sha256,pages})),sourceActions:c.sourceActions,finding,corrections:c.corrections,reviewNotes:c.notes??[],ruleHistory:c.ruleActions??[],missingInformation:finding.issues};}
