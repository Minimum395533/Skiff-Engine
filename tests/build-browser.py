import os, threading, subprocess, tempfile, shutil
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright


class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), Q)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = "http://127.0.0.1:%d/blocks/" % server.server_port
pw = sync_playwright().start()
b = pw.chromium.launch(executable_path=os.getenv("CHROME") or None)
p = b.new_page(viewport={"width": 1740, "height": 1160})
p.set_default_timeout(7000)
err = []
p.on("pageerror", lambda e: err.append(str(e)))
p.goto(url)
p.wait_for_selector("#classes button")
# Only UI controls and named choices. Start with an empty file, never type JS.
p.set_input_files('#files',dict(name='empty.js',mimeType='text/javascript',buffer=b''))
p.wait_for_function("document.querySelector('#filename').textContent.includes('empty')")
p.locator('#views button').first.click()
def ui(js,args=[]):
    p.evaluate("""args=>{
    const q=s=>document.querySelector(s)
    const click=s=>q(s).click()
    const fill=(n,x)=>{n.value=x;n.dispatchEvent(new Event('input'))}
    const pick=(el,label)=>{
      const opt=Array.from(el.options).find(o=>o.textContent===label)
      if(!opt)throw Error('Missing '+label+' in '+el.textContent.slice(0,400))
      el.value=opt.value;el.dispatchEvent(new Event('change'))
    }
    const confirm=()=>{click('dialog .primary');if(q('dialog[open]')&&!q('dialog .choices'))throw Error(q('#error').textContent)}
    const event=title=>Array.from(document.querySelectorAll('dialog .choice')).find(b=>b.textContent.startsWith(title)).click()
    const block=(el,data)=>{
      const sel=el.querySelector(':scope > .slothead select')
      if(!sel)return fill(el.querySelector('input'),data)
      const [title,...subs]=Array.isArray(data)?data:[data]
      pick(sel,title)
      const kids=el.querySelector(':scope > .branches')
      if(['Number','Text'].includes(title))return fill(kids.querySelector('input'),subs[0])
      if(kids.children.length!==subs.length)throw Error('Wrong arity '+title)
      subs.forEach((d,i)=>block(kids.children[i],d))
    }
    """+js+"}",args)
    assert not err,err
def create(name,settings={},event='Every physics step'):
    ui("""click('#new');fill(q('dialog input'),args[0]);confirm();event(args[1])
    for(let [k,v] of Object.entries(args[2])){
    click('#setting');fill(q('dialog input'),k)
    if(typeof v==='string')pick(q('dialog select'),'Text')
    fill(document.querySelectorAll('dialog input')[1],v);confirm()
    }""",[name,event,settings])
def add(data,depth=0,group=-1):
    ui("""let stack=Array.from(document.querySelectorAll('#board .group.event > .stack')).at(args[2])
    for(let i=0;i<args[1];i++)stack=Array.from(stack.querySelectorAll(':scope > .unit > .stack')).at(-1)
    stack.querySelector(':scope > .build').click()
    block(q('.composer > .slot'),args[0]);confirm()""",[data,depth,group])
    assert '0 JavaScript' in p.inner_text('#status'),p.inner_text('#status')
def num(x):return ['Number',x]
def txt(x):return ['Text',x]
def setting(x):return 'Setting · '+x
def local(x):return 'Local · '+x
def inp(key='action'):return ['Read action',setting(key)]
press=['Read · pressed',inp()]
ground='Actor · grounded'
vx='Actor · vx'
vy='Actor · vy'
create('Move',dict(action='move',runSpeed=220,groundAccel=1800,groundDecel=2000,airAccel=900,airDecel=600))
add(['If','Movement locked'])
add('Return',1)
add(['Create local','x',['Read · x',inp()]])
x=local('x')
add(['Create local','delta',['-',['*',x,setting('runSpeed')],vx]])
add(['Create local','rate',['Choose',ground,['Choose',x,setting('groundAccel'),setting('groundDecel')],['Choose',x,setting('airAccel'),setting('airDecel')]]])
add(['Change by',vx,['*',['sign',local('delta')],['min',['abs',local('delta')],['*',local('rate'),local('dt')]]]])
add(['If',x])
add(['Set variable','Facing',['sign',x]],1)
create('Jump',dict(action='jump',jumpSpeed=470))
add(['If',['And',ground,press]])
add(['Set variable',vy,['Negative',setting('jumpSpeed')]],1)
create('Dash',dict(action='dash',directionAction='move',dashSpeed=800),'When created')
ui("click('#tools .data');click('.createvar');confirm()")
ready='Behavior · canDash'
ui("click('#event');event('Every physics step')")
add(['If',['Or / fallback',['Not',press],['Not',ready]]])
add('Return',1)
add(['Create local','d',['Read · normalized',inp('directionAction')]])
dx=['Read · x',local('d')]
dy=['Read · y',local('d')]
add(['If',['And',['Not',dx],['Not',dy]]])
add(['Set variable',local('d'),['Vector',['Or / fallback','Facing',num(1)],num(0)]],1)
add(['entity · setVelocity',['*',dx,setting('dashSpeed')],['*',dy,setting('dashSpeed')]])
add(['Set variable',ready,'False'])
ui("click('#event');event('When landing')")
add(['Set variable',ready,'True'])
if os.getenv('CAPTURE'):p.screenshot(path=os.environ['CAPTURE']+'/dash.png')
create('Pose')
add(['Set variable',['Read · flipX','Child · pose'],['<','Facing',num(0)]])
add(['AnimatedSprite2D · setState',['Choose',['Not',ground],['Choose',['<',vy,num(0)],txt('rise'),txt('fall')],['Choose',['>',['abs',vx],num(1)],txt('run'),txt('idle')]]])
player=['Has tag','Other actor',txt('player')]
create('Collect',{},'When contact begins')
add(['If',['Not',player]])
add('Return',1)
count=['Field',['Read · vars','Other actor'],txt('shards')]
add(['Change by',count,num(1)])
add(['Log value',['+',txt('Shard collected · '),count]])
add('entity · destroy')
create('Gate',dict(destination='bay'),'When contact begins')
add(['If',player])
add(['game · switchScene',setting('destination')],1)
create('Nested',{},'When created')
ui("click('#define');fill(q('dialog input'),'double');fill(document.querySelectorAll('dialog input')[1],'points');confirm()")
add(['Return value',['*',local('points'),num(2)]])
add(['Repeat','i',num(3)],0,0)
add(['Log value',['Call · double',local('i')]],1,0)
add(['Listen','Child · clock',txt('timeout')],0,0)
ui("""q('.callback .build').click();block(q('.composer > .slot'),['Log value',['Text','Ready']]);confirm()""")
add(['Timer · start',num(1)],0,0)
ui("click('#tools .data');click('.createvar');fill(q('dialog input'),'onFixedUpdate');click('dialog .primary');if(!q('#error').textContent)throw Error('Reserved field accepted');click('#cancel')")
with tempfile.TemporaryDirectory() as tmp:
    with p.expect_download() as dl:p.locator('#save').click()
    path=Path(tmp,'scripts.js')
    dl.value.save_as(path)
    subprocess.run(['node','tests/blocks.js'],env={**os.environ,'BUILT':str(path)},check=True)
print('PASS six behaviors from empty module through UI')
b.close();pw.stop();server.shutdown()
