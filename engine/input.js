const length = Math.hypot;
export function vector(x, y, d = 0) {
  let m = length(x, y),
    normalized = m > d ? { x: x / m, y: y / m } : { x: 0, y: 0 },
    magnitude = Math.max(0, Math.min(1, (m - d) / (1 - d)));
  return {
    x: normalized.x * magnitude,
    y: normalized.y * magnitude,
    magnitude,
    normalized,
  };
}
export class Input {
  constructor(actions = {}, pad = 0) {
    this.defaults = structuredClone(actions);
    this.pad = pad;
    this.pointer = { x: 0, y: 0 };
    this.reset();
  }
  reset() {
    this.load(this.defaults);
  }
  save() {
    return JSON.stringify(this.actions);
  }
  load(profile) {
    let a =
      typeof profile === "string"
        ? JSON.parse(profile)
        : structuredClone(profile);
    for (let [k, v] of Object.entries(this.defaults)) {
      let p = a[k];
      if (
        p?.type !== v.type ||
        !["button", "axis", "vector2"].includes(p.type) ||
        !Array.isArray(p.bindings) ||
        p.bindings.some(
          (b) =>
            !b ||
            typeof b !== "object" ||
            !(0 <= (b.deadzone ?? 0) && (b.deadzone ?? 0) < 1),
        )
      )
        throw Error("Invalid action " + k);
    }
    for (let [name, p] of Object.entries(a)) {
      if (!Object.hasOwn(this.defaults, name))
        throw Error("Unknown action " + name);
      for (let b of p.bindings) {
        const controls =
          p.type === "button"
            ? ["control"]
            : ["left", "right", "up", "down", "x", "y"];
        if (
          !controls.some((k) => typeof b[k] === "string" && b[k].length) ||
          controls.some((k) => b[k] != null && typeof b[k] !== "string")
        )
          throw Error("Invalid controls for " + name);
      }
    }
    this.actions = a;
    this.clear();
  }
  bind(name, bindings) {
    let a = structuredClone(this.actions);
    a[name].bindings = bindings;
    this.load(a);
  }
  clear() {
    this.keys = {};
    this.edges = {};
    this.values = {};
    this.recent = {};
    this.sample(0);
  }
  down(a) {
    return a.bindings.some((b) => !!this.keys[b.control]);
  }
  key(k, on) {
    if (!!this.keys[k] === !!on) return;
    let before = this.keys[k];
    this.keys[k] = on;
    for (let [name, a] of Object.entries(this.actions))
      if (a.type === "button" && a.bindings.some((b) => b.control === k)) {
        let after = this.down(a);
        this.keys[k] = before;
        let was = this.down(a);
        this.keys[k] = on;
        if (was !== after)
          (this.edges[name] ??= {})[after ? "pressed" : "released"] = true;
      }
  }
  poll(p) {
    if (!p) {
      if (this.connected) this.clear();
      this.connected = false;
      return;
    }
    this.connected = true;
    p.buttons.forEach((b, i) => this.key("Pad" + i, b.pressed));
    p.axes.forEach((v, i) => (this.keys["Axis" + i] = v));
  }
  sample(dt) {
    let out = {},
      k = (s) => Number(this.keys[s] || 0);
    for (let [n, a] of Object.entries(this.actions)) {
      if (a.type === "button") {
        let held = this.down(a);
        out[n] = {
          held,
          pressed: false,
          released: false,
          ...this.edges[n],
          duration: held
            ? dt + (this.edges[n]?.pressed ? 0 : this.values[n]?.duration || 0)
            : 0,
        };
      } else {
        let best = vector(0, 0);
        for (let b of a.bindings) {
          let v = b.x
            ? vector(k(b.x), k(b.y), b.deadzone ?? 0.15)
            : vector(k(b.right) - k(b.left), k(b.down) - k(b.up));
          if (v.magnitude > best.magnitude) best = v;
        }
        out[n] = a.type === "axis" ? best.x : best;
      }
    }
    for (let [n, e] of Object.entries(this.edges))
      this.recent[n] = { ...e, at: performance.now() };
    this.edges = {};
    this.values = out;
  }
}
