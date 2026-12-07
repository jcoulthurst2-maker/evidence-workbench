// Old verified cases remain as a source/test corpus, not public PA intake assets.
import { readdirSync, rmSync } from 'node:fs';
const output=new URL('../dist/',import.meta.url);
rmSync(new URL('fixtures/',output),{recursive:true,force:true});
const records=new URL('worklist/',output);
for(const name of readdirSync(records))if(!/^pa-[a-z-]+\.pdf$/.test(name))rmSync(new URL(name,records),{force:true});
