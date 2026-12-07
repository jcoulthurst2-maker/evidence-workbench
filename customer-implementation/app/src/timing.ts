// Local browser User Timing only. Names are fixed; no document or case contents.
export function tick(){return performance.now();}
export function elapsed(name:string,start:number){
  try{performance.measure('evidence:'+name,{start,end:performance.now()});}
  catch{/* Timing must never change the workflow. */}
}
