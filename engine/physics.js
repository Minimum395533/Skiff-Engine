const eps = 1e-7;
export const rect = (c) => ({ ...c.world, w: c.w, h: c.h });
const allowed = (a, b) =>
  a.parent !== b.parent &&
  a.mask & b.layer &&
  b.mask & a.layer &&
  !a.parent.ignore.has(b.id) &&
  !b.parent.ignore.has(a.id);
const overlap = (a, b, e = 0) =>
  a.x + a.w > b.x + e &&
  b.x + b.w > a.x + e &&
  a.y + a.h > b.y + e &&
  b.y + b.h > a.y + e;
function penetration(a, b) {
  return [
    [a.y + a.h - b.y, 0, -1],
    [b.y + b.h - a.y, 0, 1],
    [a.x + a.w - b.x, -1, 0],
    [b.x + b.w - a.x, 1, 0],
  ].sort((a, b) => a[0] - b[0])[0];
}
function sweep(a, b, x, y) {
  if (overlap(a, b)) {
    let [, i, j] = penetration(a, b);
    return { t: 0, normal: { x: i, y: j } };
  }
  let low = -Infinity,
    high = Infinity,
    normal;
  for (let [k, s, v] of [
    ["x", "w", x],
    ["y", "h", y],
  ]) {
    let l = b[k] - a[k] - a[s],
      r = b[k] + b[s] - a[k];
    if (!v) {
      if (l >= -eps || r <= eps) return;
      continue;
    }
    let near = (v > 0 ? l : r) / v;
    if (near > low) {
      low = near;
      normal = { x: 0, y: 0, [k]: -Math.sign(v) };
    }
    high = Math.min(high, (v > 0 ? r : l) / v);
  }
  if (low >= -eps && low <= 1 + eps && low < high)
    return { t: Math.max(0, Math.min(low, 1)), normal };
}
export class Physics {
  constructor(game) {
    this.game = game;
    this.contacts = new Map();
  }
  get shapes() {
    return this.game.nodes.filter(
      (c) => c.isShape && c.active && c.parent.physicsEnabled,
    );
  }
  query(filter = {}) {
    return this.shapes
      .filter(
        (c) =>
          c.layer & (filter.mask ?? -1) &&
          !filter.exclude?.includes(c.parent.id) &&
          (filter.triggers || c.kind !== "trigger") &&
          (filter.oneWay !== false || c.kind !== "oneWay"),
      )
      .map((c) => ({ collider: c, entity: c.parent, box: rect(c) }));
  }
  overlapRect(a, f) {
    return this.query(f).filter((h) => overlap(a, h.box));
  }
  overlapPoint(p, f) {
    return this.query(f).filter(
      ({ box: b }) =>
        p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h,
    );
  }
  sweepRect(a, d, f) {
    let hits = [];
    for (let h of this.query(f)) {
      let r = sweep(a, h.box, d.x, d.y);
      if (r)
        hits.push({
          ...h,
          ...r,
          distance: r.t * Math.hypot(d.x, d.y),
          point: { x: a.x + r.t * d.x, y: a.y + r.t * d.y },
        });
    }
    return hits.sort((a, b) => a.t - b.t);
  }
  raycastAll(p, d, max, f) {
    let s = max / (Math.hypot(d.x, d.y) || 1);
    return this.sweepRect({ ...p, w: 0, h: 0 }, { x: d.x * s, y: d.y * s }, f);
  }
  raycast(...args) {
    return this.raycastAll(...args)[0];
  }
  limit(body, x, y, except, carried = []) {
    let best = { t: 1 };
    for (let a of body.children)
      if (a.isShape && a.active && a.kind !== "trigger") {
        let u = rect(a);
        for (let b of this.list) {
          if (
            carried.includes(b.parent) ||
            b.parent === except ||
            b.kind === "trigger" ||
            !allowed(a, b)
          )
            continue;
          let v = this.box.get(b);
          if (
            v.x > u.x + u.w + Math.max(x, 0) + eps ||
            v.x + v.w < u.x + Math.min(0, x) - eps ||
            v.y > u.y + u.h + Math.max(0, y) + eps ||
            v.y + v.h < u.y + Math.min(0, y) - eps
          )
            continue;
          if (b.kind === "oneWay" && (y <= 0 || u.y + u.h > v.y + eps))
            continue;
          let hit = sweep(u, v, x, y);
          if (
            hit &&
            (!best.normal || hit.t < best.t) &&
            (b.kind !== "oneWay" || hit.normal.y === -1)
          )
            best = hit;
        }
      }
    return best;
  }
  shift(b, x, y) {
    let p = b.world;
    b.setPosition(p.x + x, p.y + y);
    for (let c of b.children) if (this.box.has(c)) this.box.set(c, rect(c));
  }
  move(b, x, y, path = false) {
    let riders =
      b.mode === "kinematic"
        ? this.bodies.filter(
            (r) =>
              r.mode === "dynamic" &&
              (r.support || r.initialSupport) === b &&
              r.vy >= 0,
          )
        : [];
    for (let i = 0; i < 3 && (x || y); i++) {
      let hit = this.limit(b, x, y, null, riders);
      for (let r of riders) {
        let h = this.limit(r, x, y, b, riders);
        if (h.t < hit.t) hit = h;
      }
      let { t, normal: n } = hit;
      this.shift(b, x * t, y * t);
      for (let r of riders) this.shift(r, x * t, y * t);
      if (!n) return 1;
      if (b.mode === "kinematic") {
        b.emit("blocked", n);
        return t;
      }
      if (n.x) {
        x = 0;
        y *= 1 - t;
        b.vx *= -b.restitution;
      } else {
        y = 0;
        x *= 1 - t;
        b.vy *= -b.restitution;
      }
    }
    return 1;
  }
  // Publish initial support for scripts without consuming the first land event.
  supportSnapshot() {
    const shapes = this.shapes;
    for (let a of shapes) {
      if (a.parent.mode !== "dynamic" || a.kind === "trigger") continue;
      let p = rect(a);
      for (let b of shapes) {
        if (b.kind === "trigger" || !allowed(a, b)) continue;
        let q = rect(b);
        if (
          Math.abs(p.y + p.h - q.y) < eps &&
          p.x + p.w > q.x + eps &&
          p.x < q.x + q.w - eps
        ) {
          a.parent.grounded = true;
          a.parent.initialSupport = b.parent;
          break;
        }
      }
    }
  }
  step(dt) {
    for (let n of this.game.nodes)
      if (n.type === "PhysicsBody2D" && (!n.active || !n.physicsEnabled))
        n.clearContacts();
    this.list = this.shapes;
    this.box = new Map(this.list.map((c) => [c, rect(c)]));
    let old = new Map(this.box);
    this.bodies = this.game.nodes.filter(
      (b) => b.type === "PhysicsBody2D" && b.active && b.physicsEnabled,
    );
    for (let c of this.list)
      if (c.rotation || c.sx !== 1 || c.sy !== 1)
        throw Error(c.name + " invalid shape transform");
    for (let b of this.bodies) {
      for (let n = b; n; n = n.parent)
        if (n.rotation || n.sx !== 1 || n.sy !== 1)
          throw Error(b.name + " needs unscaled, unrotated physics ancestors");
      if (b.mode === "dynamic")
        for (let i = 0; i < 8; i++) {
          let best;
          for (let a of b.children)
            if (this.box.has(a) && a.kind === "solid")
              for (let c of this.list)
                if (c.kind === "solid" && allowed(a, c)) {
                  let u = this.box.get(a),
                    v = this.box.get(c);
                  if (overlap(u, v, eps)) {
                    let m = penetration(u, v);
                    if (!best || m[0] < best[0]) best = m;
                  }
                }
          if (!best) break;
          this.shift(b, best[0] * best[1], best[0] * best[2]);
        }
    }
    let starts = new Map(
      this.bodies
        .filter((b) => b.mode === "kinematic")
        .map((b) => [b, b.world]),
    );
    for (let f of this.game.nodes)
      if (f.active && f.type === "PathFollower2D" && f.parent.physicsEnabled)
        f.advance(dt);
    for (let b of this.bodies)
      if (b.mode === "kinematic" && !b.getComponent("PathFollower2D"))
        this.move(b, b.vx * dt, b.vy * dt);
    for (let [b, p] of starts)
      b.travel = { x: (b.world.x - p.x) / dt, y: (b.world.y - p.y) / dt };
    for (let b of this.bodies)
      if (b.mode === "dynamic") {
        let g = b.gravity || this.game.gravity;
        b.vx += (b.ax + g.x * b.gravityScale + b.fx / b.mass) * dt;
        b.vy += (b.ay + g.y * b.gravityScale + b.fy / b.mass) * dt;
        b.vx =
          Math.sign(b.vx) *
          Math.max(
            0,
            Math.abs(b.vx) -
              (b.grounded ? b.groundFriction : b.airFriction) * dt,
          );
        for (let a of ["x", "y"]) {
          let m = b["maxV" + a];
          b["v" + a] = Math.max(-m, Math.min(m, b["v" + a]));
        }
        this.move(b, b.vx * dt, b.vy * dt);
        b.fx = b.fy = 0;
      }
    let previous = new Map(this.bodies.map((b) => [b, b.support]));
    for (let b of this.bodies) {
      b.clearContacts();
      b.initialSupport = null;
    }
    let next = new Map(),
      events = [];
    let sorted = this.list
      .map((c) => ({
        c,
        left: Math.min(old.get(c).x, this.box.get(c).x),
        right: Math.max(old.get(c).x, this.box.get(c).x) + c.w,
      }))
      .sort((a, b) => a.left - b.left);
    for (let i = 0; i < sorted.length; i++)
      for (
        let j = i + 1;
        j < sorted.length && sorted[j].left <= sorted[i].right + eps;
        j++
      ) {
        let a = sorted[i].c,
          b = sorted[j].c;
        if (!allowed(a, b)) continue;
        if (a.id > b.id) [a, b] = [b, a];
        let u = this.box.get(a),
          v = this.box.get(b),
          p = old.get(a),
          q = old.get(b),
          key = a.id + ":" + b.id;
        let trigger = a.kind === "trigger" || b.kind === "trigger",
          touch = overlap(u, v, trigger ? 0 : -eps);
        let [, x, y] = penetration(u, v);
        if (!trigger) {
          if (
            !touch ||
            (!overlap(u, v, eps) &&
              Math.min(u.x + u.w - v.x, v.x + v.w - u.x) <= eps &&
              Math.min(u.y + u.h - v.y, v.y + v.h - u.y) <= eps)
          )
            continue;
          if (
            (b.kind === "oneWay" && (y !== -1 || p.y + p.h > q.y + eps)) ||
            (a.kind === "oneWay" && (y !== 1 || q.y + q.h > p.y + eps))
          )
            continue;
        } else if (
          !touch &&
          (this.contacts.has(key) ||
            !sweep(p, q, u.x - p.x - v.x + q.x, u.y - p.y - v.y + q.y))
        )
          continue;
        let pair = [a, b].map((self, i) => {
          let other = i ? a : b,
            normal = { x: i ? -x : x, y: i ? -y : y },
            body = self.parent;
          let contact = {
            self,
            other,
            otherId: other.id,
            entity: other.parent,
            normal,
            type: trigger ? "trigger" : "solid",
          };
          if (!trigger) {
            if (normal.y === -1) {
              body.support = other.parent;
              body.grounded = true;
              body.floor = contact;
            }
            if (normal.y === 1) body.touchingCeiling = true;
            if (normal.x)
              body[normal.x > 0 ? "touchingWallLeft" : "touchingWallRight"] =
                true;
          }
          return contact;
        });
        events.push([this.contacts.has(key) ? "Stay" : "Enter", pair]);
        if (touch) next.set(key, pair);
        else events.push(["Exit", pair]);
      }
    for (let [k, pair] of this.contacts)
      if (!next.has(k)) events.push(["Exit", pair]);
    this.contacts = next;
    for (let [kind, pair] of events)
      for (let c of pair)
        if (c.self.parent.active) c.self.parent.notify("onCollision" + kind, c);
    for (let [b, s] of previous) {
      if (!s && b.support) b.notify("onLand", b.floor);
      if (s && !b.support) {
        if (b.inherit && b.vy < 0)
          b.addVelocity(s.travel?.x ?? s.vx, s.travel?.y ?? s.vy);
        b.notify("onLeaveGround");
      }
    }
  }
}
