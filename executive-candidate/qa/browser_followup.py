from playwright.sync_api import sync_playwright,expect
import os,json
URL=os.environ.get('EVIDENCE_QA_URL','http://127.0.0.1:8080/evidence-workbench/executive-candidate/operations.html')
R=os.environ.get('EVIDENCE_QA_RECEIPTS','qa-receipts');os.makedirs(R,exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(**({'executable_path':os.environ['EVIDENCE_QA_CHROMIUM']} if 'EVIDENCE_QA_CHROMIUM' in os.environ else {}))
 for width in [1440,390,320]:
  pg=b.new_page(viewport={'width':width,'height':900},accept_downloads=True)
  pg.set_default_timeout(15000)
  errors=[];bad=[]
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
  pg.on('response',lambda r:bad.append((r.status,r.url)) if r.status>=400 else None)
  pg.goto(URL); expect(pg.locator('.case-open').first.or_(pg.locator('.mobile-row').first).first).to_be_attached()
  def btn(label,exact=True):return pg.get_by_role('button',name=label,exact=exact)
  def row(id):return pg.locator('button.row').filter(has_text=id)
  def txt():return pg.locator('article').inner_text()
  expect(pg.get_by_text('Follow-up desk',exact=True)).to_have_count(1)
  btn('View follow-ups').focus();pg.keyboard.press('Enter');expect(btn('Hide follow-ups')).to_be_focused();row('PA-2401').focus();pg.keyboard.press('Enter');expect(row('PA-2401')).to_be_focused()
  btn('Start follow-up').click();expect(pg.locator('output')).to_contain_text('Choose a future')
  pg.get_by_label('Assign to').select_option('Clinical reviewer')
  pg.get_by_label('Due in').select_option('1 h')
  btn('Start follow-up').click();expect(row('PA-2401')).to_contain_text('waiting')
  btn('Record reply').click();expect(btn('Resolve follow-up')).to_be_disabled()
  pg.get_by_label('Follow up again').select_option('Wrong document')
  expect(row('PA-2401')).to_contain_text('waiting')
  pg.get_by_label('Follow up again').select_option('Deadline at risk');expect(row('PA-2401')).to_contain_text('Appeals lead')
  btn('Record reply').click();pg.get_by_role('checkbox').check();btn('Resolve follow-up').click()
  expect(row('PA-2401')).to_contain_text('resolved')
  pg.screenshot(path=f'{R}/resolved-{width}.png',full_page=True)
  btn('Reopen').click();expect(row('PA-2401')).to_contain_text('draft')
  pg.reload();btn('View follow-ups').click();row('PA-2401').click()
  assert 'Wrong document' in txt() and 'Reopen' in txt()
  assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth')
  pg.screenshot(path=f'{R}/desk-{width}.png',full_page=True)
  search=pg.get_by_placeholder('Search case, medication or ID');search.fill('Serevanta');btn('Open case').click();expect(pg.locator('output')).to_contain_text('Case hidden');search.fill('');expect(pg.locator('.case-open,.mobile-row').filter(has_text='PA-2401').first).to_be_attached()
  for id,name in [('PA-2401','Noverafin'),('PA-2402','Serevanta'),('PA-2403','Taluvin')]:
   row(id).click()
   btn('Open case').click()
   try:
    expect(pg.get_by_text(id+' ·',exact=False).filter(visible=True).first).to_be_visible(timeout=3000)
    expect(pg.get_by_role('button',name='Draft preparation packet').or_(pg.get_by_role('button',name='Download authorization packet'))).to_be_visible(timeout=12000)
   except Exception as e:
    print(width,id,'OPEN FAILURE',str(e)[:300],pg.locator('body').inner_text()[:500],flush=True);raise
   body=pg.locator('body').inner_text()
   assert name in body
   if id=='PA-2401':
    assert '120 days' in body and '60 days' in body and '90 documented days' in body and '4 open' in body
   print(width,id,'opened',body[:200].replace('\n',' '),flush=True)
   if width==1440:
    with pg.expect_download() as d: pg.get_by_role('button',name='Draft preparation packet').click()
    d.value.save_as(f'{R}/{id}-draft.pdf')
   # Back using header visible on case
   print('BACK',pg.get_by_role('button').all_text_contents()[:6],flush=True)
   pg.get_by_role('button',name='Back to cases').click()
   expect(pg.get_by_text('Authorization work queue')).to_be_visible()
   expect(pg.get_by_text('Follow-up desk',exact=True)).to_have_count(1)
   if btn('View follow-ups').count():btn('View follow-ups').click()
  print('RESULT',width,errors,bad,flush=True)
  assert not errors and not bad
  # Set and advance a real UI deadline via Playwright's synthetic clock.
  pg.clock.install()
  row('PA-2402').click();pg.get_by_label('Due in').select_option('1 h');btn('Start follow-up').click()
  pg.clock.fast_forward(3601000);btn('Overdue').click();expect(row('PA-2402')).to_contain_text('Overdue');expect(row('PA-2401')).to_have_count(0)
  print('OVERDUE',width,'passed',flush=True)
  pg.close()
