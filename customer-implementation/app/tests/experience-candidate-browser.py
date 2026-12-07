"""Measure real Evidence first-use/navigation on disposable loopback Chromium.
Set PYTHONPATH to the archived candidate harness (candidate_support/ui_helpers).
"""
import argparse,json,re,time
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from candidate_support import serve,launch,context,exported,button,tap,to_json
from ui_helpers import open_case,workspace,ui_packet

ap=argparse.ArgumentParser()
ap.add_argument('--out',type=Path,required=True)
ap.add_argument('--baseline',action='store_true')
ap.add_argument('--axe',type=Path)
a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
def rectangle(element):
    return element.evaluate("""e=>{const r=e.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),width:Math.round(r.width)}}""")
def fully_in(box,height):
    return box['top']>=0 and box['bottom']<=height
def wait(p,name):
    expect(p.get_by_role('heading',name=name,exact=True).filter(visible=True)).to_be_visible()
def exact_focus(p,name):
    expect(p.get_by_role('heading',name=name,exact=True).filter(visible=True)).to_be_focused()

with serve() as url,sync_playwright() as pw:
 b=launch(pw);results=[]
 for w,h in [(1440,900),(390,844),(320,740)]:
    m=w<900;c=context(b,w,h,m);p=c.new_page();seen=[];errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    def guard(r):
      if r.request.url.startswith(url) and r.request.method in ('GET','HEAD'):r.continue_()
      else:seen.append(r.request.url);r.abort()
    c.route('**/*',guard)
    t0=time.perf_counter();assert p.goto(url).ok;open_case(p,'Noverafin',m)
    expect(p.locator('.pdf-mark:visible').first).to_be_visible(timeout=15000)
    startup=round((time.perf_counter()-t0)*1000)
    visible_count=lambda loc:loc.filter(visible=True).count()
    source=p.locator('.pdf-mark:visible').first
    expect(p.locator('.viewer-head:visible')).to_contain_text('Previous therapy record')
    reason=p.get_by_role('textbox',name='Review reason').filter(visible=True)
    expect(reason).to_have_count(1)
    if m:
       expect(p.locator('.fast-values')).to_contain_text('120 days')
       expect(p.locator('.fast-values')).to_contain_text('60 days')
       expect(p.locator('.fast-values')).to_contain_text('90 documented days')
       compare=p.locator('.fast-values')
    else:
       expect(p.locator('.detail dl')).to_contain_text('90 documented days')
       compare=p.locator('.detail dl')
    p.screenshot(path=a.out/f'{w}-first-use.png',animations='disabled')
    controls={'comparison':rectangle(compare),'source_highlight':rectangle(source),'reason':rectangle(reason)}
    if not a.baseline:
      g=button(p,'Review source and reason');controls['review_shortcut']=rectangle(g)
      assert fully_in(controls['review_shortcut'],h)
      assert fully_in(controls['comparison'],h)
      assert fully_in(controls['source_highlight'],h),controls
      tap(g,m) if m else g.press('Enter')
      expect(reason).to_be_focused()
      reason.fill('Synthetic source supports only 60 days; the 90-day documentation rule is unresolved.')
      tap(button(p,'Requirements and evidence'),m);wait(p,'Requirements and evidence')
      exact_focus(p,'Requirements and evidence')
      if m:
         tap(button(p,'Return to highlighted source'),m)
         expect(p.locator('.pdf-stage:visible')).to_be_focused()
      tap(button(p,'Open requests'),m)
      exact_focus(p,'Missing information')
      request_path=1
      if m:
         tap(button(p,'Return to highlighted source'),m)
         expect(p.locator('.pdf-stage:visible')).to_be_focused()
      else:
         tap(button(p,'Findings'),m)
      expect(reason).to_have_value('Synthetic source supports only 60 days; the 90-day documentation rule is unresolved.')
      tap(button(p,'Save correction'),m)
      expect(p.get_by_role('status').filter(has_text='Correction saved')).to_be_visible()
      tap(button(p,'Review missing information'),m);exact_focus(p,'Missing information')
    else:
      workspace(p,'Requests',m)
      wait(p,'Missing information')
      request_path=2 if m else 1
    edit=button(p,'Edit routing')
    expect(edit).to_be_visible()
    request_control_y=rectangle(edit)['top']
    p.screenshot(path=a.out/f'{w}-requests.png',animations='disabled')
    if a.axe and not a.baseline:
      p.evaluate(a.axe.read_text())
      audit=p.evaluate("""async()=>{const r=await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:r.violations.map(x=>[x.id,x.nodes.map(n=>n.target)]),incomplete:r.incomplete.map(x=>x.id)}}""")
    else:audit=None
    packet,doc=exported(p,a.out,f'{w}-actual-preparation',lambda:tap(ui_packet(p),m))
    assert '120 days' in packet and '60 days' in packet and '90 documented days' in packet and 'NOT SUBMITTED OR APPROVED' in packet
    if not a.baseline:assert 'Requirement unmet' in packet
    assert not errors and not seen,(errors,seen)
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    results.append({'width':w,'height':h,'baseline':a.baseline,'first_source_ms':startup,
     'direct_request_interactions':request_path,'edit_routing_y':request_control_y,'initial_layout':controls,
     'actual_download':doc,'accessibility':audit})
    to_json(a.out/'receipt.json',results);print(w,'PASS',flush=True);c.close()
 b.close()
