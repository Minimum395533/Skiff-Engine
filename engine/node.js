const point = (x, y) => ({ x, y });
const rot = (p, a) => {
  let c = Math.cos((a * Math.PI) / 180),
    s = Math.sin((a * Math.PI) / 180);
  return point(p.x * c - p.y * s, p.x * s + p.y * c);
};
export function check(v, d, key) {
  let valid = {
    number: Number.isFinite(v),
    integer: Number.isInteger(v),
    boolean: typeof v === "boolean",
    string: typeof v === "string",
    enum: d.choices?.includes(v),
    vector2: Number.isFinite(v?.x) && Number.isFinite(v?.y),
    node: v instanceof Node && !v.dead,
    asset: typeof v === "string",
    object: v && typeof v === "object",
  }[d.type];
  if (!valid || v < d.min || v > d.max)
    throw Error(
      key +
        " requires " +
        d.type +
        " " +
        (d.choices?.join("/") || [d.min, d.max].join("…")),
    );
}
const defaults = {
  x: 0,
  y: 0,
  sx: 1,
  sy: 1,
  rotation: 0,
  enabled: true,
  priority: 0,
  vars: {},
  tags: [],
  mode: "static",
  vx: 0,
  vy: 0,
  ax: 0,
  ay: 0,
  fx: 0,
  fy: 0,
  gravityScale: 1,
  mass: 1,
  restitution: 0,
  groundFriction: 0,
  airFriction: 0,
  maxVx: Number.MAX_VALUE,
  maxVy: Number.MAX_VALUE,
  physicsEnabled: true,
  inherit: false,
  w: 16,
  h: 16,
  kind: "solid",
  layer: 1,
  mask: -1,
  context: "main",
  duration: 1,
  repeat: false,
  running: false,
  visible: true,
  flipX: false,
  flipY: false,
  opacity: 1,
  z: 0,
  zoom: 1,
  smoothing: 0,
  speed: 1,
  loop: false,
  volume: 1,
  channel: "effects",
  points: [],
  absolute: false,
  states: {},
  transitions: [],
  cellW: 16,
  cellH: 16,
  cells: [],
  tiles: {},
  direction: { x: 1, y: 0 },
  distance: 100,
};
const rules = {
  mode: {
    choices: ["static", "dynamic", "kinematic", "once", "loop", "pingpong"],
  },
  kind: { choices: ["solid", "trigger", "oneWay"] },
  channel: { choices: ["music", "effects"] },
};
export class Node {
  constructor() {
    this.children = [];
    this.ignore = new Set();
    this.locks = new Map();
    this.dead = false;
    this.clearContacts();
  }
  init(game, type, name, props) {
    this.game = game;
    this.type = type;
    this.name = name;
    this.id = ++game.uid;
    this.isShape = ["Collider2D", "Trigger2D"].includes(type);
    this.schema = {};
    // Only install fields that belong to this role. Avoid per-node animation
    // and physics state on large static maps.
    let groups = {
      PhysicsBody2D:
        "mode vx vy ax ay fx fy gravityScale mass groundFriction airFriction maxVx maxVy restitution physicsEnabled inherit",
      Collider2D: "w h kind layer mask",
      Trigger2D: "w h kind layer mask",
      InputController: "context",
      Timer: "duration repeat running",
      Sprite2D: "w h visible flipX flipY opacity z",
      AnimatedSprite2D:
        "w h visible flipX flipY opacity z speed running loop states transitions",
      Camera2D: "zoom smoothing",
      Path2D: "points absolute",
      PathFollower2D: "running speed mode distance",
      Node2D: "physicsEnabled",
      Node: "physicsEnabled",
      Raycast2D: "direction distance",
      Tilemap2D: "cellW cellH cells tiles z visible",
      AudioPlayer: "volume loop channel",
    };
    let base = {};
    for (let k of (
      "x y sx sy rotation enabled priority vars tags opacity " +
      (groups[type] || "")
    ).split(" "))
      if (k) base[k] = defaults[k];
    if (type === "ScriptNode")
      for (let k of Object.keys(this.constructor.properties || {}))
        if (!["enabled", "priority", "vars", "tags"].includes(k))
          delete base[k];
    if (type === "Trigger2D") base.kind = "trigger";
    if (type === "PathFollower2D") base.mode = "once";
    for (let [k, v] of Object.entries(base)) {
      let d = { type: typeof v };
      if (rules[k]) d = { type: "enum", ...rules[k] };
      if (["layer", "mask", "cellW", "cellH"].includes(k)) d.type = "integer";
      if (["w", "h", "mass", "zoom", "cellW", "cellH"].includes(k))
        d.min = 1e-9;
      if (
        [
          "duration",
          "groundFriction",
          "airFriction",
          "maxVx",
          "maxVy",
          "smoothing",
          "speed",
        ].includes(k)
      )
        d.min = 0;
      if (["opacity", "restitution", "volume"].includes(k))
        Object.assign(d, { min: 0, max: 1 });
      this.define(k, d, structuredClone(v));
    }
    let optional = {
      PathFollower2D: ["path"],
      Camera2D: ["target", "bounds"],
      PhysicsBody2D: ["gravity"],
      Sprite2D: ["asset", "sheet"],
      AnimatedSprite2D: ["asset", "sheet", "clips", "frame", "clip", "state"],
      Raycast2D: ["filter"],
      AudioPlayer: ["asset"],
    };
    for (let k of ["key", ...(optional[type] || [])])
      this.schema[k] = {
        type: ["path", "target"].includes(k)
          ? "node"
          : ["asset", "clips"].includes(k)
            ? "asset"
            : ["clip", "state", "key", "source"].includes(k)
              ? "string"
              : k === "frame"
                ? "integer"
                : k === "gravity"
                  ? "vector2"
                  : "object",
      };
    for (let [k, d] of Object.entries(this.constructor.properties || {})) {
      if (k in this || k === "key")
        throw Error(name + " reserved property " + k);
      this.define(
        k,
        d,
        structuredClone(d.default),
        k in props || ["node", "asset"].includes(d.type),
      );
    }
    for (let [k, v] of Object.entries(props)) this.edit(k, v);
    return this;
  }
  define(k, d, value, skip) {
    this.schema[k] = d;
    if (!skip) check(value, d, this.name + "." + k);
    Object.defineProperty(this, k, {
      enumerable: true,
      get: () => value,
      set: (v) => {
        check(v, d, this.name + "." + k);
        if (d.type === "asset") this.game.assets.get(v);
        if (k === "context" && this.type === "InputController") {
          if (!this.game.inputs[v]) throw Error("Missing input context " + v);
          if (this.active && value !== v) this.game.inputs[v].clear();
        }
        if (
          k === "mode" &&
          this.type !== "ScriptNode" &&
          (this.type === "PathFollower2D") !==
            ["once", "loop", "pingpong"].includes(v)
        )
          throw Error("Invalid mode for " + this.name);
        if (
          ["rotation", "sx", "sy"].includes(k) &&
          v !== defaults[k] &&
          (this.isShape ||
            this.type === "PhysicsBody2D" ||
            this.children.some((c) =>
              c.walk().some((m) => m.type === "PhysicsBody2D"),
            ))
        )
          throw Error("Physics requires unrotated unit scale: " + this.name);
        if (k === "vars" && (Array.isArray(v) || !v || typeof v !== "object"))
          throw Error("Variables require a keyed object");
        if (k === "tags" && !Array.isArray(v))
          throw Error("Tags require an array");
        if (
          k === "mode" &&
          this.type === "PhysicsBody2D" &&
          v !== "kinematic" &&
          this.getComponent("PathFollower2D")
        )
          throw Error("Path owner must stay kinematic");
        if (k === "enabled" && !v && this.live) this.game.release(this);
        value = v;
      },
    });
  }
  edit(k, v) {
    let d = this.schema[k];
    if (!Object.hasOwn(this.schema, k))
      throw Error(this.name + " unknown property " + k);
    if (d.type === "node" && typeof v === "string") v = this.scope.get(v);
    check(v, d, this.name + "." + k);
    if (d.type === "asset") this.game.assets.get(v);
    if (
      k === "context" &&
      this.type === "InputController" &&
      !this.game.inputs[v]
    )
      throw Error("Missing context " + v);
    if (
      k === "mode" &&
      this.type !== "ScriptNode" &&
      (this.type === "PathFollower2D") !==
        ["once", "loop", "pingpong"].includes(v)
    )
      throw Error("Wrong mode for " + this.name);
    if (
      this.isShape &&
      ["rotation", "sx", "sy"].includes(k) &&
      v !== defaults[k]
    )
      throw Error("Unsupported collider transform " + this.name);
    if (k === "key" && this.active) return this.setPersistent(v);
    if (k === "path" && this.type === "PathFollower2D" && v.type !== "Path2D")
      throw Error(this.name + " requires Path2D");
    if (k === "gravity" || k === "bounds" || k === "direction")
      v = structuredClone(v);
    this[k] = v;
  }
  get scene() {
    if (this.dead) return null;
    return this.parent?.scene || this.rootScene;
  }
  get active() {
    return (
      !this.dead &&
      this.enabled &&
      (this.parent ? this.parent.active : this === this.game.root)
    );
  }
  get entity() {
    return this.type === "ScriptNode" ? this.parent : this;
  }
  get input() {
    return this.game.inputs[
      this.entity.getComponent("InputController")?.context || "main"
    ].values;
  }
  get physics() {
    return this.game.physics;
  }
  get world() {
    return this.toWorld(point(0, 0));
  }
  toWorld(p) {
    let r = rot(point(p.x * this.sx, p.y * this.sy), this.rotation),
      q = point(r.x + this.x, r.y + this.y);
    return this.parent ? this.parent.toWorld(q) : q;
  }
  toLocal(p) {
    let r = this.parent ? this.parent.toLocal(p) : p,
      q = rot(point(r.x - this.x, r.y - this.y), -this.rotation);
    if (!this.sx || !this.sy) throw Error("Singular scale");
    return point(q.x / this.sx, q.y / this.sy);
  }
  setPosition(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw Error(this.name + " invalid position");
    let p = this.parent ? this.parent.toLocal(point(x, y)) : point(x, y);
    this.x = p.x;
    this.y = p.y;
  }
  setVelocity(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw Error(this.name + " invalid velocity");
    this.vx = x;
    this.vy = y;
  }
  addVelocity(x, y) {
    this.vx += x;
    this.vy += y;
  }
  applyImpulse(x, y) {
    this.addVelocity(x / this.mass, y / this.mass);
  }
  applyForce(x, y) {
    this.fx += x;
    this.fy += y;
  }
  clearContacts() {
    this.grounded =
      this.touchingCeiling =
      this.touchingWallLeft =
      this.touchingWallRight =
        false;
    this.support = this.floor = this.initialSupport = null;
  }
  getComponent(k) {
    return this.type === k
      ? this
      : this.children.find((c) => !c.dead && (c.name === k || c.type === k));
  }
  walk() {
    return [this, ...this.children.flatMap((c) => c.walk())];
  }
  attach(n) {
    if (n.dead || this.dead || n.game !== this.game || n.walk().includes(this))
      throw Error("Invalid parent or cycle " + n.name);
    if (n.key && this.parent)
      throw Error("Persistent nodes require scene root");
    if (n.key && this.children.some((c) => c !== n && c.key === n.key))
      throw Error("Duplicate persistence key " + n.key);
    if (
      n.type === "PathFollower2D" &&
      (this.type === "PhysicsBody2D"
        ? this.mode !== "kinematic"
        : !["Node", "Node2D"].includes(this.type))
    )
      throw Error("Invalid path owner " + this.name);
    if (n.isShape && this.type !== "PhysicsBody2D")
      throw Error(n.name + " requires a physics body");
    if (n.walk().some((m) => m.type === "PhysicsBody2D"))
      for (let p = this; p; p = p.parent)
        if (
          p.rotation ||
          p.sx !== 1 ||
          p.sy !== 1 ||
          p.type === "PhysicsBody2D"
        )
          throw Error(n.name + " invalid physics parent " + p.name);
    if (n.parent) {
      for (let [k, owner] of n.parent.locks)
        if (owner === n) n.parent.locks.delete(k);
      n.parent.children = n.parent.children.filter((c) => c !== n);
    }
    n.parent = this;
    this.children.push(n);
    return n;
  }
  addChild(n) {
    this.game.defer(() => this.attach(n));
    return n;
  }
  reparent(p) {
    p.addChild(this);
  }
  destroy() {
    this.game.defer(() => this.game.dispose(this));
  }
  setPersistent(key) {
    if (key && typeof key !== "string") throw Error("Expected string key");
    if (key && (!this.parent || this.parent !== this.game.root))
      throw Error("Persistent actors must be scene root children");
    if (key && this.game.nodes.some((n) => n !== this && n.key === key))
      throw Error("Duplicate persistence key " + key);
    this.key = key || "";
  }
  lock(k) {
    let m = this.entity.locks;
    if (m.has(k) && m.get(k) !== this) return false;
    m.set(k, this);
    return true;
  }
  unlock(k) {
    let m = this.entity.locks;
    return m.get(k) === this && m.delete(k);
  }
  on(event, fn, owner = this) {
    return this.game.subscribe(this, event, fn, owner);
  }
  emit(event, data) {
    this.game.events.push({ source: this, event, data });
  }
  notify(hook, data) {
    for (let s of [...this.children])
      if (s.active && s.type === "ScriptNode") s.call(hook, data);
  }
  call(k, ...args) {
    try {
      return this[k]?.(...args);
    } catch (e) {
      this.game.error(this, e);
      this.enabled = false;
    }
  }
  start(seconds = this.duration) {
    this.duration = seconds;
    this.remaining = seconds;
    this.running = true;
  }
  stop() {
    this.running = false;
    this.remaining = this.duration;
  }
  reset() {
    this.remaining = this.duration;
  }
  tick(dt) {
    if (!this.running) return;
    this.remaining = (this.remaining ?? this.duration) - dt;
    if (this.remaining <= 1e-9) {
      this.emit("timeout");
      this.running = this.repeat;
      this.remaining = this.repeat
        ? Math.max(0, this.remaining + this.duration)
        : 0;
    }
  }
  cast() {
    return this.physics.raycast(
      this.world,
      this.direction,
      this.distance,
      this.filter,
    );
  }
}
export class ScriptNode extends Node {}
