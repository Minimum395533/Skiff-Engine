import { Game, Input, ScriptNode } from "../engine/game.js";
import assert from "node:assert/strict";
const ok = assert.ok,
  eq = assert.deepEqual,
  near = (a, b) => ok(Math.abs(a - b) < 0.00001, a + " != " + b);
function test(id, fn) {
  try {
    fn();
    console.log("PASS", id);
  } catch (e) {
    console.error("FAIL", id, e.stack);
    process.exitCode = 1;
  }
}
const n = (id, type, props = {}, parent = "root", script) => ({
    id,
    type,
    props,
    parent,
    script,
  }),
  scene = (...nodes) => ({
    schemaVersion: 1,
    nodes: [n("root", "Node", {}, null), ...nodes],
  });
const body = (id, props = {}, shape = {}) => [
  n(id, "PhysicsBody2D", props),
  n(id + "Box", "Collider2D", shape, id),
];
const floor = body("floor", { y: 100 }, { w: 600 });
const run = (g, k = 60) => {
  while (k--) g.step();
};
let g, b, c, events;
class Listen extends ScriptNode {
  onLand() {
    events.push("land");
  }
  onCollisionEnter() {
    events.push("enter");
  }
  onCollisionStay() {
    events.push("stay");
  }
  onCollisionExit() {
    events.push("exit");
  }
}
function setup(props = {}, extra = [], options = {}) {
  events = [];
  g = new Game({
    scripts: { Listen },
    scenes: {
      a: scene(
        ...body("b", { mode: "dynamic", gravityScale: 0, ...props }),
        n("listen", "ScriptNode", {}, "b", "Listen"),
        ...extra,
      ),
    },
    ...options,
  });
  g.switchScene("a");
  b = g.scene.get("b");
  c = g.scene.get("bBox");
}
test(1, () => {
  setup({ vx: 120, vy: -60 });
  run(g);
  eq(b.world, { x: 120, y: -60 });
});
test(2, () => {
  for (let hz of [30, 60, 144]) {
    setup({ vx: 120, vy: -60 });
    for (let i = 0; i < hz; i++) g.frame(1 / hz);
    eq(b.world, { x: 120, y: -60 });
    eq(g.dropped, 0);
  }
});
test(3, () => {
  setup({ gravityScale: 1 });
  run(g);
  eq([b.vy, b.y], [1200, 610]);
});
test(4, () => {
  setup({ y: 84, groundFriction: 60 }, floor);
  g.step();
  b.vx = 120;
  run(g);
  eq(b.vx, 60);
  run(g, 65);
  near(b.vx, 0);
});
test(5, () => {
  setup({ vx: 500, maxVx: 200 });
  g.step();
  eq(b.vx, 200);
});
test(6, () => {
  setup({ mass: 2 });
  b.applyImpulse(100, 0);
  eq(b.vx, 50);
});
test(7, () => {
  setup({ gravityScale: 1 }, floor);
  run(g, 120);
  ok(b.grounded);
  eq(b.y, 84);
  eq(events.filter((x) => x === "land").length, 1);
});
test(8, () => {
  setup(
    { gravityScale: 1, y: 125, vy: -450 },
    body("ledge", { y: 100 }, { kind: "oneWay" }),
  );
  run(g, 20);
  ok(b.y < 84);
  run(g);
  ok(b.grounded);
  b.ignore.add(g.scene.get("ledgeBox").id);
  run(g, 20);
  ok(b.y > 116);
});
for (let i of [9, 10])
  test(i, () => {
    let vx = i === 9 ? 600 : 12000;
    setup({ vx }, body("coin", { x: 25 }, { kind: "trigger", w: 1 }));
    run(g, i === 9 ? 4 : 1);
    eq(events, i === 9 ? ["enter", "stay", "exit"] : ["enter", "exit"]);
    eq(b.vx, vx);
  });
test(11, () => {
  setup({ vx: 12000 }, body("wall", { x: 66 }, { w: 1 }));
  g.step();
  near(b.x, 50);
  near(b.vx, 0);
});
test(12, () => {
  setup({ y: 84 }, floor);
  c.mask = 0;
  g.step();
  ok(!b.grounded);
  c.mask = 1;
  g.step();
  ok(b.grounded);
});
test(13, () => {
  setup({ y: 84 }, [...floor, n("second", "Collider2D", { x: 16 }, "b")]);
  g.step();
  eq(events, ["enter", "enter", "land"]);
});
test(14, () => {
  setup({ y: 84 }, body("lift", { mode: "kinematic", y: 100 }, { w: 80 }));
  g.step();
  g.scene.get("lift").vx = 120;
  run(g);
  eq(b.x, 120);
  ok(b.grounded);
});
test(15, () => {
  setup({}, body("wall", { x: 50 }));
  let p = g.physics,
    a = { x: -10, y: 8 },
    d = { x: 1, y: 0 };
  eq(
    p.raycastAll(a, d, 90).map((h) => h.distance),
    [10, 60],
  );
  eq(p.raycast(a, d, 90, { exclude: [b.id] }).distance, 60);
  eq(p.overlapRect({ x: 0, y: 0, w: 60, h: 10 }).length, 2);
  eq(p.overlapPoint({ x: 1, y: 1 }, { mask: 2 }).length, 0);
});
const actions = {
  dash: { type: "button", bindings: [{ control: "ShiftLeft" }] },
  move: {
    type: "vector2",
    bindings: [
      { left: "A", right: "D", up: "W" },
      { x: "Axis0", y: "Axis1" },
    ],
  },
};
test(16, () => {
  let i = new Input(actions);
  i.key("ShiftLeft", true);
  i.sample(1);
  ok(i.values.dash.pressed);
  i.bind("dash", [{ control: "Z" }]);
  i.key("ShiftLeft", true);
  i.sample(1);
  ok(!i.values.dash.held);
  i.key("Z", true);
  i.sample(1);
  ok(i.values.dash.pressed);
});
test(17, () => {
  let i = new Input(actions);
  i.key("D", true);
  i.key("W", true);
  i.sample(1);
  near(i.values.move.x, Math.SQRT1_2);
  i.key("W", false);
  i.key("A", true);
  i.sample(1);
  eq(i.values.move.normalized, { x: 0, y: 0 });
});
test(18, () => {
  let seen = [];
  class Read extends ScriptNode {
    onFixedUpdate() {
      seen.push(this.input.dash.pressed);
      ok(this.input.dash.held);
    }
  }
  setup({}, [], {
    actions,
    scripts: { Read },
    scenes: {
      a: scene(
        ...["a", "b"].map((id) => n(id, "ScriptNode", {}, "root", "Read")),
      ),
    },
  });
  g.inputs.main.key("ShiftLeft", true);
  g.frame(0.05);
  eq(seen, [true, true, false, false, false, false]);
  eq(g.logs, []);
});
test(19, () => {
  let i = new Input(actions);
  i.key("ShiftLeft", true);
  i.clear();
  i.sample(1);
  ok(!i.values.dash.held && !i.values.dash.pressed);
});
import { project } from "../demo/project.js";
function demo() {
  let d = project();
  for (let k of [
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
    d.assets.add(k, {});
  d.switchScene("bay");
  return d;
}
test(20, () => {
  g = demo();
  b = g.scene.get("player");
  g.inputs.alt = new Input(g.inputs.main.actions, 1);
  let other = g.instantiate("player", {
    hero: { x: 350, y: 20 },
    controls: { context: "alt" },
  });
  b.setPosition(50, 100);
  g.inputs.main.key("ShiftLeft", true);
  g.step();
  eq(b.vx, 800);
  eq(other.vx, 0);
  b.vx = 0;
  g.inputs.main.key("ShiftLeft", false);
  g.step();
  g.inputs.main.key("ShiftLeft", true);
  g.step();
  eq(b.vx, 0);
  g.inputs.main.clear();
  run(g);
  ok(b.grounded);
  g.inputs.main.key("ShiftLeft", true);
  g.step();
  eq(b.vx, 800);
});
test(21, () => {
  g = demo();
  b = g.scene.get("player");
  let d = b.getComponent("Dash");
  d.edit("dashSpeed", 300);
  eq(
    g.instantiate("player", { hero: { x: 300 } }).getComponent("Dash")
      .dashSpeed,
    800,
  );
  d.destroy();
  g.inputs.main.key("ShiftLeft", true);
  g.step();
  eq(b.vx, 0);
});
test(22, () => {
  let seen = [];
  class Order extends ScriptNode {
    onFixedUpdate() {
      seen.push(this.priority);
    }
  }
  setup({}, [], {
    scripts: { Order },
    scenes: {
      a: scene(
        n("a", "ScriptNode", { priority: 3 }, "root", "Order"),
        n("b", "ScriptNode", {}, "root", "Order"),
      ),
    },
  });
  g.step();
  eq(seen, [0, 3]);
  let a = g.scene.get("a"),
    o = g.scene.get("b");
  ok(a.lock("walk"));
  ok(!o.unlock("walk"));
  a.destroy();
  ok(o.lock("walk"));
});
test(23, () => {
  g = demo();
  g.prefabs.unit = scene(
    n("p", "Node2D", { vars: { a: [1] } }),
    n("c", "Camera2D", { target: { ref: "p" } }),
  );
  let a = g.instantiate("unit"),
    b = g.instantiate("unit");
  a.children[0].vars.a.push(2);
  eq(b.children[0].vars.a, [1]);
  ok(
    a.id !== b.id &&
      a.children[1].target === a.children[0] &&
      b.children[1].target === b.children[0],
  );
});
test(24, () => {
  g = demo();
  let data = JSON.parse(g.scene.save());
  eq(data, g.scenes.bay);
  let s = g.load("copy", data);
  ok(s.get("ferry").path === s.get("route"));
  eq(s.get("player").getComponent("Dash").dashSpeed, 800);
});
test(25, () => {
  g = demo();
  assert.throws(() => g.load("bad", scene(n("root", "Node"))), /Duplicate/);
  assert.throws(
    () =>
      g.load("bad", scene(n("a", "Node", {}, "b"), n("b", "Node", {}, "a"))),
    /cycle/,
  );
  eq(g.scene.id, "bay");
});
test(26, () => {
  g = demo();
  let a = g.scene.get("player").getComponent("pose"),
    count = 0;
  g.assets.get("motion").test = { fps: 10, frames: [{}, {}, {}] };
  a.parent.getComponent("Pose").enabled = false;
  a.play("test");
  a.on("complete", () => count++);
  for (let i of [1, 2, 2]) {
    run(g, 6);
    eq(a.frame, i);
  }
  eq(count, 1);
  run(g, 5);
  eq(count, 1);
});
test(27, () => {
  g = demo();
  let p = g.scene.get("player"),
    a = p.getComponent("pose");
  a.w = 75;
  run(g, 35);
  eq(p.getComponent("hull").w, 26);
});
function path(mode = "once", wait = 0, extra = []) {
  setup({}, [
    n("route", "Path2D", {
      points: [
        { x: 0, y: 50 },
        { x: 100, y: 50, wait },
      ],
    }),
    ...body("plat", { mode: "kinematic" }),
    n(
      "follow",
      "PathFollower2D",
      { path: { ref: "route" }, speed: 50, running: true, mode },
      "plat",
    ),
    ...extra,
  ]);
  return g.scene.get("follow");
}
test(28, () => {
  let f = path(),
    done = 0;
  f.on("complete", () => done++);
  run(g, 120);
  near(f.parent.x, 100);
  ok(!f.running);
  eq(done, 1);
});
test(29, () => {
  for (let mode of ["loop", "pingpong"]) {
    let f = path(mode, 0.5);
    run(g, 150);
    near(f.parent.x, 100);
    f.pause();
    run(g);
    near(f.parent.x, 100);
    f.resume();
    run(g);
    near(f.parent.x, 50);
    run(g);
    near(f.parent.x, 0);
  }
});
test(30, () => {
  let f = path("once", 0, body("wall", { x: 70, y: 50 }));
  run(g, 180);
  near(f.distance, 54);
  near(f.parent.x, 54);
});
test(31, () => {
  g = demo();
  g.pause();
  g.frame(1);
  eq(g.time, 0);
  g.step();
  eq(g.time, g.dt);
  let t = g.scene.get("player").getComponent("clock");
  let r = t.remaining;
  g.frame(5);
  eq(t.remaining, r);
  g.resume();
  g.frame(g.dt);
  near(t.remaining, r - g.dt);
});
test(33, () => {
  setup({ y: 84 }, [
    ...floor,
    n("timer", "Timer", { running: true, repeat: true, duration: 0 }, "floor"),
  ]);
  let count = 0;
  g.scene.get("timer").on("timeout", () => count++);
  g.step();
  g.scene.get("floor").destroy();
  run(g);
  eq(count, 1);
  eq(events, ["enter", "land", "exit"]);
  eq(g.subs.size, 0);
});
test(34, () => {
  g = demo();
  g.vars.a = 1;
  for (let i = 0; i < 10; i++) {
    let old = g.root,
      t = old.addChild(g.create("Timer"));
    t.on("timeout", () => {});
    g.switchScene(i % 2 ? "bay" : "dusk");
    ok(t.dead && old.dead);
    eq(g.vars.a, 1);
    eq(g.subs.size, 0);
    g.step();
  }
});
test(35, () => {
  setup({}, [
    n("map", "Tilemap2D", {
      x: -20,
      cells: [[0]],
      tiles: { 1: { kind: "solid" } },
      cellW: 20,
    }),
  ]);
  let m = g.scene.get("map"),
    p = { x: -10, y: 3 };
  m.set(0, 0, 1);
  g.step();
  eq(g.physics.overlapPoint(p).length, 1);
  m.set(0, 0, 0);
  g.step();
  eq(g.physics.overlapPoint(p).length, 0);
});
test(36, () => {
  setup({ vx: 60 }, [n("cam", "Camera2D", { target: { ref: "b" }, zoom: 2 })]);
  run(g);
  let cam = g.scene.get("cam");
  eq(cam.world, b.world);
  eq(cam.fromScreen(cam.toScreen(b.world)), b.world);
});
test(39, () => {
  class Bad extends ScriptNode {
    onFixedUpdate() {
      throw Error("deliberate");
    }
  }
  g = demo();
  g.scripts = { ...g.scripts, Bad };
  let s = g.scene
    .get("player")
    .addChild(g.create("ScriptNode", "oops", {}, "Bad"));
  g.step();
  ok(!s.enabled && g.logs[0].includes("hero") && g.logs[0].includes("oops"));
  g.step();
});
test(43, () => {
  g = demo();
  let a = g.scene.get("player"),
    p = g.instantiate("player", {
      Move: { runSpeed: 35 },
      Jump: { jumpSpeed: 150 },
      hero: { x: 170, y: 354 },
    });
  eq(a.getComponent("Move").runSpeed, 220);
  eq(p.getComponent("Jump").jumpSpeed, 150);
  class Custom extends ScriptNode {
    onFixedUpdate() {
      this.entity.vx = 12;
    }
  }
  g.scripts = { ...g.scripts, Custom };
  p.getComponent("Move").enabled = false;
  p.addChild(g.create("ScriptNode", "custom", {}, "Custom"));
  g.step();
  eq(p.vx, 12);
  eq(a.vx, 0);
});
test(44, () => {
  g = demo();
  class New extends ScriptNode {
    onCreate() {
      this.entity.vars.updated = true;
    }
  }
  g.scripts = { ...g.scripts, Collect: New };
  g.prefabs.shard.nodes.find((n) => n.id === "gemArt").props.asset = "pilot";
  let old;
  for (let id of ["bay", "dusk"]) {
    g.switchScene(id);
    let p = g.scene.get("crystal");
    ok(p.vars.updated && p !== old);
    eq(p.getComponent("gemArt").asset, "pilot");
    eq(p.getComponent("gemArt").opacity, id === "bay" ? 1 : 0.78);
    old = p;
  }
});
test(45, () => {
  g = demo();
  g.step();
  let p = g.scene.get("player"),
    a = p.getComponent("pose"),
    t = p.getComponent("Timer"),
    d = p.getComponent("Dash"),
    time = t.remaining,
    elapsed = a.elapsed;
  d.canDash = false;
  p.vars.health = 3;
  p.vx = 45;
  let calls = [];
  for (let k of ["onCreate", "onDestroy", "onSceneEnter", "onSceneExit"])
    d[k] = () => calls.push(k);
  g.switchScene("dusk");
  ok(g.scene.get("player") === p && a === p.getComponent("pose"));
  eq(
    [p.vars.health, p.vx, p.x, a.elapsed, t.remaining, d.canDash],
    [3, 45, 93, elapsed, time, false],
  );
  eq(calls, ["onSceneExit", "onSceneEnter"]);
  eq(g.findByTag("player").length, 1);
});
test(46, () => {
  g = demo();
  let s = g.load("dusk"),
    p = s.get("player"),
    a = g.scene.get("player");
  run(g, 10);
  ok(
    !p.created &&
      !p.getComponent("Timer").remaining &&
      !p.getComponent("pose").elapsed &&
      !p.grounded,
  );
  ok(!g.physics.query().some((h) => h.entity === p));
  g.switchScene("dusk");
  g.step();
  ok(p.dead && s.get("player") === a);
  near(a.getComponent("Timer").remaining, 10 - 11 / 60);
});
test(47, () => {
  g = demo();
  let p = g.scene.get("player");
  assert.throws(() => g.switchScene("missing"));
  assert.throws(() =>
    g.load(
      "dup",
      scene(n("a", "Node", { key: "k" }), n("b", "Node", { key: "k" })),
    ),
  );
  ok(p.active);
  g.switchScene("dusk");
  p.destroy();
  g.switchScene("bay");
  ok(g.scene.get("player") !== p && p.dead);
});
import { blank } from "../blank/main.js";
test(38, () => {
  g = demo();
  let other = blank();
  other.vars.test = true;
  other.step();
  eq(g.time, 0);
  eq(other.nodes.length, 1);
  ok(!g.vars.test);
  eq(other.assets.status("pilot"), "missing");
});
import { workflow } from "./workflow.js";
test(42, workflow);
test("platform / obstruction", () => {
  setup({ y: 84 }, [
    ...body("lift", { mode: "kinematic", y: 100 }, { w: 100 }),
    ...body("ceiling", { y: 20 }, { w: 100 }),
  ]);
  let lift = g.scene.get("lift"),
    blocked = 0;
  lift.on("blocked", () => blocked++);
  g.step();
  lift.vy = -120;
  run(g, 40);
  near(b.y, 36);
  near(lift.y, 52);
  ok(blocked > 0);
  ok(b.grounded);
});
test("platform / vertical ride", () => {
  setup({ y: 84 }, body("lift", { mode: "kinematic", y: 100 }, { w: 100 }));
  g.step();
  g.scene.get("lift").vy = 120;
  run(g);
  near(b.y, 204);
  ok(b.grounded);
});
test("quick tap and disconnect", () => {
  let i = new Input(actions);
  i.key("ShiftLeft", true);
  i.key("ShiftLeft", false);
  i.sample(0.1);
  ok(i.values.dash.pressed && i.values.dash.released && !i.values.dash.held);
  i.poll({ buttons: [], axes: [0.575, 0] });
  i.sample(0.1);
  near(i.values.move.x, 0.5);
  i.poll(null);
  i.sample(0.1);
  eq(i.values.move.x, 0);
});
test("validation / transfer failure", () => {
  g = demo();
  let p = g.scene.get("player");
  assert.throws(() => g.switchScene("dusk", { pilot: "no-such-spawn" }));
  ok(p.active && g.scene.id === "bay");
  assert.throws(() => (p.rotation = 30));
  assert.throws(() => (p.mass = 0));
  g.switchScene("dusk");
  ok(p.active && p.scene.id === "dusk");
});
test("reparent and transforms", () => {
  g = blank();
  let p = g.root.addChild(
      g.create("Node2D", "p", { x: 4, y: 1, rotation: 90, sx: 2 }),
    ),
    q = p.addChild(g.create("Node2D", "q", { x: 2 }));
  near(q.world.y, 5);
  q.setPosition(6, 7);
  near(q.world.x, 6);
  near(q.world.y, 7);
  q.reparent(g.root);
  p.destroy();
  ok(q.active);
});
test("exposed property / direct edit", () => {
  g = demo();
  class Config extends ScriptNode {
    static properties = {
      speed: { type: "number", min: 0, default: 4 },
      options: { type: "enum", choices: ["a", "b"], default: "a" },
    };
  }
  g.scripts = { ...g.scripts, Config };
  let s = g.create("ScriptNode", "config", {}, "Config");
  assert.throws(() => (s.speed = -1));
  assert.throws(() => (s.options = "c"));
  eq(s.speed, 4);
});
import { second } from "../second/main.js";
test("independent playable game", () => {
  let a = demo(),
    d = second();
  run(d, 135);
  eq(d.vars.caught, 1);
  eq(a.time, 0);
  ok(!a.vars.caught);
  d.inputs.main.key("ArrowRight", true);
  run(d, 90);
  near(d.scene.get("Bar").x, 550);
  eq(a.assets.status("bar"), "missing");
});
test("timer and event reentrancy", () => {
  g = blank();
  let t = g.root.addChild(g.create("Timer", "test", { repeat: true })),
    out = [];
  let off = t.on("timeout", () => {
    out.push(1);
    off();
    t.emit("next", 12);
  });
  t.on("next", (v, s) => {
    out.push(v);
    eq(s.id, t.id);
  });
  t.start(0);
  run(g, 3);
  eq(out, [1, 12]);
});
test("path controls and free follower", () => {
  g = blank();
  let p = g.root.addChild(
      g.create("Path2D", "line", {
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
      }),
    ),
    a = g.root.addChild(g.create("Node2D"));
  let f = a.addChild(g.create("PathFollower2D", "f", { path: p, speed: 60 }));
  f.start();
  run(g, 10);
  near(a.x, 10);
  f.reverse();
  run(g, 4);
  near(a.x, 6);
  f.seekProgress(0.5);
  near(a.x, 50);
  f.stop();
  near(a.x, 0);
});
test("tile collision and negative offset", () => {
  setup({ gravityScale: 1 }, [
    n("map", "Tilemap2D", {
      x: -16,
      y: 100,
      cells: [[0, 1]],
      tiles: { 1: { kind: "solid" } },
    }),
  ]);
  run(g);
  near(b.y, 84);
  ok(b.grounded);
  g.scene.get("map").set(1, 0, 0);
  run(g, 10);
  ok(!b.grounded && b.y > 90);
});
test("context and quick binding validation", () => {
  let i = new Input(actions);
  assert.throws(() => i.bind("move", [{}]));
  eq(i.actions, actions);
});
test("animation events and independent sizes", () => {
  g = demo();
  let p = g.scene.get("player"),
    a = p.getComponent("pose");
  p.getComponent("Pose").enabled = false;
  g.assets.get("motion").sizes = {
    fps: 10,
    frames: [{ w: 30 }, { w: 60, marker: "grow" }, { w: 90 }],
  };
  let markers = [];
  a.on("marker", (m) => markers.push(m));
  a.play("sizes");
  run(g, 6);
  eq(markers, ["grow"]);
  eq(a.current.w, 60);
  eq(p.getComponent("hull").w, 26);
  a.pause();
  run(g, 12);
  eq(a.frame, 1);
  a.seek(0.21);
  eq(a.frame, 2);
  a.stop();
  eq(a.frame, 0);
});
test("repeat transitions with unplaced persistent actor", () => {
  g = demo();
  let p = g.scene.get("player");
  g.scenes.empty = scene();
  p.setPosition(300, 44);
  g.switchScene("empty");
  eq(p.world, { x: 300, y: 44 });
  eq(g.findByTag("player").length, 1);
  p.setPersistent("");
  g.switchScene("bay");
  ok(p.dead);
  g.end();
  eq(g.nodes.length, 0);
});
test("malformed data and missing resources", () => {
  g = demo();
  for (let data of [
    { schemaVersion: 2, nodes: [] },
    scene(n("missing", "Sprite2D", { asset: "absent" })),
    scene(n("bad", "Fake")),
    scene(n("path", "Path2D", { points: [] })),
    scene(n("cam", "Camera2D", { target: { ref: "alien" } })),
    scene(n("bad", "PhysicsBody2D", { mass: -1 })),
  ])
    assert.throws(() => g.load("bad", data));
  eq(g.scene.id, "bay");
});
test("project definitions remain isolated", () => {
  let a = project(),
    b = project();
  a.prefabs.player.nodes[0].props.vars.shards = 99;
  eq(b.prefabs.player.nodes[0].props.vars.shards, 0);
});
test("scene assignments and lifecycle counters", () => {
  let counts = { a: 0, b: 0 };
  class Count extends ScriptNode {
    onFixedUpdate() {
      counts[this.scene.id]++;
    }
  }
  g = new Game({ scripts: { Count } });
  for (let id of ["a", "b"])
    g.load(
      id,
      scene(
        n("count", "ScriptNode", {}, "root", "Count"),
        n("timer", "Timer", { duration: 5, running: true }),
      ),
    );
  g.switchScene("a");
  run(g, 6);
  eq(counts, { a: 6, b: 0 });
  let t = g.scene.get("timer");
  g.switchScene("b");
  run(g, 4);
  eq(counts, { a: 6, b: 4 });
  near(t.remaining, 4.9);
  ok(t.dead);
});
