import type {Case, Claim, Correction, Rule, Source, SourceAction} from './domain.ts';
import {createCase, sha256} from './engine.ts';

export const BACKUP_SCHEMA='evidence-case-backup/0.2';
export const CASE_DOCUMENT_LIMIT=16;
export const CASE_PDF_BYTES_LIMIT=24*1024*1024;
export const PDF_BYTES_LIMIT=20*1024*1024;
export const BACKUP_CHARS_LIMIT=Math.ceil(CASE_PDF_BYTES_LIMIT/3)*4+2*1024*1024;
const HISTORY_LIMIT=1000;
const sha=/^[0-9a-f]{64}$/;
type Entry=Pick<Source,'id'|'name'|'bytes'|'sha256'>;
type Note=Readonly<{revision:number;reason:string;at:string}>;
type RuleAction=Readonly<Note&{previous:Rule;revised:Rule}>;
export type CaseSnapshot=Readonly<{id:string;claim:Claim;rule:Rule;sources:readonly Entry[];archivedSources:readonly Entry[];revision:number;corrections:readonly Correction[];sourceActions:readonly SourceAction[];notes:readonly Note[];ruleActions:readonly RuleAction[]}>;
type Obj=Record<string,unknown>;
const fail=(msg:string):never=>{throw Error(msg);};
const obj=(x:unknown):Obj=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Obj:fail('Malformed case record.');
const str=(x:unknown,max:number):string=>typeof x==='string'&&x.trim().length>0&&x.length<=max?x:fail('A case text field is missing or exceeds its limit.');
const idText=(x:unknown,max=100)=>{const s=str(x,max);return /^[A-Za-z0-9_-]+$/.test(s)?s:fail('Invalid record identifier.');};
const integer=(x:unknown,min:number,max:number):number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max?x:fail('Invalid case value or revision.');
const list=(x:unknown,max:number):unknown[]=>Array.isArray(x)&&x.length<=max?x:fail('Invalid or oversized case list.');
const hash=(x:unknown):string=>typeof x==='string'&&sha.test(x)?x:fail('Invalid source fingerprint.');
const stamp=(x:unknown):string=>{
 const s=str(x,24);
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString()!==s)fail('Invalid history timestamp.');
 return s;
};
const type=(x:unknown):Claim['kind']=>x==='therapy-days'?x:fail('Unsupported finding type.');
function checkRule(x:unknown):Rule{
 const o=obj(x);
 return {id:str(o.id,120),version:str(o.version,80),kind:type(o.kind),minimum:integer(o.minimum,0,36500),episode:idText(o.episode,40)};
}
function checkClaim(x:unknown):Claim{
 const o=obj(x);
 return {id:str(o.id,120),original:integer(o.original,0,36500),origin:str(o.origin,2000),kind:type(o.kind),episode:idText(o.episode,40),
  ...(o.assertion===undefined?{}:{assertion:str(o.assertion,6000)})};
}
const pdfLength=(x:unknown):number=>x instanceof Uint8Array&&x.byteLength>0&&x.byteLength<=PDF_BYTES_LIMIT?x.byteLength:fail('Invalid or oversized source PDF.');
function encode64(bytes:Uint8Array){
 let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(s);
}
function b64Size(x:unknown){
 if(typeof x!=='string'||!x.length||x.length%4||x.length>Math.ceil(PDF_BYTES_LIMIT/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(x))return fail('Malformed source PDF bytes.');
 const n=x.length/4*3-(x.endsWith('==')?2:x.endsWith('=')?1:0);
 return n>0&&n<=PDF_BYTES_LIMIT?n:fail('Invalid or oversized source PDF.');
}
function decode64(x:string){
 const raw=atob(x);const bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return bytes;
}
const key=(id:string,hash:string)=>id+':'+hash;
const sameRule=(a:Rule,b:Rule)=>a.id===b.id&&a.version===b.version&&a.minimum===b.minimum&&a.kind===b.kind&&a.episode===b.episode;

export function snapshot(input:unknown,portable=false):CaseSnapshot{
 const o=obj(input), id=idText(o.id,40),revision=integer(o.revision,0,10_000_000),claim=checkClaim(o.claim),rule=checkRule(o.rule);
 if(rule.episode!==claim.episode||rule.kind!==claim.kind)fail('Claim and rule do not refer to the same episode.');
 const active=list(o.sources,CASE_DOCUMENT_LIMIT).map(obj),archived=list(o.archivedSources??[],CASE_DOCUMENT_LIMIT).map(obj);
 const entries=[...active,...archived];
 if(entries.length>CASE_DOCUMENT_LIMIT)fail('This case has too many active and archived PDFs.');
 const size=entries.reduce((n,e)=>n+(portable?b64Size(e.base64):pdfLength(e.bytes)),0);
 if(size>CASE_PDF_BYTES_LIMIT)fail('Case source PDFs exceed the 24 MB combined limit.');
 const source=(s:Obj):Entry=>({id:idText(s.id),name:str(s.name,400),sha256:hash(s.sha256),bytes:portable?decode64(s.base64 as string):(s.bytes as Uint8Array).slice()});
 const sources=active.map(source),archivedSources=archived.map(source);
 if(new Set(sources.map(s=>s.id)).size!==sources.length)fail('Duplicate active source identity.');
 const note=(x:unknown):Note=>{const n=obj(x);return {revision:integer(n.revision,1,revision),reason:str(n.reason,4000),at:stamp(n.at)};};
 const corrections=list(o.corrections,HISTORY_LIMIT).map(x=>{
  const n=obj(x),p=note(n);
  return {...p,previous:integer(n.previous,0,36500),revised:integer(n.revised,0,36500),sourceFingerprint:str(n.sourceFingerprint,4096)};
 });
 const sourceActions=list(o.sourceActions??[],HISTORY_LIMIT).map(x=>{
  const n=obj(x),p=note(n),action=n.action;
  if(action!=='add'&&action!=='replace'&&action!=='retire')return fail('Unknown source history action.');
  const previousSha256=n.previousSha256===null?null:hash(n.previousSha256),newSha256=n.newSha256===null?null:hash(n.newSha256);
  if(action==='add'&&(previousSha256!==null||newSha256===null)||action==='replace'&&(!previousSha256||!newSha256||previousSha256===newSha256)||action==='retire'&&(!previousSha256||newSha256!==null))fail('Invalid source history transition.');
  return {...p,action,sourceId:idText(n.sourceId),previousSha256,newSha256} satisfies SourceAction;
 });
 const notes=list(o.notes??[],HISTORY_LIMIT).map(note);
 const ruleActions=list(o.ruleActions??[],HISTORY_LIMIT).map(x=>{const n=obj(x);return {...note(n),previous:checkRule(n.previous),revised:checkRule(n.revised)};});
 const sequences=[corrections,sourceActions,notes,ruleActions];
 const revisions=sequences.flat().map(x=>x.revision);
 if(revisions.length>HISTORY_LIMIT||new Set(revisions).size!==revisions.length||sequences.some(seq=>seq.some((x,i)=>i>0&&x.revision<=seq[i-1]!.revision)))fail('Review history must have distinct, ascending revisions.');

 // Reconstruct initial document identities backwards. Every previous source
 // in a replacement or retirement must consume exactly one archived entry.
 const archive=new Map<string,number>();
 for(const a of archivedSources){const k=key(a.id,a.sha256);archive.set(k,(archive.get(k)??0)+1);}
 const initial=new Map(sources.map(s=>[s.id,s.sha256]));
 for(const a of [...sourceActions].reverse()){
  const current=initial.get(a.sourceId)??null;
  if(current!==a.newSha256)fail('Source history does not match the active document set.');
  if(a.previousSha256!==null){
   const k=key(a.sourceId,a.previousSha256),remaining=archive.get(k)??0;
   if(!remaining)fail('A previous source document is missing from the archive.');
   archive.set(k,remaining-1);initial.set(a.sourceId,a.previousSha256);
  }else initial.delete(a.sourceId);
 }
 if([...archive.values()].some(x=>x!==0))fail('An archived PDF is not linked to source history.');

 let nextRule=rule;
 for(const action of [...ruleActions].reverse()){
  if(!sameRule(action.revised,nextRule)||action.previous.episode!==claim.episode||action.previous.kind!==claim.kind)fail('Rule history does not match the current rule.');
  nextRule=action.previous;
 }
 let priorClaim=claim.original, ai=0;
 for(const c of corrections){
  while(ai<sourceActions.length&&sourceActions[ai]!.revision<c.revision){
   const a=sourceActions[ai++]!;
   if(a.newSha256===null)initial.delete(a.sourceId);else initial.set(a.sourceId,a.newSha256);
  }
  let parts:unknown;
  try{parts=JSON.parse(c.sourceFingerprint);}catch{fail('Malformed review source fingerprint.');}
  if(c.previous!==priorClaim||!Array.isArray(parts)||parts.length!==initial.size||
     new Set(parts.map(p=>Array.isArray(p)?p[0]:null)).size!==initial.size||
     !parts.every(p=>Array.isArray(p)&&p.length===2&&typeof p[0]==='string'&&initial.has(p[0])&&initial.get(p[0])===p[1]))
   fail('Review history does not match the original claim or source revisions.');
  priorClaim=c.revised;
 }
 return {id,claim,rule,sources,archivedSources,revision,corrections,sourceActions,notes,ruleActions};
}

type Parser=(id:string,name:string,bytes:Uint8Array)=>Promise<Source>;
export async function reparseSnapshot(raw:CaseSnapshot, external=false, parser?:Parser):Promise<Case>{
 const parse=parser??(await import('./pdf.ts')).parsePdf;
 const parseList=async(entries:readonly Entry[])=>{
  const sources:Source[]=[];
  for(const entry of entries){
   if(await sha256(entry.bytes)!==entry.sha256)fail('Source PDF fingerprint mismatch.');
   const s=await parse(entry.id,entry.name,entry.bytes);
   if(s.sha256!==entry.sha256)fail('Source PDF fingerprint mismatch.');
   sources.push(s);
  }
  return sources;
 };
 const sources=await parseList(raw.sources),archivedSources=await parseList(raw.archivedSources);
 const base=createCase(raw.id,raw.claim,raw.rule,sources);
 // Imported notes are history only: the current revision is intentionally
 // not a reviewed revision. Resetting derived state cannot confer authority.
 return {...base,archivedSources,corrections:raw.corrections,sourceActions:raw.sourceActions,
  notes:raw.notes,ruleActions:raw.ruleActions,revision:raw.revision+(external?1:0)};
}

export function encodeBackup(c:Case):string{
 const b=snapshot(c),wire=({bytes,...s}:Entry)=>({...s,base64:encode64(bytes)});
 const text=JSON.stringify({schema:BACKUP_SCHEMA,notice:'Local review history only. Reopening a backup does not verify or approve any finding.',
  case:{...b,sources:b.sources.map(wire),archivedSources:b.archivedSources.map(wire)}});
 if(text.length>BACKUP_CHARS_LIMIT)fail('Backup exceeds the size limit.');
 return text;
}
export async function decodeBackup(text:string,parser?:Parser):Promise<Case>{
 if(typeof text!=='string'||text.length>BACKUP_CHARS_LIMIT)fail('Backup exceeds the size limit.');
 let wire:Obj;
 try{wire=obj(JSON.parse(text));}catch{return fail('Backup is not valid JSON.');}
 if(wire.schema!==BACKUP_SCHEMA)fail('Unsupported case backup schema.');
 return reparseSnapshot(snapshot(wire.case,true),true,parser);
}
