import type {Case,Claim,Rule,Finding} from './domain.ts';
import {createCase,evaluate} from './engine.ts';

const plain=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const validDays=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=36500;
const identifier=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9-]{1,40}$/.test(x);
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export const example={
 schema:'evidence-claim/1',caseId:'EV-2046',
 claim:{id:'duration',kind:'therapy-days',episode:'E-2046',value:120,unit:'days',assertion:'The fictional patient completed 120 days of previous therapy.',origin:'Synthetic preparation output v1'},
 requirement:{id:'DEMO-90',version:'1',comparison:'at-least',value:90,unit:'days'}
};
export function importCase(text:string):Case{
 if(text.length>16000)throw Error('The structured finding file exceeds 16 KB.');
 let x:unknown;
 try{x=JSON.parse(text);}catch{throw Error('The finding is not valid JSON. Use the example format.');}
 if(!object(x)||x.schema!=='evidence-claim/1'||!identifier(x.caseId)||!object(x.claim)||!object(x.requirement))throw Error('Use an Evidence finding with a case ID, claim and fictional requirement.');
 const a=x.claim,r=x.requirement;
 if(a.kind!=='therapy-days'||a.unit!=='days'||r.unit!=='days'||r.comparison!=='at-least'||!identifier(a.id)||!identifier(a.episode)||!plain(a.origin,240)||!plain(a.assertion,2000)||!validDays(a.value)||!identifier(r.id)||!identifier(r.version)||!validDays(r.value))throw Error('Only whole completed-therapy days and an explicit minimum are supported. Check type, units and values.');
 const claim:Claim={id:a.id,kind:'therapy-days',episode:a.episode,original:a.value,origin:a.origin as string,assertion:a.assertion as string};
 const rule:Rule={id:r.id,version:r.version,kind:'therapy-days',episode:a.episode,minimum:r.value};
 return createCase(x.caseId,claim,rule,[]);
}
export function addNote(c:Case,reason:string):Case{
 if(!plain(reason,1000))throw Error('Enter a review note of 1 to 1,000 characters.');
 if(c.notes?.at(-1)?.reason===reason.trim()&&c.notes.at(-1)?.revision===c.revision)return c;
 return {...c,revision:c.revision+1,notes:[...(c.notes??[]),{revision:c.revision+1,reason:reason.trim(),at:new Date().toISOString()}]};
}
export function reviseRequirement(c:Case,minimum:number,version:string,reason:string):Case{
 if(!validDays(minimum)||!identifier(version)||version===c.rule.version||(c.ruleActions??[]).some(a=>a.previous.version===version)||!plain(reason,1000))throw Error('Enter whole days, a new requirement version and a reason.');
 const revised={...c.rule,minimum,version},revision=c.revision+1;
 return {...c,rule:revised,revision,ruleActions:[...(c.ruleActions??[]),{revision,previous:c.rule,revised,reason:reason.trim(),at:new Date().toISOString()}]};
}
export type Phase='intake'|'verify'|'resolve'|'deliver';
export function phase(c:Case,f:Finding):Phase{
 if(f.revision!==c.revision)return 'verify';
 if(!c.sources.length)return 'intake';
 if(f.disposition==='reviewed')return 'deliver';
 return 'resolve';
}
export function readiness(f:Finding):string{
 return f.disposition==='reviewed'&&f.accuracy==='supported'&&f.requirement==='met'?'Documentation ready for handoff':'Open documentation findings';
}
export function requests(c:Case,f=evaluate(c)):string[]{
 const out:string[]=[];
 if(f.accuracy==='conflict')out.push('Reconcile the conflicting source notes for '+c.claim.episode+'. Ask which note should govern and record why before retiring any source.');
 else if(f.documented===null)out.push('Request a clear source note explicitly documenting completed therapy days for '+c.claim.episode+'.');
 else if(f.accuracy==='contradicted')out.push('Review the highlighted note and correct the proposed duration to the supported value, or obtain a clarifying source.');
 if(f.requirement==='unmet')out.push('Obtain original documentation establishing at least '+c.rule.minimum+' completed days, or leave this requirement unmet. Do not infer missing days.');
 if(f.accuracy==='supported'&&f.requirement==='met'&&f.disposition!=='reviewed')out.push('Review the current source and explicitly confirm the documented value.');
 return out;
}
export function reviewText(c:Case,missingOnly=false):string{
 const f=evaluate(c),s=requests(c,f);
 const body=['Evidence | Medication Access Workbench',missingOnly?'Missing-information request':'Documentation review packet','SYNTHETIC ONLY | Not a clinical decision, payer determination or submission.',`Case ${c.id} · Episode ${c.claim.episode} · Revision ${c.revision}`,readiness(f),'',`Original imported assertion: ${c.claim.assertion??c.claim.original+' completed days'} (${c.claim.original} days)`,`Origin: ${c.claim.origin}`,`Current proposed value: ${f.currentClaim} days`,`Documented: ${f.documented===null?'Not established':f.documented+' days'}`,`Fictional requirement: at least ${c.rule.minimum} days (${c.rule.id} v${c.rule.version})`,`Source integrity: ${c.sources.length?c.sources.length+' active fingerprinted source(s); local only':'No source'}`,`Claim accuracy: ${f.accuracy} | Requirement: ${f.requirement} | Specialist review: ${f.disposition}`,'','NEXT ACTIONS',...(s.length?s.map(x=>'• '+x):['No unresolved documentation findings in the supported scope.'])];
 if(!missingOnly)body.push('','SOURCE EVIDENCE',...(f.evidence.length?f.evidence.map(e=>`${c.sources.find(d=>d.id===e.sourceId)?.name??e.sourceId} | p.${e.page}, passage ${e.index+1} | ${e.sha256}\n“${e.excerpt}”${e.reason?' | '+e.reason:''}`):['No matching source excerpt.']),'','SOURCE VERSIONS',...[...c.sources.map(x=>['Active',x] as const),...c.archivedSources.map(x=>['Retired',x] as const)].map(([state,d])=>`${state} | ${d.name} | ${d.id} | SHA-256 ${d.sha256}`),'','REVIEW HISTORY',...[...c.corrections.map(r=>[r.revision,`${r.at} | ${r.previous} → ${r.revised} days | ${r.reason}`] as const),...c.sourceActions.map(r=>[r.revision,`${r.at} | Source ${r.action}: ${r.sourceId} | ${r.reason}`] as const),...(c.notes??[]).map(r=>[r.revision,`${r.at} | Note | ${r.reason}`] as const),...(c.ruleActions??[]).map(r=>[r.revision,`${r.at} | Requirement ${r.previous.version} → ${r.revised.version} | ${r.reason}`] as const)].sort((a,b)=>a[0]-b[0]).map(([rev,x])=>`r${rev} | ${x}`));
 return body.join('\n')+'\n';
}
