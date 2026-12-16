import assert from "node:assert/strict";
import { project } from "../demo/project.js";
import { ScriptNode } from "../engine/game.js";
export class Counter extends ScriptNode {
  static properties = { amount: { type: "integer", default: 1, min: 1 } };
  onCreate() {
    this.hits = 0;
    this.entity.getComponent("clock").on(
      "timeout",
      () => {
        this.hits += this.amount;
      },
      this,
    );
  }
}
export function example(g) {
  let p = g.scene.get("player");
  g.scripts = { ...g.scripts, Counter };
  let counter = p.addChild(
    g.create("ScriptNode", "count", { amount: 2 }, "Counter"),
  );
  let ray = g.physics.raycast(p.world, { x: 0, y: 1 }, 500, {
    exclude: [p.id],
  });
  let pickups = g.physics
    .overlapRect({ x: 0, y: 0, w: 1120, h: 450 }, { triggers: true })
    .filter((hit) => hit.collider.kind === "trigger");
  return { counter, ray, pickups };
}
function ready() {
  let g = project();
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
  g.step();
  return g;
}
export function workflow() {
  let g = ready(),
    { counter, ray, pickups } = example(g);
  assert.equal(ray.distance, 36);
  assert.equal(pickups.length, 3);
  counter.entity.getComponent("clock").start(0.1);
  for (let i = 0; i < 6; i++) g.step();
  assert.equal(counter.hits, 2);
  for (let pad of [true, false]) {
    g = ready();
    let p = g.scene.get("player"),
      input = g.inputs.main,
      id = p.id;
    let dash = false,
      first = false,
      second = false;
    for (let tick = 0; tick < 600 && g.scene.id === "bay"; tick++) {
      let jump = false,
        boost = false;
      if (p.x > 112 && !first && p.grounded) {
        jump = first = true;
      }
      if (p.x > 198 && p.grounded && p.x < 335 && !second) {
        jump = second = true;
      }
      if (p.x >= 785 && p.grounded && !dash) {
        jump = true;
        dash = true;
      }
      if (p.x > 784 && p.y < 280 && p.vy < 0 && !p.vars.used) {
        boost = true;
        p.vars.used = true;
      }
      if (pad)
        input.poll({
          buttons: [jump, false, false, false, false, boost].map((pressed) => ({
            pressed,
          })),
          axes: [1, 0],
        });
      else {
        input.key("KeyD", true);
        input.key("Space", jump);
        input.key("ShiftLeft", boost);
      }
      g.step();
    }
    console.log(
      pad ? "Controller simulation" : "Keyboard simulation",
      p.world,
      p.vars,
      g.scene.id,
    );
    assert.equal(g.scene.id, "dusk");
    assert.equal(g.scene.get("player").id, id);
    assert.ok(p.vars.shards >= 1);
    assert.ok(p.vars.used);
    assert.deepEqual(
      g.logs.filter((s) => s.includes("Error")),
      [],
    );
  }
}
