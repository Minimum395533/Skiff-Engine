"""Exercise recovery and failed edits in both the module editor and ZIP workspace."""
import os, threading, io, zipfile
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = "http://127.0.0.1:%s/blocks/" % server.server_port
project = Path("blocks/project.js").exists()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME"))
    p = browser.new_page(viewport=dict(width=1440, height=900))
    p.set_default_timeout(5000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(url + ("#project" if project else ""))
    p.wait_for_selector("#board .unit")
    original = p.input_value("#code")
    def button(name):
        p.get_by_role("button", name=name, exact=True).click()
    def put(body):
        p.fill("#code", original + "\nexport class Probe extends ScriptNode {\n  onFixedUpdate(dt) {\n"+body+"\n  }\n}")
        p.locator("#classes button").filter(has_text="Probe").click()
    for source, index, reason in [
        ("let points=2; if(true){let points=8; this.game.log(points)}",2,"still used"),
        ("while(true){break;}",1,"stopping point"),
        ('this.game.log("A")\nthis.enabled=true;\n(this.game.log("B"))',1,"join neighboring"),
    ]:
        put(source)
        before = p.input_value("#code")
        p.locator("#board .unit .more").nth(index).click()
        button("Delete this statement")
        assert reason in p.inner_text("#error"),p.inner_text("#error")
        assert p.input_value("#code")==before
        p.click("#cancel")
    put("this.entity.setVelocity(100, 200);")
    before = p.input_value("#code")
    p.locator("#board .more").first.click()
    button("Build value 1")
    p.locator(".slot select").first.select_option(label="Actor · grounded")
    button("Replace value")
    assert "finite numbers" in p.inner_text("#error")
    assert p.input_value("#code")==before
    p.click("#cancel")
    put("    let extra = 4;\n    this.entity.setVelocity(this.entity.grounded, 50);\n    return;\n    this.game.log(1);")
    broken = p.input_value("#code")
    p.click("#diagnostics")
    assert p.locator(".diagnostic strong").all_text_contents()[0].startswith('Error')
    assert [x.split(' · ')[0] for x in p.locator(".diagnostic strong").all_text_contents()]==['Error','Warning','Suggestion']
    if os.getenv("CAPTURE"):
        p.screenshot(path=os.environ["CAPTURE"]+"/Diagnostics.png")
    p.locator(".diagnostic").first.click()
    assert p.locator("#code").evaluate("e=>e.value.slice(e.selectionStart).startsWith('this.entity.setVelocity(this.entity.grounded')")
    if project:
        for action in ["play","studio"]:
            p.click("#"+action)
            assert not p.locator("iframe").count()
            assert "Repair" in p.inner_text("#status")
        p.click("#menu")
        button("Export Game…")
        assert "Repair" in p.inner_text("#error")
        p.click("#cancel")
        p.click("#menu")
        button("Save Project")
        with p.expect_download() as event:
            button("Save Draft As…")
        with zipfile.ZipFile(event.value.path()) as archive:
            assert archive.read("demo/scripts.js").decode()==broken
    p.fill("#code",original)
    assert p.inner_text("#diagnostics")=="✓ Checks"
    assert not errors,errors
    print("PASS blocked edits preserve source, levels, navigation, recovery", "and project gates" if project else "")
    browser.close()
server.shutdown()
