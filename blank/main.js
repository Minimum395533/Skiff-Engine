import { Game, ScriptNode } from "../engine/game.js";
import { mount } from "../engine/view.js";
export function blank() {
  const g = new Game({
    scenes: {
      start: { schemaVersion: 1, nodes: [{ id: "root", type: "Node" }] },
    },
  });
  g.switchScene("start");
  return g;
}
if (typeof document !== "undefined")
  mount(blank(), document.querySelector("canvas"));
