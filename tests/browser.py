"""Run from kit root with Python, Playwright and Chromium."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import threading,os,json,platform
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%server.server_port
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.getenv('CHROME') or None,args=['--autoplay-policy=no-user-gesture-required'])
 print(platform.platform(),browser.version)
 p=browser.new_page(viewport={'width':1440,'height':900})
 p.set_default_timeout(6000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url)
 p.wait_for_selector('#inspect h3')
 p.wait_for_timeout(500)
 p.screenshot(path='tests/studio.png')
 p.click('#pause')
 p.check('#physics');p.check('#paths')
 p.locator('#tree button').filter(has_text='Dash').first.click()
 speed=p.locator('[data-key=dashSpeed]')
 speed.fill('950');speed.press('Enter')
 p.click('#step')
 p.wait_for_timeout(200)
 assert speed.input_value()=='950'
 with p.expect_download() as download:p.click('#save')
 assert json.loads(download.value.path().read_text())['props']['dashSpeed']==950
 p.locator('#tree button').filter(has_text='pose').first.click()
 p.wait_for_selector('[data-key=frame]')
 p.click('#pause')
 p.keyboard.down('d')
 p.wait_for_function("document.querySelector('#actions').innerText.includes('1 , 0')")
 p.keyboard.up('d')
 print('PASS 32: runtime edit, export, step, overlays, animation and input')
 p.click('#bind');p.locator('#profiles button').last.click();p.keyboard.press('x')
 p.get_by_text('Done',exact=True).click()
 p.reload();p.wait_for_function("document.querySelector('#dashKeys').textContent==='X'")
 p.keyboard.press('x')
 p.wait_for_function("Number(document.querySelector('[data-key=x]').value)>100")
 print('PASS saved binding and relaunch')
 p.click('#bind');p.click('#reset');p.get_by_text('Done',exact=True).click()
 # Feed actual browser keyboard events at controlled render boundaries.
 p.add_init_script('''let queue=[];window.requestAnimationFrame=cb=>queue.push(cb);let at;window.framesForTest=n=>{if(!at)at=performance.now();for(let i=0;i<n;i++){at+=1000/60;let batch=queue;queue=[];for(let cb of batch)cb(at)}}''')
 p.reload()
 p.evaluate('framesForTest(10)')
 def tick(n):
  p.evaluate('(n)=>framesForTest(n)',n)
 def tap(k):
  p.keyboard.press(k);tick(1)
 p.keyboard.down('d');tick(15);tap('Space');tick(32);tap('Space');tick(160)
 print('at step',p.locator('[data-key=x]').input_value())
 tap('Space');tick(19);tap('Shift');tick(28);p.keyboard.up('d')
 print(p.locator('#level').text_content(),p.locator('[data-key=vars]').input_value())
 assert 'dusk' in p.locator('#level').text_content()
 assert json.loads(p.locator('[data-key=vars]').input_value())['shards']==2
 print('PASS browser keyboard route')
 p.close()
 p=browser.new_page()
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto(url+'blank/')
 result=p.evaluate("""async()=>{
 const {Game}=await import('/engine/game.js')
 const g=new Game()
 const audio=new Uint8Array(8044),v=new DataView(audio.buffer)
 for(let [offset,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])audio.set(new TextEncoder().encode(s),offset)
 for(let [o,n] of [[4,8036],[16,16],[24,8000],[28,8000],[40,8000]])v.setUint32(o,n,true)
 for(let [o,n] of [[20,1],[22,1],[32,1],[34,8]])v.setUint16(o,n,true)
 for(let i=44;i<audio.length;i++)audio[i]=128+20*Math.sin(i*.3)
 await g.assets.load('tone',URL.createObjectURL(new Blob([audio],{type:'audio/wav'})),'audio')
 let a=g.create('AudioPlayer','tone',{asset:'tone',volume:.4})
 await a.play();let out=[a.playing,a.sound.volume];a.pause();out.push(a.playing);await a.resume();out.push(a.playing);a.stop();return [...out,a.playing,a.sound.currentTime]
 }""")
 assert result==[True,.4,False,True,False,0],result
 print('PASS 37: HTMLAudioElement state and volume')
 p.goto(url+'tests/bench.html')
 p.wait_for_function("document.querySelector('pre').textContent.startsWith('[')",timeout=30000)
 print('41',p.inner_text('pre'))
 assert not errors,errors
