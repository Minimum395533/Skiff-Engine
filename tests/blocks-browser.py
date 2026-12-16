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


def shot(k):
    if os.getenv("CAPTURE"):
        Path(os.environ["CAPTURE"]).mkdir(exist_ok=True, parents=True)
        p.screenshot(path=str(Path(os.environ["CAPTURE"], "Skiff-" + k + ".png")))


print(err, p.inner_text("#status"))
shot("split")


def click(x):
    p.locator(x).click()


def button(name):
    p.get_by_role("button", name=name, exact=True).click()


def src():
    return p.input_value("#code")


def confirm():
    click("dialog .primary")


def behavior(name):
    p.locator("#classes button").filter(has_text=name).first.click()


original = Path("demo/scripts.js").read_text()
assert src() == original
for name in ["Move", "Jump", "Dash", "Pose", "Collect", "Gate"]:
    behavior(name)
    assert "0 JavaScript" in p.inner_text("#status"), name
behavior("Dash")
piece = p.locator('#pieces [aria-label="Set velocity"]')
piece.click()
assert p.locator("dialog select").first.is_visible()
p.keyboard.press("Escape")
dest = p.locator("#board .group.event").first.locator(".add").first
a, z = piece.bounding_box(), dest.bounding_box()
for cancel in [True, False]:
    p.mouse.move(a["x"] + 18, a["y"] + 15)
    p.mouse.down()
    p.mouse.move(z["x"] + 35, z["y"] + 6, steps=8)
    assert p.locator(".snapline").is_visible(), err
    if cancel:
        p.keyboard.press("Escape")
    else:
        shot("snap")
    p.mouse.up()
    if cancel:
        assert src() == original
assert src() == original.replace(
    "    this.canDash = true;",
    "    this.canDash = true;\n    this.entity.setVelocity(200, -100);",
    1,
), (err, p.inner_text("#status"))
click("#undo")
assert src() == original
button("Sensing")
assert p.locator("#pieces .input").count() > 0
button("Events")
p.locator("#pieces").get_by_text("When created", exact=True).click()
assert src() == original
p.fill("#search", "landing")
shot("events")
p.locator("#pieces").get_by_text("When landing", exact=True).click()
assert src() == original
behavior("Dash")
button("Motion")
print("PASS drag, snap, cancel, exact source, undo and categories")
button("800")
p.locator("dialog input").first.fill("650")
confirm()
assert src() == original.replace("num(800)", "num(650)")
print("PASS six structured demo classes and literal-only edit")
changed = src().replace("d.y * this.dashSpeed);", "d.y * this.dashSpeed * 0.75);")
p.fill("#code", changed)
behavior("Dash")
assert p.locator("#board").get_by_text("0.75", exact=True).count() == 1
behavior("Dash")
p.locator(".motion.unit .op").last.click()
p.locator("dialog button").filter(has_text="Keep only d.y").first.click()
assert src() == original.replace("num(800)", "num(650)")
click("#undo")
assert src() == changed
click("#redo")
assert "0.75" not in src()
p.fill("#code", changed + "\nif (")
assert p.is_disabled("#save") and "paused" in p.inner_text("#status")
click("#undo")
assert not p.is_disabled("#save")
print("PASS code to blocks, operator edit, undo, redo and broken draft recovery")
behavior("Dash")
click("#setting")
p.locator("dialog input").first.fill("jumpHeight")
confirm()
assert "jumpHeight" in src()
click("#undo")
click("#new")
confirm()
p.locator("dialog button").filter(has_text="When landing").click()
p.locator("#board .add").first.click()
p.locator("dialog input").fill("Log landing")
p.locator(".choice").first.click()
confirm()
assert "Landed on" in src() and "onLand(hit)" in src()
landing = src()
shot("landing")
click("#attach")
confirm()
assert 'behavior("hero", "LandingNote")' in src()
project = src()
with tempfile.TemporaryDirectory() as temp:
    for folder in ["demo", "engine"]:
        shutil.copytree(folder, Path(temp, folder))
    shutil.copy("package.json", temp)
    Path(temp, "demo/scripts.js").write_text(landing)
    Path(temp, "demo/project.js").write_text(project)
    subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            """import {project} from './demo/project.js';
 const g=project();for(let key of ['pilot','gem','ground','ledge','block','dawn','night','gate','lift'])g.assets.add(key,{})
 g.switchScene('bay');g.step();g.step();if(g.logs.length!==1||!g.logs[0].includes('Landed on quay'))throw Error(g.logs.join());""",
        ],
        cwd=temp,
        check=True,
    )
print("PASS new setting, behavior, hook, logging and project attachment")
p.select_option("#file", "scripts.js")
with p.expect_download() as dl:
    click("#save")
assert dl.value.path().read_text() == landing
print("PASS download")
behavior("Jump")
p.locator("#board .add").last.click()
p.locator("dialog input").fill("velocity")
shot("palette")
p.locator(".choice").first.click()
p.locator("dialog input").first.fill("330")
shot("velocity")
confirm()
assert "setVelocity(330, -100)" in src()
click("#undo")
p.fill("#code", original)
behavior("Dash")
button("Blocks")
shot("blocks")
button("Split")
button("800")
p.locator("dialog input").fill("650")
confirm()
p.fill("#code", changed)
behavior("Dash")
p.locator(".motion.unit .verb").first.click()
shot("edited")
with p.expect_download() as dl:
    click("#save")
assert dl.value.path().read_text() == changed
print("PASS guided velocity and saved hand-edited source")
p.fill("#code", original + "\nif (")
assert p.locator("#tray").get_attribute("inert") is not None
shot("recovery")
click("#undo")

p.fill(
    "#code",
    original
    + "\nexport class Custom extends ScriptNode { onCreate(){ this.x = tag`a`; }}",
)
behavior("Custom")
assert "1 JavaScript card" in p.inner_text("#status")
p.set_input_files(
    "#files",
    {
        "name": "guest.js",
        "mimeType": "text/javascript",
        "buffer": b"\xef\xbb\xbf// test\r\nwindow.DONT_RUN=true;\r\n",
    },
)
assert not p.evaluate("window.DONT_RUN") and "1 JavaScript card" in p.inner_text(
    "#status"
)
with p.expect_download() as dl:
    click("#save")
assert (
    dl.value.path().read_bytes() == b"\xef\xbb\xbf// test\r\nwindow.DONT_RUN=true;\r\n"
)
print("PASS preserved code cards, BOM and CRLF without executing module")
# Mock only the native file chooser and file handle to simulate a concurrent disk edit.
p.evaluate("""() => {
 window.disk='export const version = 1;'
 window.showOpenFilePicker=async()=>[{getFile:async()=>new File([window.disk],"conflict.js"),createWritable:()=>{throw Error("Unexpected overwrite")}}]
}""")
click("#open")
p.locator("dialog .choice").nth(1).click()
p.wait_for_function("document.querySelector('#filename').textContent==='conflict.js'")
p.fill("#code", "export const version = 2;")
p.evaluate("window.disk='export const version = 3;'")
click("#save")
p.wait_for_selector("dialog[open] #heading")
assert "File changed" in p.inner_text("#heading")
p.locator("dialog .choice").last.click()
assert "3" in src()
click("#undo")
assert "2" in src()
print("PASS simulated external write, review and draft recovery")
p.select_option("#file", "scripts.js")
behavior("Dash")
p.fill("#code", original)
behavior("Dash")
p.set_viewport_size({"width": 390, "height": 844})
button("Blocks")
assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
button("800")
p.locator("dialog input").first.fill("700")
confirm()
assert "num(700)" in src()
print("PASS narrow viewport edit")
assert not err, err
b.close()

server.shutdown()
pw.stop()
