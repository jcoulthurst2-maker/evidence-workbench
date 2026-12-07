"""Real local Chromium for the versioned synthetic routing workbench.
Requires existing candidate_support.py/ui_helpers.py on the PYTHONPATH.
"""
from argparse import ArgumentParser
from pathlib import Path
import re,time
from playwright.sync_api import expect,sync_playwright
from candidate_support import serve,launch,context,exported,button,tap,to_json
from ui_helpers import open_case,workspace,ui_request,ui_packet
ap=ArgumentParser()
ap.add_argument('--out',required=True,type=Path)
ap.add_argument('--axe',type=Path)
args=ap.parse_args()
out=args.out;out.mkdir(parents=True,exist_ok=True)
def show(p,case,m):
    open_case(p,case,m)
    workspace(p,'Requests',m)
    expect(p.get_by_role('heading',name='Missing information')).to_be_visible()
def choose(p,role,team,m):
    tap(button(p,'Edit routing'),m)
    p.get_by_label('Operational role').select_option(role)
    p.get_by_label('New team').select_option(team)
    tap(button(p,'Preview change'),m)
    expect(p.get_by_role('status').filter(has_text='Preview · not applied')).to_contain_text(team)
def save(p,m):
    tap(button(p,'Confirm routing change'),m)
    expect(p.get_by_role('status').filter(has_text='Local routing revision')).to_be_visible()
def back(p,m):tap(button(p,'Back to cases'),m)
def fetch(p,tag,m,packet=False):
    return exported(p,out,tag,lambda:tap(ui_packet(p) if packet else ui_request(p),m))
def eq_text(before,after):
    # Local routing changes may change labels and the preparation snapshot digest,
    # not the original assertion, supporting citations or clinical findings.
    norm=lambda t:re.sub(r'Preparation SHA-256 [a-f0-9]{64}\s*\|\s*NORTHSTAR-REQUESTS v2(?: / local r1)?','',
                         t.replace('Therapy documentation desk','Follow-up coordination desk'))
    assert norm(before)==norm(after)
def caught(p,expectation,trigger):
    got=[]
    handler=lambda r:got.append(r.suggested_filename)
    p.on('download',handler)
    try:
        trigger()
        expect(p.get_by_role('alert').filter(has_text=expectation)).to_be_visible()
        assert not got,got
    finally:p.remove_listener('download',handler)

with serve() as url,sync_playwright() as pw:
    b=launch(pw);results=[]
    for w,h in [(1440,900),(390,844),(320,740)]:
        m=w<900;c=context(b,w,h,m);p=c.new_page();errors=[];egress=[]
        c.on('page',lambda page:page.on('pageerror',lambda e:errors.append(str(e))))
        p.on('pageerror',lambda e:errors.append(str(e)))
        def guard(r):
            if r.request.url.startswith(url) and r.request.method in ('GET','HEAD'):r.continue_()
            else:egress.append(r.request.url);r.abort()
        c.route('**/*',guard)
        assert p.goto(url).ok;show(p,'Noverafin',m)
        t0=time.perf_counter();base,original=fetch(p,f'{w}-northstar-original',m)
        base_export_ms=round((time.perf_counter()-t0)*1000)
        packet,initial_packet=fetch(p,f'{w}-packet-original',m,True)
        assert 'Therapy documentation desk' in base and 'Treating clinician / specialist' in base
        q=c.new_page();assert q.goto(url).ok;show(q,'Noverafin',m)
        choose(q,'Treating team','Clinic documentation desk',m)
        t0=time.perf_counter()
        choose(p,'Treating team','Follow-up coordination desk',m)
        snapshot=out/f'{w}-preview.png'
        p.screenshot(path=snapshot,animations='disabled')
        before,draft=fetch(p,f'{w}-northstar-draft-ignored',m)
        assert draft['sha256']==original['sha256'] and before==base
        save(p,m)
        with_preview_download_ms=round((time.perf_counter()-t0)*1000)
        expect(p.locator('.pa-routing')).to_contain_text('NORTHSTAR-REQUESTS v2 / local r1')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        if args.axe:
            p.evaluate(args.axe.read_text())
            audit=p.evaluate("""async()=>{const v=await axe.run('.route-editor',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:v.violations.map(x=>[x.id,x.nodes.map(n=>n.target)]),incomplete:v.incomplete.map(x=>x.id)}}""")
            assert not audit['violations'],audit
        else:audit=None
        p.screenshot(path=out/f'{w}-committed.png',animations='disabled')
        t0=time.perf_counter();active,cap=fetch(p,f'{w}-northstar-current',m)
        current_export_ms=round((time.perf_counter()-t0)*1000)
        reviewed,final_packet=fetch(p,f'{w}-packet-current',m,True)
        eq_text(base,active);eq_text(packet,reviewed)
        assert cap['sha256']!=original['sha256'] and final_packet['sha256']!=initial_packet['sha256']
        assert 'Follow-up coordination desk' in active and '90 days' in active
        assert 'Treating clinician / specialist' in active and 'NOT SUBMITTED OR APPROVED' in reviewed
        caught(q,'superseded',lambda:tap(button(q,'Confirm routing change'),m))
        caught(q,'Another tab changed this routing',lambda:tap(ui_request(q),m))
        q.close()
        p.reload();show(p,'Noverafin',m)
        repeat,replay=fetch(p,f'{w}-northstar-persisted',m)
        assert replay['sha256']==cap['sha256'] and repeat==active
        back(p,m);show(p,'Serevanta',m)
        other,east=fetch(p,f'{w}-eastfield-unaffected',m)
        assert 'EASTFIELD-REQUESTS v1' in other and 'Follow-up coordination desk' not in other
        assert not errors and not egress,(errors,egress)
        results.append(dict(width=w,old_default_download_ms=base_export_ms,
           new_routed_download_ms=current_export_ms,scripted_five_controls_plus_preview_download_ms=with_preview_download_ms,
           old_customer_UI_reassignment_available=False,new_customer_controls=5,
           route_draft_bytes_equal=True,scope_isolated=True,clinical_export_text_equivalent=True,stale_write_and_download_denied=True,
           pure_repeat_bytes_equal=True,artifacts=[original,draft,cap,initial_packet,final_packet,replay,east],audit=audit))
        to_json(out/'enterprise-routing-receipt.json',results);print(w,'PASS',flush=True);c.close()
    b.close()
