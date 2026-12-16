// A second game using only the public API. The camera stays fixed.
import { Game, ScriptNode } from "../engine/game.js";
import { mount } from "../engine/view.js";
class Catch extends ScriptNode {
  onFixedUpdate() {
    this.entity.vx = this.input.slide * 280;
  }
  onCollisionEnter(hit) {
    if (hit.entity.name !== "Drop") return;
    this.game.vars.caught++;
    this.game.log("Caught " + this.game.vars.caught, this);
    hit.entity.setPosition(20 + ((this.game.vars.caught * 137) % 580), 0);
  }
}
class Fall extends ScriptNode {
  onFixedUpdate() {
    if (this.entity.y > 360) this.entity.setPosition(310, 0);
  }
}
export function second() {
  const g = new Game({
    width: 640,
    height: 360,
    gravity: { x: 0, y: 0 },
    scripts: { Catch, Fall },
    actions: {
      slide: {
        type: "axis",
        bindings: [{ left: "ArrowLeft", right: "ArrowRight" }, { x: "Axis0" }],
      },
    },
  });
  g.vars.caught = 0;
  for (let [id, color] of [
    ["bar", "#8af0ce"],
    ["drop", "#ffbf80"],
  ]) {
    let image = {};
    if (typeof document !== "undefined") {
      image = document.createElement("canvas");
      image.width = image.height = 4;
      let c = image.getContext("2d");
      c.fillStyle = color;
      c.fillRect(0, 0, 4, 4);
    }
    g.assets.add(id, image);
  }
  const nodes = [{ id: "root", type: "Node" }];
  for (let [id, x, y, w, h, asset, script] of [
    ["Bar", 275, 320, 90, 14, "bar", "Catch"],
    ["Drop", 310, 0, 18, 18, "drop", "Fall"],
    ["Left", -16, 0, 16, 360],
    ["Right", 640, 0, 16, 360],
  ]) {
    nodes.push(
      {
        id,
        parent: "root",
        type: "PhysicsBody2D",
        props: {
          x,
          y,
          mode: asset ? "dynamic" : "static",
          vy: id === "Drop" ? 145 : 0,
        },
      },
      {
        id: id + "Shape",
        parent: id,
        type: id === "Drop" ? "Trigger2D" : "Collider2D",
        props: { w, h },
      },
    );
    if (asset)
      nodes.push(
        {
          id: id + "Art",
          parent: id,
          type: "Sprite2D",
          props: { asset, w, h },
        },
        { id: script, parent: id, type: "ScriptNode", script },
      );
  }
  g.load("catch", { schemaVersion: 1, nodes });
  g.switchScene("catch");
  return g;
}
if (typeof document !== "undefined") {
  let g = second();
  mount(g, document.querySelector("canvas"), {
    update() {
      document.querySelector("output").textContent = g.vars.caught;
    },
  });
}
