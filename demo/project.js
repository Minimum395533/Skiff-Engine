import { Game } from "../engine/game.js";
import * as scripts from "./scripts.js";
const button = (...keys) => ({
  type: "button",
  bindings: keys.map((control) => ({ control })),
});
export const actions = {
  move: {
    type: "vector2",
    bindings: [
      { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" },
      {
        left: "ArrowLeft",
        right: "ArrowRight",
        up: "ArrowUp",
        down: "ArrowDown",
      },
      { x: "Axis0", y: "Axis1" },
    ],
  },
  jump: button("Space", "Pad0"),
  dash: button("ShiftLeft", "ShiftRight", "Pad5"),
};
const node = (id, type, props = {}, parent = "root", script) => ({
  id,
  type,
  props,
  parent,
  ...(script ? { script } : {}),
});
const data = (...nodes) => ({ schemaVersion: 1, nodes });
const actor = (id, prefab, x, y, props = {}, overrides = {}) => ({
  id,
  prefab,
  parent: "root",
  props: { x, y, ...props },
  overrides,
});
const sprite = (parent, asset, w, h, x = 0, y = 0, z = 1) =>
  node(parent + "Art", "Sprite2D", { asset, w, h, x, y, z }, parent);
const behavior = (parent, script, priority = 0, props = {}) =>
  node(script, "ScriptNode", { priority, ...props }, parent, script);
export const player = data(
  node(
    "hero",
    "PhysicsBody2D",
    {
      mode: "dynamic",
      tags: ["player"],
      vars: { shards: 0, facing: 1 },
      maxVy: 900,
    },
    null,
  ),
  node("hull", "Collider2D", { w: 26, h: 36 }, "hero"),
  node("controls", "InputController", {}, "hero"),
  node(
    "pose",
    "AnimatedSprite2D",
    {
      asset: "pilot",
      clips: "motion",
      state: "idle",
      states: { idle: "idle", run: "run", rise: "rise", fall: "fall" },
      x: -11,
      y: -12,
      w: 48,
      h: 48,
      z: 5,
    },
    "hero",
  ),
  behavior("hero", "Move"),
  behavior("hero", "Jump", 1),
  behavior("hero", "Dash", 2),
  behavior("hero", "Pose", 3),
  node("clock", "Timer", { duration: 10, running: true, repeat: true }, "hero"),
);
const shard = data(
  node("gem", "PhysicsBody2D", {}, null),
  node("sensor", "Trigger2D", { w: 24, h: 32 }, "gem"),
  sprite("gem", "gem", 32, 40, -4, -4),
  behavior("gem", "Collect"),
);
const solid = (id, x, y, w, h, asset, kind = "solid", mode = "static") => [
  node(id, "PhysicsBody2D", { x, y, mode }),
  node(id + "Box", "Collider2D", { w, h, kind }, id),
  ...(asset ? [sprite(id, asset, w, h)] : []),
];
function level(second) {
  let h = second ? 295 : 312;
  return data(
    node("root", "Node", {}, null),
    sprite("root", second ? "night" : "dawn", 1120, 450, 0, 0, -5),
    ...solid("quay", 0, 390, 1120, 60, "ground"),
    ...solid("left", -40, -600, 40, 1000),
    ...solid("right", 1120, -600, 40, 1000),
    ...solid("ledge", 195, h, 153, 18, "ledge", "oneWay"),
    ...solid("lift", 415, 260, 128, 20, "lift", "solid", "kinematic"),
    node("route", "Path2D", {
      points: [
        { x: 415, y: 260, wait: 0.4 },
        { x: 645, y: second ? 310 : 210, wait: 0.4 },
      ],
    }),
    node(
      "ferry",
      "PathFollower2D",
      { path: { ref: "route" }, running: true, speed: 80, mode: "pingpong" },
      "lift",
    ),
    ...solid("step", 812, 318, 150, 72, "block"),
    ...solid("portal", 1035, 303, 55, 87, "gate", "trigger"),
    behavior("portal", "Gate", 0, { destination: second ? "bay" : "dusk" }),
    actor("player", "player", second ? 93 : 72, 354, { key: "pilot" }),
    actor(
      "crystal",
      "shard",
      255,
      h - 48,
      {},
      { gemArt: { opacity: second ? 0.78 : 1 } },
    ),
    actor("high", "shard", 865, 273),
    node("camera", "Camera2D", {
      x: 400,
      y: 225,
      target: { ref: "player" },
      bounds: { x: 0, y: 0, w: 1120, h: 450 },
      smoothing: 9,
    }),
  );
}
const clip = (ids, fps) => ({
  loop: true,
  fps,
  frames: ids.map((i) => ({ sheet: [i * 24, 0, 24, 24] })),
});
export function project() {
  let g = new Game({
    scripts,
    actions,
    prefabs: { player, shard },
    scenes: { bay: level(false), dusk: level(true) },
  });
  g.assets.add("motion", {
    idle: clip([0, 1], 2),
    run: clip([2, 3], 9),
    rise: clip([2], 1),
    fall: clip([3], 1),
  });
  return g;
}
