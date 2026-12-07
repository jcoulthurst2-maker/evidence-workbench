import {applyRoute,routeView,scopeKey,type RouteEnvelope,type RoutePreview,type RouteView} from './operational-routing.ts';
type Portable<A>={revision:number;actions:A;documents:{id:string;name:string;bytes:Uint8Array;sha256:string}[]};
// Keep the isolated candidate from touching prior synthetic stage reviews on the same origin.
function open(){return new Promise<IDBDatabase>((resolve,reject)=>{const x=indexedDB.open('evidence-pa-enterprise-candidate-v1',1);x.onupgradeneeded=()=>{x.result.createObjectStore('cases');x.result.createObjectStore('operational-routing');};x.onsuccess=()=>resolve(x.result);x.onerror=()=>reject(x.error);});}
export async function read<A>(id:string){const d=await open();try{return await new Promise<Portable<A>|undefined>((resolve,reject)=>{const t=d.transaction('cases'),r=t.objectStore('cases').get(id);t.oncomplete=()=>resolve(r.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}finally{d.close();}}
export async function write<A>(id:string,expected:number,next:Portable<A>){const d=await open();try{await new Promise<void>((resolve,reject)=>{const t=d.transaction('cases','readwrite'),store=t.objectStore('cases'),r=store.get(id);let error:Error|undefined;r.onsuccess=()=>{if((r.result?.revision??0)!==expected){error=Error('Another tab changed this review. Reopen the case before saving.');t.abort();return;}store.put(next,id);};t.oncomplete=()=>resolve();t.onerror=t.onabort=()=>reject(error??t.error??Error('Could not save review.'));});}finally{d.close();}}

export async function readRoute(env:RouteEnvelope):Promise<RouteView>{
 const d=await open();
 try{
  const saved=await new Promise<unknown>((resolve,reject)=>{
   const tx=d.transaction('operational-routing'),q=tx.objectStore('operational-routing').get(scopeKey(env.scope));
   tx.oncomplete=()=>resolve(q.result);
   tx.onerror=tx.onabort=()=>reject(tx.error??Error('Unable to read local routing.'));
  });
  return routeView(env,saved);
 }finally{d.close();}
}
export async function commitRoute(env:RouteEnvelope,preview:RoutePreview):Promise<RouteView>{
 const d=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=d.transaction(['cases','operational-routing'],'readwrite');
  const routing=tx.objectStore('operational-routing'),key=scopeKey(env.scope);
  const persisted=tx.objectStore('cases').get(env.scope.caseId),prior=routing.get(key);
  let error:unknown, result:RouteView;
  prior.onsuccess=()=>{
   try{
    const next=applyRoute(env,prior.result,preview,persisted.result?.revision??0);
    result=routeView(env,next);
    routing.put(next,key);
   }catch(e){error=e;tx.abort();}
  };
  tx.oncomplete=()=>resolve(result);
  tx.onerror=tx.onabort=()=>reject(error??tx.error??Error('The local routing change could not be saved.'));
 });}finally{d.close();}
}

export async function readExportSnapshot(env:RouteEnvelope){
 const d=await open();
 try{return await new Promise<{caseRevision:number;route:RouteView}>((resolve,reject)=>{
  const tx=d.transaction(['cases','operational-routing']);
  const stored=tx.objectStore('cases').get(env.scope.caseId);
  const routing=tx.objectStore('operational-routing').get(scopeKey(env.scope));
  tx.oncomplete=()=>{
   try{resolve({caseRevision:stored.result?.revision??0,route:routeView(env,routing.result)});}
   catch(e){reject(e);}
  };
  tx.onerror=tx.onabort=()=>reject(tx.error??Error('Could not verify the local export snapshot.'));
 });}finally{d.close();}
}
