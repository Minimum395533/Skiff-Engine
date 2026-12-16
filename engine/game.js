import { Node, ScriptNode } from "./node.js";
import { Physics } from "./physics.js";
import { Input } from "./input.js";
import { types, Assets } from "./media.js";
export { Node, ScriptNode, Input };
const standard =
  "Node Node2D PhysicsBody2D Collider2D Trigger2D Sprite2D InputController Path2D Timer Raycast2D".split(
    " ",
  );
export class Game {
  constructor({
    actions = {},
    contexts = { main: 0 },
    scripts = {},
    prefabs = {},
    scenes = {},
    gravity = { x: 0, y: 1200 },
    hz = 60,
    width = 800,
    height = 450,
  } = {}) {
    if (!(hz > 0 && Number.isFinite(hz))) throw Error("Invalid physics rate");
    Object.assign(this, {
      width,
      height,
      gravity: { ...gravity },
      scripts: { ...scripts },
      prefabs: structuredClone(prefabs),
      scenes: structuredClone(scenes),
      dt: 1 / hz,
      time: 0,
      uid: 0,
      acc: 0,
      dropped: 0,
      scale: 1,
      events: [],
      pending: [],
      subs: new Set(),
      loaded: new Map(),
      logs: [],
      vars: {},
      inputs: {},
      assets: new Assets(),
      physics: new Physics(this),
      paused: false,
    });
    for (let [n, pad] of Object.entries({ main: 0, ...contexts }))
      this.inputs[n] = new Input(actions, pad);
  }
  get root() {
    return this.scene?.root;
  }
  get nodes() {
    return this.root?.walk() || [];
  }
  findById(id) {
    return this.nodes.find((n) => n.id === id);
  }
  findByTag(t) {
    return this.nodes.filter((n) => n.tags.includes(t));
  }
  log(message, n) {
    this.logs.unshift(
      [this.time.toFixed(2), n?.parent?.name, n?.name, message]
        .filter(Boolean)
        .join(" · "),
    );
    this.logs.length = Math.min(80, this.logs.length);
  }
  error(n, e) {
    this.log(e.stack || String(e), n);
  }
  subscribe(source, event, fn, owner) {
    let s = { source, event, fn, owner };
    this.subs.add(s);
    return () => this.subs.delete(s);
  }
  flush() {
    for (let i = 0; this.events.length; i++) {
      if (i > 4096) throw Error("Event recursion limit");
      let e = this.events.shift();
      for (let s of [...this.subs])
        if (
          s.source === e.source &&
          s.event === e.event &&
          s.owner.active &&
          s.source.active &&
          this.subs.has(s)
        ) {
          try {
            s.fn(e.data, e.source);
          } catch (err) {
            this.error(s.owner, err);
            s.owner.enabled = false;
          }
        }
    }
  }
  defer(fn) {
    this.pending.push(fn);
    if (!this.busy) this.commit();
  }
  commit() {
    let busy = this.busy;
    this.busy = true;
    try {
      for (let i = 0; i < 64; i++) {
        for (let f of this.pending.splice(0)) f();
        for (let n of this.nodes) {
          if (!n.created) {
            n.created = true;
            n.call("onCreate");
          }
          if (!!n.live !== n.active) {
            n.live = n.active;
            n.call(n.live ? "onEnable" : "onDisable");
            if (!n.live) this.release(n);
          }
        }
        if (
          !this.pending.length &&
          !this.nodes.some((n) => !!n.live !== n.active)
        )
          return;
      }
      throw Error("Lifecycle recursion limit");
    } finally {
      this.busy = busy;
    }
  }
  release(n) {
    for (let [k, v] of n.entity.locks) if (v === n) n.unlock(k);
  }
  dispose(root) {
    if (root.dead) return;
    for (let n of root.walk().reverse()) {
      if (n.live) n.call("onDisable");
      if (n.created) n.call("onDestroy");
      this.release(n);
      if (this.scene?.scope)
        for (let [id, ref] of this.scene.scope)
          if (ref === n) this.scene.scope.delete(id);
      n.dead = true;
      n.scope?.forEach((v, k, m) => {
        if (v === n) m.delete(k);
      });
      for (let s of this.subs)
        if (s.source === n || s.owner === n) this.subs.delete(s);
    }
    if (root.parent)
      root.parent.children = root.parent.children.filter((n) => n !== root);
  }
  create(type, name = type, props = {}, script, scope = new Map()) {
    let C =
      type === "ScriptNode"
        ? this.scripts[script]
        : standard.includes(type)
          ? Node
          : Object.hasOwn(types, type)
            ? types[type]
            : undefined;
    if (
      typeof C !== "function" ||
      (type === "ScriptNode" && !(C.prototype instanceof ScriptNode))
    )
      throw Error(name + " unknown type or script " + (script || type));
    let n = new C();
    n.scope = scope;
    n.script = script;
    return n.init(this, type, name, props);
  }
  build(data, overrides = {}, scope = new Map(), stack = []) {
    if (data?.schemaVersion !== 1 || !Array.isArray(data.nodes))
      throw Error("Expected schemaVersion 1 and nodes");
    let roots = [],
      refs = [],
      records = new Map();
    for (let r of data.nodes) {
      if (!r.id || typeof r.id !== "string" || scope.has(r.id))
        throw Error("Duplicate or invalid id " + r.id);
      let props = { ...r.props, ...overrides[r.id] };
      for (let k of Object.keys(props))
        if (
          props[k]?.ref &&
          Object.keys(props[k]).length === 1 &&
          k !== "vars"
        ) {
          refs.push([r.id, k, props[k].ref]);
          delete props[k];
        }
      let n;
      if (r.prefab) {
        if (!Object.hasOwn(this.prefabs, r.prefab))
          throw Error(r.id + " missing prefab " + r.prefab);
        if (stack.includes(r.prefab))
          throw Error(r.id + " cyclic prefab " + r.prefab);
        n = this.build(this.prefabs[r.prefab], r.overrides, new Map(), [
          ...stack,
          r.prefab,
        ]);
        n.definition = r.prefab;
        for (let [k, v] of Object.entries(props)) n.edit(k, structuredClone(v));
      } else
        n = this.create(
          r.type,
          r.name || r.id,
          structuredClone(props),
          r.script,
          scope,
        );
      n.placement = structuredClone(props);
      n.authored = r.id;
      scope.set(r.id, n);
      records.set(r.id, r);
    }
    for (let k of Object.keys(overrides))
      if (!scope.has(k)) throw Error("Unknown override " + k);
    for (let [id, r] of records) {
      let n = scope.get(id);
      if (r.parent == null) roots.push(n);
      else if (scope.has(r.parent)) scope.get(r.parent).attach(n);
      else throw Error(id + " missing parent " + r.parent);
    }
    for (let [id, k, ref] of refs) {
      if (!scope.has(ref)) throw Error(id + "." + k + " missing " + ref);
      scope.get(id).edit(k, scope.get(ref));
    }
    if (roots.length !== 1) throw Error("Expected one root");
    let keys = new Set();
    for (let n of roots[0].walk()) {
      for (let [k, d] of Object.entries(n.constructor.properties || {})) {
        if (d.type === "node" && !n[k])
          throw Error(n.name + " missing node " + k);
        if (d.type === "asset") this.assets.get(n[k]);
      }
      if (n.key) {
        if (n.parent && n.parent !== roots[0])
          throw Error("Persistent actors must be top-level: " + n.name);
        if (keys.has(n.key)) throw Error("Duplicate persistence key " + n.key);
        keys.add(n.key);
      }
      if (n.isShape && n.parent?.type !== "PhysicsBody2D")
        throw Error(n.name + " needs PhysicsBody2D");
      if (
        n.type === "Path2D" &&
        (!Array.isArray(n.points) ||
          n.points.length < 2 ||
          n.points.some(
            (p) =>
              !Number.isFinite(p.x) ||
              !Number.isFinite(p.y) ||
              !Number.isFinite(p.wait ?? 0) ||
              (p.wait ?? 0) < 0,
          ))
      )
        throw Error(n.name + " invalid points");
      if (
        n.type === "PathFollower2D" &&
        (n.path?.type !== "Path2D" ||
          !n.parent ||
          (n.parent.type === "PhysicsBody2D" &&
            n.parent.mode !== "kinematic") ||
          n.parent.getComponent(n.type) !== n)
      )
        throw Error(
          n.name + " needs path and unique kinematic or spatial owner",
        );
      if (n.type === "AnimatedSprite2D") n.validate();
      if (n.type === "Camera2D" && n.target && n.target.dead)
        throw Error(n.name + " invalid camera target");
      if (n.type === "ScriptNode" && !n.parent)
        throw Error(n.name + " missing script owner");
      if (["Sprite2D", "AudioPlayer"].includes(n.type) && !n.asset)
        throw Error(n.name + " missing asset");
      if (n.type === "Tilemap2D") n.prepare();
    }
    return roots[0];
  }
  instantiate(prefab, overrides = {}, parent = this.root) {
    let n = this.build(this.prefabs[prefab], overrides);
    n.definition = prefab;
    if (n.key && this.nodes.some((m) => m.key === n.key))
      throw Error("Duplicate key " + n.key);
    return parent.addChild(n);
  }
  load(id, data = this.scenes[id]) {
    let scope = new Map(),
      root = this.build(data, {}, scope);
    if (root.key) throw Error("Scene root cannot be persistent");
    let s = {
      id,
      scope,
      root,
      get vars() {
        return root.vars;
      },
      save: () => JSON.stringify(data),
      get: (k) => {
        let n = scope.get(k);
        return n && !n.dead ? n : null;
      },
    };
    root.rootScene = s;
    this.unload(id);
    this.loaded.set(id, s);
    return s;
  }
  unload(id) {
    let s = this.loaded.get(id);
    if (s) {
      this.dispose(s.root);
      this.loaded.delete(id);
    }
  }
  switchScene(id, spawn = {}) {
    let dest = this.loaded.get(id) || this.load(id);
    this.defer(() => {
      if (dest.root.dead) throw Error("Destination unloaded " + id);
      if (dest.root.sx === 0 || dest.root.sy === 0)
        throw Error("Invalid scene root transform");
      let old = this.scene,
        actors = this.nodes.filter((n) => n.key),
        placements = dest.root.walk().filter((n) => n.key);
      let moves = actors.map((a) => {
        let b = placements.find((n) => n.key === a.key);
        if (b && (b.definition !== a.definition || b.type !== a.type))
          throw Error("Conflicting key " + a.key);
        let p =
          spawn[a.key] ??
          (b && ("x" in b.placement || "y" in b.placement) ? b.world : a.world);
        if (typeof p === "string") p = dest.get(p)?.world;
        if (
          !Number.isFinite(p?.x) ||
          !Number.isFinite(p?.y) ||
          (p.vx !== undefined && !Number.isFinite(p.vx + p.vy))
        )
          throw Error("Invalid spawn " + a.key);
        return { a, b, p };
      });
      for (let { a } of moves)
        if (
          a.walk().some((n) => n.type === "PhysicsBody2D") &&
          (dest.root.rotation ||
            dest.root.sx !== 1 ||
            dest.root.sy !== 1 ||
            dest.root.type === "PhysicsBody2D")
        )
          throw Error("Unsupported transfer transform");
      for (let { a, b, p } of moves) {
        for (let n of a.walk()) n.call("onSceneExit", old);
        if (b) {
          dest.scope.set(b.authored, a);
          for (let n of dest.root.walk())
            for (let k of Object.keys(n.schema)) if (n[k] === b) n[k] = a;
          this.dispose(b);
        }
        dest.root.attach(a);
        a.setPosition(p.x, p.y);
        if (p.vx !== undefined) a.setVelocity(p.vx, p.vy);
        for (let n of a.walk()) n.clearContacts();
      }
      this.loaded.delete(id);
      this.scene = dest;
      this.physics.contacts.clear();
      this.camera = null;
      this.refreshSupport = true;
      if (old) {
        this.dispose(old.root);
        old.scope.clear();
      }
      for (let i of Object.values(this.inputs)) {
        i.edges = {};
        i.sample(0);
      }
      for (let a of actors)
        for (let n of a.walk()) n.call("onSceneEnter", dest);
    });
  }
  end() {
    if (this.root) this.dispose(this.root);
    for (let id of this.loaded.keys()) this.unload(id);
    this.scene = null;
    this.physics.contacts.clear();
    this.physics.list = [];
    this.physics.box?.clear();
    this.physics.bodies = [];
    this.events = [];
    this.pending = [];
    this.subs.clear();
    this.camera = null;
    this.view = null;
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
  }
  step() {
    let t = performance.now();
    this.busy = true;
    try {
      this.commit();
      if (this.refreshSupport) {
        this.refreshSupport = false;
        this.physics.supportSnapshot();
      }
      for (let i of Object.values(this.inputs)) i.sample(this.dt);
      this.time += this.dt;
      let nodes = this.nodes;
      for (let n of nodes) if (n.active && n.type === "Timer") n.tick(this.dt);
      this.flush();
      for (let n of nodes)
        if (n.live && !n.active) {
          n.live = false;
          n.call("onDisable");
          this.release(n);
        }
      for (let s of nodes
        .filter((n) => n.type === "ScriptNode")
        .sort((a, b) => a.priority - b.priority))
        if (s.active) s.call("onFixedUpdate", this.dt);
      this.physics.step(this.dt);
      for (let n of nodes)
        if (n.active) {
          if (n.type === "AnimatedSprite2D") n.animate(this.dt);
          if (n.type === "Camera2D") n.follow(this.dt);
        }
      this.flush();
      this.commit();
    } catch (e) {
      this.error(null, e);
      this.pause();
      throw e;
    } finally {
      this.busy = false;
      this.ms = performance.now() - t;
    }
  }
  frame(dt) {
    if (this.paused) return;
    this.acc += dt * this.scale;
    let count = Math.floor((this.acc + 1e-10) / this.dt);
    this.acc -= count * this.dt;
    this.dropped += Math.max(0, count - 8);
    for (let i = 0; i < Math.min(count, 8) && !this.paused; i++) this.step();
    this.busy = true;
    try {
      for (let n of this.nodes)
        if (n.active && n.type === "ScriptNode")
          n.call("onUpdate", dt * this.scale);
    } finally {
      this.busy = false;
    }
  }
}
