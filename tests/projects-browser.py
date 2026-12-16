import os, threading, tempfile, zipfile,io,json
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
def serve(folder):
    http=ThreadingHTTPServer(('127.0.0.1',0),lambda *args:Quiet(*args,directory=folder))
    threading.Thread(target=http.serve_forever,daemon=True).start()
    return 'http://127.0.0.1:%s/'%http.server_port
url=serve('.')
with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME'))
 p=b.new_page(viewport={'width':1500,'height':960})
 p.set_default_timeout(6000)
 p.on('pageerror',lambda e:print('pageerror',e))
 p.on('console',lambda m:print(m.text[:160]) if m.type=='error' else None)
 def btn(name):p.get_by_role('button',name=name,exact=True).click()
 def menu():p.locator('#menu').click()
 def save(name):
    with p.expect_download() as event:btn(name)
    f=event.value
    path=Path(tmp,f.suggested_filename)
    f.save_as(path)
    return path
 def capture(name):
    if os.environ.get('CAPTURE'):p.screenshot(path=os.environ['CAPTURE']+'/'+name+'.png')
 def verify(page):
    page.wait_for_function('document.querySelector("canvas")?.width>300 || document.querySelector("pre")?.textContent.length>0')
    assert not page.inner_text('pre'),page.inner_text('pre')[:200]
    assert page.locator('canvas').evaluate('c=>c.width')==800
 p.goto(url+'blocks/#project')
 p.wait_for_selector('#board .unit')
 btn('800');p.locator('dialog input').first.fill('650');p.locator('dialog .primary').click()
 menu();capture('project-menu')
 path=save('Download ZIP copy')
 with zipfile.ZipFile(path) as z:
    assert b'num(650)' in z.read('demo/scripts.js')
    assert z.testzip()==None
    print(z.namelist())
 p.reload();p.wait_for_selector('#board .unit')
 menu()
 p.set_input_files('#zipfile',str(path))
 btn('Open for editing')
 assert 'num(650)' in p.input_value('#code')
 p.click('#play')
 frame=p.frame_locator('iframe')
 frame.locator('canvas').wait_for()
 p.wait_for_timeout(650)
 assert frame.locator('canvas').evaluate('c=>c.width')==800,frame.locator('pre').inner_text()
 capture('preview')
 p.click('#cancel')
 p.click('#studio')
 studio=p.frame_locator('.studioPreview')
 studio.locator('#tree button').filter(has_text='Dash').first.click()
 d=studio.locator('[data-key="dashSpeed"]')
 d.fill('617');d.press('Tab')
 capture('studio-project')
 btn('Apply reviewed value')
 assert 'num(617)' in p.input_value('#code')
 p.click('#studio')
 studio.locator('#tree button').filter(has_text='hero').first.click()
 x=studio.locator('[data-key="x"]')
 x.fill('92');x.press('Tab')
 btn('Apply reviewed value')
 assert 'second ? 93 : 92' in p.input_value('#code')
 p.click('#undo')
 assert 'second ? 93 : 72' in p.input_value('#code')
 p.click('#undo')
 assert 'num(650)' in p.input_value('#code')
 p.click('#redo')
 assert 'num(617)' in p.input_value('#code')
 p.click('#undo')
 print('PASS inspector scoped changes and undo across files')
 for label in ['Offline HTML · open directly','Web ZIP · extract and serve index.html']:
    menu();btn('Export Game…')
    file=save(label)
    tab=b.new_page()
    tab.on('pageerror',lambda e:print('build error',e))
    tab.set_default_timeout(5000)
    if file.suffix=='.html':tab.goto(file.as_uri())
    else:
        with zipfile.ZipFile(file) as archive:archive.extractall(tmp)
        tab.goto(serve(tmp))
    verify(tab)
    print('PASS',file.name)
    tab.close()
 print('PASS save and reopen, play')
 # Index a new local asset, update its literal use, and undo both together.
 p.locator('#views [data-view="code"]').click()
 original=p.input_value('#code')
 p.fill('#code',original+'\nfunction sample(game){return game.assets.load("leaf","assets/leaf.png")}\n')
 menu();btn('Project files & assets')
 p.set_input_files('dialog input[type="file"]',dict(name='leaf.png',mimeType='image/png',buffer=b'asset bytes'))
 btn('assets/leaf.png')
 p.locator('dialog input').last.fill('assets/tree.png')
 btn('Rename and update references')
 p.click('#cancel')
 assert 'assets/tree.png' in p.input_value('#code')
 p.click('#undo')
 assert 'assets/leaf.png' in p.input_value('#code')
 p.click('#redo')
 menu();assetpath=save('Download ZIP copy')
 with zipfile.ZipFile(assetpath) as z:
    assert z.read('assets/tree.png')==b'asset bytes'
    assert 'assets/leaf.png' not in z.namelist()
    assert b'assets/tree.png' in z.read('demo/scripts.js')
 print('PASS asset add, rename, grouped undo and saved bytes')
 # Draft after an error must include the exact broken source, even after reopening.
 p.locator('#views [data-view="split"]').click()
 broken=p.input_value('#code')+'\nif ('
 p.fill('#code',broken)
 p.wait_for_timeout(900)
 menu();btn('Save Project')
 draft=save('Save Draft As…')
 with zipfile.ZipFile(draft) as z:assert z.read('demo/scripts.js').decode()==broken
 p.click('#undo')
 menu();btn('Recovery copies…')
 p.locator('dialog .choice').filter(has_text='Glass Harbor').first.click()
 btn('Open for editing')
 assert p.input_value('#code')==broken
 print('PASS separate draft and IndexedDB recovery')
 p.reload();p.wait_for_selector('#board .unit')
 # Use simulated file handles to verify conflict and write-back behavior.
 p.evaluate("""async bytes=>{
    window.original=new Uint8Array(bytes)
    window.local=new Uint8Array(bytes)
    window.writes=0
    window.handle={name:'outside.zip',getFile:async()=>new File([window.local],'outside.zip'),createWritable:async()=>({write:async b=>window.next=b,close:async()=>{window.writes++;window.local=window.next},abort:async()=>{}})}
    window.showOpenFilePicker=async()=>[window.handle]
 }""",list(path.read_bytes()))
 menu();btn('Open ZIP for local editing…');btn('Open for editing')
 btn('650');p.locator('dialog input').first.fill('731');p.locator('dialog .primary').click()
 p.evaluate("window.local[2]^=1")
 menu();btn('Save Project')
 p.wait_for_selector('text=File changed on disk')
 assert p.evaluate('window.writes')==0
 p.click('#cancel');p.evaluate('window.local=new Uint8Array(window.original)')
 menu();btn('Save Project')
 p.wait_for_selector('text=Saved and verified')
 assert p.evaluate('window.writes')==1
 with zipfile.ZipFile(io.BytesIO(bytes(p.evaluate('Array.from(window.local)')))) as z:assert b'num(731)' in z.read('demo/scripts.js')
 print('PASS simulated disk conflict and verified write')
 menu()
 p.set_input_files('#zipfile',dict(name='broken.zip',mimeType='application/zip',buffer=b'invalid'))
 p.wait_for_selector('#error:not(:empty)')
 assert 'num(731)' in p.input_value('#code')
 p.click('#cancel')
 print('PASS invalid archive retains prior session')
 for kind,width in [('blank',800),('second',640)]:
    menu();btn('New Project…')
    p.locator('dialog input').first.fill(kind)
    p.locator('dialog select').select_option(kind)
    btn('Create project')
    p.wait_for_function("k=>document.querySelector('#projectTitle').textContent.startsWith(k)",arg=kind)
    menu();save('Download ZIP copy')
    p.click('#play')
    frame=p.frame_locator('iframe')
    frame.locator('canvas').wait_for()
    p.wait_for_timeout(500)
    assert frame.locator('canvas').evaluate('c=>c.width')==width,frame.locator('pre').inner_text()
    p.click('#cancel')
    print('PASS',kind,'starter and preview')
 b.close()
