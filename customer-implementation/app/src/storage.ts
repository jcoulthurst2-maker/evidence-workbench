import type {Case} from './domain.ts';
import {reparseSnapshot, snapshot} from './backup.ts';
import {sha256} from './engine.ts';
const KEY='evidence-staging-v01';
const STORE='cases';
const RECORD_SCHEMA='evidence-idb/0.2';
const errorOr=(error:DOMException|null,message:string)=>error??Error(message);
export class CaseConflictError extends Error{
 constructor(){super('This case changed in another tab, or its ID is already in use. Reopen the saved case before replacing it.');this.name='CaseConflictError';}
}
function db():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(KEY,1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
  request.onsuccess=()=>{const opened=request.result;opened.onversionchange=()=>opened.close();resolve(opened);};
  request.onerror=()=>reject(errorOr(request.error,'Unable to open local case storage.'));
  request.onblocked=()=>reject(Error('Local case storage is blocked by another tab.'));
 });
}
function unwrap(raw:unknown):unknown{
 if(raw&&typeof raw==='object'&&Object.hasOwn(raw,'schema')){
  const r=raw as {schema:unknown;case?:unknown};
  if(r.schema!==RECORD_SCHEMA)throw Error('Unknown local case schema.');
  return r.case;
 }
 return raw; // Original 0.1 structured IndexedDB record.
}
/** null is create-only; a numeric expected revision is atomic compare-and-save. */
export async function save(c:Case,expectedRevision?:number|null):Promise<void>{
 const checked=snapshot(c);
 for(const source of [...checked.sources,...checked.archivedSources])
  if(await sha256(source.bytes)!==source.sha256)throw Error('Source PDF fingerprint mismatch; the previous save was not changed.');
 if(expectedRevision!==null&&expectedRevision!==undefined&&(!Number.isSafeInteger(expectedRevision)||expectedRevision<0))
  throw Error('Invalid expected case revision.');
 const d=await db();
 try{
  await new Promise<void>((resolve,reject)=>{
   const tx=d.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),read=store.get(checked.id);
   let failure:unknown;
   tx.oncomplete=()=>resolve();
   tx.onerror=()=>reject(failure??errorOr(tx.error,'Could not save local case.'));
   tx.onabort=()=>reject(failure??errorOr(tx.error,'Local case save was aborted.'));
   read.onsuccess=()=>{
    try{
     const raw=read.result,existing=raw===undefined?undefined:unwrap(raw) as {id?:string;revision?:number}|null;
     if(raw!==undefined&&(!existing||existing.id!==checked.id||typeof existing.revision!=='number'||!Number.isSafeInteger(existing.revision)||existing.revision<0))
      throw Error('The saved case record is invalid; replacement was blocked.');
     const prior=existing?.revision;
     const expected=expectedRevision===undefined?(prior===undefined?null:checked.revision-1):expectedRevision;
     if(prior===undefined?expected!==null:expected!==prior||checked.revision<=prior)throw new CaseConflictError();
     if(prior!==undefined){
      const before=snapshot(existing);
      const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
      const prefixes=[['corrections',before.corrections,checked.corrections],['source actions',before.sourceActions,checked.sourceActions],
       ['notes',before.notes,checked.notes],['rule history',before.ruleActions,checked.ruleActions]] as const;
      if(!equal(before.claim,checked.claim)||prefixes.some(([,a,b])=>!equal(a,b.slice(0,a.length))||b.slice(a.length).some(x=>x.revision<=prior)))
       throw Error('Existing claim or review history cannot be rewritten.');
      const sourceEvents=checked.sourceActions.slice(before.sourceActions.length);
      const ruleEvents=checked.ruleActions.slice(before.ruleActions.length);
      if(!sourceEvents.length&&!equal(before.sources.map(x=>[x.id,x.sha256,x.name]),checked.sources.map(x=>[x.id,x.sha256,x.name]))||
         !ruleEvents.length&&!equal(before.rule,checked.rule))
       throw Error('Changing source documents or the rule requires new revision history.');
      const oldArchive=before.archivedSources.map(x=>[x.id,x.sha256,x.name]);
      if(!equal(oldArchive,checked.archivedSources.slice(0,oldArchive.length).map(x=>[x.id,x.sha256,x.name])))
       throw Error('Archived source documents cannot be rewritten.');
      const live=new Map(before.sources.map(x=>[x.id,x.sha256])),retired=[];
      for(const entry of sourceEvents){
       if((live.get(entry.sourceId)??null)!==entry.previousSha256)throw Error('The new source history does not start with the saved sources.');
       if(entry.previousSha256!==null)retired.push([entry.sourceId,entry.previousSha256]);
       if(entry.newSha256===null)live.delete(entry.sourceId);else live.set(entry.sourceId,entry.newSha256);
      }
      if(!equal(retired,checked.archivedSources.slice(oldArchive.length).map(x=>[x.id,x.sha256]))||
         live.size!==checked.sources.length||checked.sources.some(s=>live.get(s.id)!==s.sha256))
       throw Error('Active or archived source documents do not match new history.');
      if(ruleEvents.length&&!equal(ruleEvents[0]!.previous,before.rule))throw Error('The new rule history does not start with the saved rule.');
     }
     store.put({schema:RECORD_SCHEMA,case:checked},checked.id);
    }catch(e){failure=e;tx.abort();}
   };
  });
 }finally{d.close();}
}
export async function restore(id:string):Promise<Case|null>{
 const d=await db();
 let raw:unknown;
 try{
  raw=await new Promise((resolve,reject)=>{
   const tx=d.transaction(STORE),r=tx.objectStore(STORE).get(id);
   tx.oncomplete=()=>resolve(r.result);
   tx.onerror=()=>reject(errorOr(tx.error,'Could not read local case.'));
   tx.onabort=()=>reject(errorOr(tx.error,'Local case read was aborted.'));
  });
 }finally{d.close();}
 if(raw===undefined)return null;
 const checked=snapshot(unwrap(raw));
 if(checked.id!==id)throw Error('Saved case ID does not match its storage key.');
 return reparseSnapshot(checked);
}
export async function listCases():Promise<{id:string}[]>{
 const d=await db();
 try{
  return await new Promise((resolve,reject)=>{
   const tx=d.transaction(STORE),r=tx.objectStore(STORE).openKeyCursor();
   const keys:{id:string}[]=[];
   r.onsuccess=()=>{const cursor=r.result;if(cursor){if(typeof cursor.key==='string')keys.push({id:cursor.key});cursor.continue();}};
   tx.oncomplete=()=>resolve(keys);
   tx.onerror=()=>reject(errorOr(tx.error,'Could not list local cases.'));
   tx.onabort=()=>reject(errorOr(tx.error,'Local case listing was aborted.'));
  });
 }finally{d.close();}
}
/** Check the authoritative local revision without trusting derived state. */
export async function savedRevision(id:string):Promise<number|null>{
 const opened=await db();
 try{
  return await new Promise((resolve,reject)=>{
   const tx=opened.transaction(STORE,'readonly'),request=tx.objectStore(STORE).get(id);
   tx.oncomplete=()=>{try{
    if(request.result===undefined){resolve(null);return;}
    const record=unwrap(request.result) as {id?:unknown;revision?:unknown}|null;
    if(!record||record.id!==id||typeof record.revision!=='number'||!Number.isSafeInteger(record.revision)||record.revision<0)throw Error('The saved case revision could not be verified.');
    resolve(record.revision);
   }catch(ex){reject(ex);}};
   tx.onerror=()=>reject(errorOr(tx.error,'Unable to check the current saved revision.'));
   tx.onabort=()=>reject(errorOr(tx.error,'The saved revision check was interrupted.'));
  });
 }finally{opened.close();}
}
