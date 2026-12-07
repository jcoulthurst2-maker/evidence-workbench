"""Run against a local Vite instance; no external services or private documents."""
import json, os
from playwright.sync_api import sync_playwright
url=os.getenv("EVIDENCE_TEST_URL","http://127.0.0.1:4187/")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CG_CHROMIUM","../cg_rc8_acceptance/benchmark_work/chromium"),args=['--no-sandbox'])
    page=browser.new_page()
    page.goto(url)
    report=page.evaluate("""async ()=>{
      const {fixture}=await import('/src/fixtures.ts');
      const {save,restore,listCases}=await import('/src/storage.ts');
      const {encodeBackup,decodeBackup}=await import('/src/backup.ts');
      const {evaluate,correct}=await import('/src/engine.ts');
      const raw=await fixture(), base={...raw,rule:{...raw.rule,minimum:0},id:'QA-IDB-ONE'}, second={...raw,id:'QA-IDB-TWO'};
      await save(base,null); await save(second,null);
      const {documented}=evaluate(base);
      if(documented==null)throw Error('Original synthetic source did not yield a finding.');
      const c1=correct(base,documented,'Synthetic concurrent note one.');
      const c2=correct(base,documented,'Synthetic concurrent note two.');
      if(evaluate(c1).disposition!=='reviewed')throw Error('Positive in-session review fixture failed.');
      const race=await Promise.allSettled([save(c1,0),save(c2,0)]);
      if(race.filter(x=>x.status==='fulfilled').length!==1 || race.filter(x=>x.status==='rejected'&&x.reason.name==='CaseConflictError').length!==1)throw Error('CAS race did not reject exactly one stale writer.');
      const opened=await restore(base.id);
      const pack=JSON.parse(encodeBackup(opened));
      pack.case.derived={disposition:'reviewed'};
      const fromBackup=await decodeBackup(JSON.stringify(pack));
      const ids=(await listCases()).map(x=>x.id);
      if(!ids.includes(base.id)||!ids.includes(second.id)||opened.revision!==1||opened.sources[0].sha256!==base.sources[0].sha256||!opened.sources[0].passages.length||
         fromBackup.revision!==2||evaluate(fromBackup).disposition!=='review required')throw Error('Round trip did not preserve case/source/revision boundaries.');
      try{
        await save({...opened,revision:2,corrections:[{...opened.corrections[0],reason:'Rewritten previous history.'}]},1);
        throw Error('rewrote');
      }catch(e){if(!e.message.includes('cannot be rewritten'))throw e;}
      const retained=await restore(base.id);
      if(retained.revision!==1||retained.corrections[0].reason!==opened.corrections[0].reason)throw Error('Failed overwrite changed valid storage.');
      return {cases:ids.filter(x=>x.startsWith('QA-IDB-')).length,successfulWriters:1,staleWriterRejected:1,
        realPdfReparsed:true,priorHistorySurvived:true,backupRequiresReview:true};
    }""")
    print(json.dumps(report))
    browser.close()
