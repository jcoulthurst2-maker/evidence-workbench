"""Actual Chromium regression for synthetic file loading, queue focus and accessible names."""
import argparse,json,re
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from playwright.sync_api import sync_playwright,expect

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_):pass

parser=argparse.ArgumentParser()
parser.add_argument('--chrome',required=True,type=Path)
parser.add_argument('--dist',required=True,type=Path)
parser.add_argument('--out',required=True,type=Path)
parser.add_argument('--focus-only',action='store_true')
a=parser.parse_args()
a.out.mkdir(parents=True,exist_ok=True)
dist=a.dist.resolve()
mount=re.search(r'(?:href|src)="(/evidence-workbench/[^/]+/)assets/',(dist/'index.html').read_text()).group(1)
results=[]
with TemporaryDirectory() as d,sync_playwright() as runner:
    root=Path(d); mount_dir=root/mount.strip('/')
    mount_dir.parent.mkdir(); mount_dir.symlink_to(dist,target_is_directory=True)
    s=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=root));Thread(target=s.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{s.server_port}'+mount
    browser=runner.chromium.launch(executable_path=a.chrome.resolve(),args=['--no-sandbox'])
    try:
        sizes=[(1440,900)] if a.focus_only else [(1440,900),(390,844),(320,740)]
        for w,h in sizes:
            mobile=w<900
            context=browser.new_context(viewport={'width':w,'height':h},has_touch=mobile,is_mobile=mobile,accept_downloads=True,service_workers='block')
            page=context.new_page()
            blocked=[]; errors=[]; pending=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            def route(r):
                if not r.request.url.startswith(base) or r.request.method not in ('GET','HEAD'):
                    blocked.append(r.request.url);r.abort()
                elif not mobile and r.request.url.endswith('/pa-renewal-order.pdf') and not pending:
                    pending.append(r)
                else:r.continue_()
            context.route('**/*',route)
            assert page.goto(base).ok
            entry=page.locator('.mobile-row:visible,.case-open:visible').filter(has_text='Noverafin').first
            expect(entry).to_be_visible(timeout=15000)
            stability=None
            if not mobile:
                expect(page.get_by_role('status').filter(has_text=re.compile('Preparing [0-9]+ cases?'))).to_be_visible()
                page.get_by_role('textbox',name='Search cases').focus()
                for _ in range(20):
                    page.keyboard.press('Tab')
                    if entry.evaluate('(el)=>el===document.activeElement'):break
                expect(entry).to_be_focused()
                assert len(pending)==1
                before=entry.element_handle()
                pending.pop().continue_()
                expect(page.locator('.case-open:visible').filter(has_text='Serevanta')).to_be_visible(timeout=15000)
                same_node=before.evaluate('(el)=>el.isConnected')
                same_focus=entry.evaluate('(el)=>el===document.activeElement')
                stability={'same_node':same_node,'same_focus':same_focus}
                print('queue re-render',stability,flush=True)
                assert same_node and same_focus,stability
                page.keyboard.press('Enter')
            else:entry.tap()
            expect(page.get_by_role('heading',name=re.compile('Noverafin'))).to_be_visible(timeout=15000)
            expect(page.locator('.pdf-mark:visible').first).to_be_visible(timeout=15000)
            if a.focus_only:continue
            zoom=page.locator('.zoom-text:visible')
            expect(zoom).to_have_accessible_name('100% · Reset zoom')
            page.get_by_role('button',name='Zoom in',exact=True).filter(visible=True).click()
            expect(zoom).to_have_accessible_name('125% · Reset zoom')
            zoom.press('Enter')
            expect(zoom).to_have_accessible_name('100% · Reset zoom')
            packet=page.get_by_role('button',name=re.compile(r'^(Download )?(authorization|preparation)( preparation)? packet$',re.I)).filter(visible=True).first
            if not mobile:
                expect(packet).to_have_accessible_name('Preparation packet')
                expect(packet).to_have_text('Preparation packet')
            with page.expect_download() as d:
                packet.tap() if mobile else packet.press('Enter')
            target=a.out/f'{w}-preparation.pdf';d.value.save_as(target)
            assert target.read_bytes().startswith(b'%PDF-') and target.stat().st_size>10000
            page.screenshot(path=a.out/f'{w}-corrected-workspace.png',animations='disabled')
            if not mobile:
                back=page.get_by_role('button',name='Back to cases')
                back.press('Enter')
                expect(page.get_by_role('textbox',name='Search cases')).to_be_focused()
                for _ in range(20):
                    page.keyboard.press('Tab')
                    if entry.evaluate('(el)=>el===document.activeElement'):break
                expect(entry).to_be_focused()
                page.keyboard.press('Enter')
                expect(page.get_by_role('heading',name=re.compile('Noverafin'))).to_be_visible(timeout=15000)
            assert not blocked and not errors,(blocked,errors)
            results.append({'width':w,'queue_stability':stability,'dynamic_zoom_names':True,'real_packet':target.name})
            context.close()
    finally:
        browser.close();s.shutdown();s.server_close()
        (a.out/'receipt.json').write_text(json.dumps(results,indent=2))
