import assert from "node:assert/strict";
import {
  readFileSync,
  readdirSync,
  mkdtempSync,
  cpSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import {
  read,
  walk,
  decode,
  rename,
  register,
  Editor,
  insertIn,
  patch,
  literal,
} from "../blocks/model.js";
import { actions } from "../blocks/catalog.js";
import { project } from "../demo/project.js";
const src = readFileSync("demo/scripts.js", "utf8");
const projectSource = readFileSync("demo/project.js", "utf8");
const find = (d, condition) => {
  let out;
  walk(d.ast, (n) => {
    if (!out && condition(n)) out = n;
  });
  assert.ok(out);
  return out;
};
const num = (d) => find(d, (n) => n.value === 800);
const sample =
  '\ufeff// ⚓ café\r\nexport const s = "hello" // keep\r\nfunction* fn(){yield tag`ok`}\r\n';
for (let s of [
  sample,
  src,
  "const x = a?.b?.(1) ?? 0;",
  "// nothing",
  "class A { #z=1; }",
]) {
  let ed = new Editor(decode(Buffer.from(s)));
  assert.equal(ed.error, null);
  assert.deepEqual(Buffer.from(ed.doc.source), Buffer.from(s));
}
assert.throws(() => decode(new Uint8Array([0xff])));
assert.equal(read(src).classes.length, 6);
assert.equal(
  read(
    'import { ScriptNode as B } from "../engine/game.js"; class C extends B {}',
  ).classes.length,
  1,
);
assert.equal(
  read("class ScriptNode {} class C extends ScriptNode {}").classes.length,
  0,
);
let ed = new Editor(src),
  n = num(ed.doc),
  base = ed.revision;
ed.edit([{ ...n, text: literal(src, n, "650") }], base);
assert.equal(ed.source, src.replace("num(800)", "num(650)"));
const edited = ed.source;
assert.throws(() => ed.edit([{ ...n, text: "50" }], base), /changed/);
assert.throws(() => ed.edit([{ ...n, text: "?" }], ed.revision));
ed.history();
assert.equal(ed.source, src);
ed.history(false);
assert.equal(ed.source, edited);
ed.set(edited + " if (", ed.revision, true);
assert.ok(ed.error);
assert.equal(ed.doc.source, edited);
assert.throws(() => ed.edit([], ed.revision));
ed.history();
assert.equal(ed.source, edited);
let scope = read("function f(x){function g(x){ return x } return x + g(1) }");
let id = find(scope, (n) => n.name === "x");
assert.equal(
  rename(scope, id, "outer"),
  "function f(outer){function g(x){ return x } return outer + g(1) }",
);
assert.throws(() => rename(scope, id, "g"));
let shorthand = read("let x=1; console.log({x})");
assert.throws(() =>
  rename(
    shorthand,
    find(shorthand, (n) => n.name === "x"),
    "y",
  ),
);
let notes = read("class C {\r\n  log() {\r\n    // ⚓\r\n  }\r\n}");
assert.equal(
  insertIn(
    notes,
    find(notes, (n) => n.type === "BlockStatement"),
    "return;",
  ),
  notes.source.replace("  }", "    return;\r\n  }"),
);
for (let [, title, example] of actions) {
  assert.doesNotThrow(
    () => read("class X { method(hit) { " + example + " } }"),
    title,
  );
}
const newClass =
  src +
  '\nexport class LandingNote extends ScriptNode { onLand(hit){ this.game.log("Landed on "+hit.entity.name,this) } }';
let changes = register(
  { "scripts.js": newClass, "project.js": projectSource },
  "LandingNote",
);
assert.ok(changes["project.js"].includes('behavior("hero", "LandingNote")'));
assert.throws(() =>
  register(
    { "scripts.js": newClass, "project.js": changes["project.js"] },
    "LandingNote",
  ),
);
console.log(
  "PASS edits, comments, syntax recovery, stale revisions, shadowing, catalog and registration",
);
const dir = mkdtempSync(join(tmpdir(), "skiff-blocks-"));
function trace(factory, pad) {
  let g = factory();
  for (let id of [
    "pilot",
    "gem",
    "ground",
    "ledge",
    "block",
    "dawn",
    "night",
    "gate",
    "lift",
  ])
    g.assets.add(id, {});
  g.switchScene("bay");
  let p = g.scene.get("player"),
    a = p.getComponent("Dash"),
    snapshots = [],
    events = [];
  for (let name of [
    "onLand",
    "onCollisionEnter",
    "onCollisionExit",
    "onSceneEnter",
    "onSceneExit",
    "onLeaveGround",
  ]) {
    const fn = a[name];
    a[name] = function (...args) {
      events.push(name);
      return fn?.apply(this, args);
    };
  }
  let input = g.inputs.main;
  for (let i = 0; i < 360; i++) {
    let jump = [15, 48, 212].includes(i),
      boost = [36, 231, 315].includes(i);
    if (pad)
      input.poll({
        axes: [1, 0],
        buttons: [jump, false, false, false, false, boost].map((pressed) => ({
          pressed,
        })),
      });
    else {
      input.key("KeyD", true);
      input.key("Space", jump);
      input.key("ShiftLeft", boost);
    }
    if (i === 260) g.switchScene(g.scene.id === "dusk" ? "bay" : "dusk");
    g.step();
    snapshots.push([
      p.x,
      p.y,
      p.vx,
      p.vy,
      a.canDash,
      p.vars.shards,
      p.vars.facing,
      p.getComponent("pose").state,
      p.getComponent("pose").flipX,
      g.scene.id,
      p === g.scene.get("player"),
      input.values.dash.pressed,
      input.values.jump.pressed,
      events.splice(0),
    ]);
  }
  return snapshots;
}
try {
  let count = 0;
  for (let sub of ["demo", "engine", "second", "blank", "tests", "blocks"]) {
    cpSync(sub, join(dir, sub), { recursive: true });
    for (let file of readdirSync(sub, { recursive: true }).filter((f) =>
      /\.m?js$/.test(f),
    )) {
      let bytes = readFileSync(join(sub, file)),
        e = new Editor(decode(bytes));
      assert.equal(e.error, null, file);
      assert.deepEqual(Buffer.from(e.doc.source), bytes);
      writeFileSync(join(dir, sub, file), e.doc.source);
      count++;
    }
  }
  cpSync("package.json", join(dir, "package.json"));
  const run = execFileSync(process.execPath, ["tests/check.js"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(run.match(/^PASS /gm).length, 59);
  console.log(
    "PASS " + count + " module round trips and all 59 checks on restored files",
  );
  async function factory(key, source, projectJS = projectSource) {
    writeFileSync(join(dir, "demo", key + ".js"), source);
    writeFileSync(
      join(dir, "demo", "factory" + key + ".js"),
      projectJS.replace("./scripts.js", "./" + key + ".js"),
    );
    return (
      await import(pathToFileURL(join(dir, "demo", "factory" + key + ".js")))
    ).project;
  }
  if (process.env.BUILT) {
    function interactions(factory) {
      const g = factory();
      for (const key of [
        "pilot",
        "gem",
        "ground",
        "ledge",
        "block",
        "dawn",
        "night",
        "gate",
        "lift",
      ])
        g.assets.add(key, {});
      g.switchScene("bay");
      let p = g.scene.get("player"),
        k = g.inputs.main,
        out = [];
      function tick() {
        g.step();
        out.push([
          p.vx,
          p.vy,
          p.getComponent("Dash").canDash,
          p.vars.shards,
          g.scene.id,
          p.getComponent("pose").state,
        ]);
      }
      tick();
      p.vars.facing = -1;
      k.key("ShiftLeft", true);
      tick();
      assert.equal(p.vx, -800);
      k.key("ShiftLeft", false);
      tick();
      k.key("KeyW", true);
      k.key("ShiftLeft", true);
      tick();
      assert(p.vy > -750);
      k.key("ShiftLeft", false);
      k.key("KeyW", false);
      let gate = g.scene.get("portal").getComponent("Gate"),
        gem = g.scene.get("crystal");
      gate.onCollisionEnter({ entity: gem });
      tick();
      assert.equal(g.scene.id, "bay");
      const pickup = gem.getComponent("Collect");
      pickup.onCollisionEnter({ entity: gem });
      assert(!gem.dead);
      pickup.onCollisionEnter({ entity: p });
      tick();
      assert.equal(p.vars.shards, 1);
      assert(gem.dead);
      gate.onCollisionEnter({ entity: p });
      tick();
      assert.equal(g.scene.id, "dusk");
      g.scene
        .get("portal")
        .getComponent("Gate")
        .onCollisionEnter({ entity: p });
      tick();
      assert.equal(g.scene.id, "bay");
      return out;
    }
    const built = await factory(
      "built",
      readFileSync(process.env.BUILT, "utf8"),
    );
    assert.deepEqual(interactions(built), interactions(project));
    {
      let g = built();
      g.prefabs.player.nodes.push({
        type: "ScriptNode",
        script: "Nested",
        id: "Nested",
        parent: "hero",
      });
      for (let key of [
        "pilot",
        "gem",
        "ground",
        "ledge",
        "block",
        "dawn",
        "night",
        "gate",
        "lift",
      ])
        g.assets.add(key, {});
      g.switchScene("bay");
      for (let i = 0; i < 60; i++) g.step();
      assert.deepEqual(
        g.logs.map((l) => l.split(" · ").at(-1)),
        ["Ready", "4", "2", "0"],
      );
    }
    for (let pad of [false, true])
      assert.deepEqual(trace(built, pad), trace(project, pad));
    console.log("PASS built vs handwritten 360 ticks, keyboard and controller");
  }
  const restored = await factory(
    "restored",
    ed.doc.source.replace("num(650)", "num(800)"),
  );
  const modified = await factory("edited", edited),
    hand = await factory("hand", src.replace("num(800)", "num(650)"));
  for (let pad of [false, true]) {
    const a = trace(project, pad),
      b = trace(modified, pad);
    assert.deepEqual(trace(restored, pad), a);
    assert.notDeepEqual(a, b);
    assert.deepEqual(b, trace(hand, pad));
  }
  let g = (await factory("registered", newClass, changes["project.js"]))();
  for (let id of [
    "pilot",
    "gem",
    "ground",
    "ledge",
    "block",
    "dawn",
    "night",
    "gate",
    "lift",
  ])
    g.assets.add(id, {});
  g.switchScene("bay");
  g.step();
  g.step();
  assert.equal(g.logs.filter((l) => l.includes("Landed on quay")).length, 1);
  console.log(
    "PASS 360 ticks per keyboard and simulated pad route, edited dash parity, attached landing event",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
