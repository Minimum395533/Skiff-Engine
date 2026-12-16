import { Node } from "./node.js";
export class Assets {
  constructor() {
    this.items = new Map();
    this.channels = { music: 1, effects: 1 };
  }
  add(id, data) {
    this.items.set(id, { data, status: "ready" });
    return data;
  }
  get(id) {
    let r = this.items.get(id);
    if (r?.status !== "ready")
      throw Error("Asset " + id + ": " + (r?.error || r?.status || "missing"));
    return r.data;
  }
  release(id) {
    this.items.delete(id);
  }
  status(id) {
    return this.items.get(id)?.status || "missing";
  }
  async load(id, url, type = "image") {
    if (this.status(id) === "ready") return this.get(id);
    let r = { status: "loading" };
    this.items.set(id, r);
    try {
      let data;
      if (type === "image") {
        data = new Image();
        data.src = url;
        await data.decode();
      } else if (type === "audio") {
        data = new Audio(url);
        await new Promise((ok, no) => {
          data.oncanplay = ok;
          data.onerror = () => no(Error("Cannot decode audio"));
        });
      } else if (type === "script")
        data = await import(new URL(url, document.baseURI));
      else {
        let q = await fetch(url);
        if (!q.ok) throw Error(q.statusText);
        data = await q.json();
      }
      return this.add(id, data);
    } catch (e) {
      r.status = "failed";
      r.error = String(e);
      throw Error(id + " " + url + " " + e);
    }
  }
}
class AudioPlayer extends Node {
  get playing() {
    return !!this.sound && !this.sound.paused;
  }
  sync() {
    if (this.sound) {
      this.sound.volume = this.volume * this.game.assets.channels[this.channel];
      this.sound.loop = this.loop;
    }
  }
  play() {
    this.sound ??= this.game.assets.get(this.asset).cloneNode();
    this.sound.currentTime = 0;
    return this.resume();
  }
  resume() {
    this.sync();
    return this.sound?.play().catch((e) => this.game.error(this, e));
  }
  pause() {
    this.sound?.pause();
  }
  stop() {
    this.pause();
    if (this.sound) this.sound.currentTime = 0;
  }
  onDisable() {
    this.pause();
  }
  onDestroy() {
    this.stop();
  }
}
class AnimatedSprite2D extends Node {
  get library() {
    return this.game.assets.get(this.clips);
  }
  validate() {
    for (let [k, c] of Object.entries(this.library)) {
      if (!c.frames?.length) throw Error(this.name + " empty clip " + k);
      for (let f of c.frames) {
        if (
          !Number.isFinite(f.duration ?? 1 / c.fps) ||
          !((f.duration ?? 1 / c.fps) > 0)
        )
          throw Error(k + " invalid duration");
        this.game.assets.get(f.asset || this.asset);
      }
    }
    if (this.state && !this.states[this.state])
      throw Error(this.name + " invalid state " + this.state);
    for (let k of [...Object.values(this.states), this.clip].filter(Boolean))
      if (!this.library[k]) throw Error("Missing clip " + k);
  }
  onCreate() {
    if (this.state) this.setState(this.state, true);
    else if (this.clip) this.play(this.clip, true);
  }
  setState(k, force = false) {
    if (!force && k === this.state) return;
    if (!this.states[k]) throw Error("Unknown state " + k);
    if (this.state && !force) this.emit("exit", this.state);
    this.state = k;
    this.play(this.states[k], true);
    this.emit("enter", k);
  }
  play(k, restart = false) {
    let c = this.library[k];
    if (!c) throw Error("Unknown clip " + k);
    if (k !== this.clip || restart || this.finished) {
      this.frame = 0;
      this.elapsed = 0;
      this.finished = false;
      this.loop = !!c.loop;
    }
    this.clip = k;
    this.frame ??= 0;
    this.elapsed ??= 0;
    this.running = true;
  }
  pause() {
    this.running = false;
  }
  resume() {
    if (!this.finished) this.running = true;
  }
  stop() {
    this.pause();
    if (this.clip) this.seekFrame(0);
  }
  seekFrame(i) {
    if (!this.library[this.clip].frames[i]) throw Error("Frame out of range");
    this.frame = i;
    this.elapsed = 0;
    this.finished = false;
  }
  seek(t) {
    this.seekFrame(0);
    this.advance(t, true);
  }
  get current() {
    return this.library[this.clip]?.frames[this.frame ?? 0];
  }
  animate(dt) {
    if (!this.clip && !this.state && !this.transitions.length) return;
    let t = this.transitions.find(
      (t) =>
        (!t.from || t.from === this.state) &&
        this.parent.vars[t.field] === t.equals,
    );
    if (t) this.setState(t.to);
    if (this.running) this.advance(dt * this.speed, false);
  }
  advance(dt, silent) {
    this.elapsed += dt;
    let c = this.library[this.clip];
    for (let i = 0; i < 10000; i++) {
      let d = this.current.duration ?? 1 / c.fps;
      if (this.elapsed + 1e-10 < d) return;
      this.elapsed -= d;
      if (this.frame === c.frames.length - 1) {
        if (!this.loop) {
          this.running = false;
          this.finished = true;
          this.elapsed = d;
          if (!silent) this.emit("complete", this.clip);
          return;
        }
        this.frame = 0;
      } else this.frame++;
      if (!silent && this.current.marker)
        this.emit("marker", this.current.marker);
    }
    throw Error("Animation advance overflow");
  }
}
class Camera2D extends Node {
  follow(dt) {
    if (!this.target || this.target.dead) return;
    let { x, y } = this.target.world,
      p = this.world,
      f = this.smoothing ? 1 - Math.exp(-dt * this.smoothing) : 1;
    x = p.x + (x - p.x) * f;
    y = p.y + (y - p.y) * f;
    if (this.bounds) {
      let b = this.bounds,
        w = this.game.width / 2 / this.zoom,
        h = this.game.height / 2 / this.zoom;
      x = Math.max(b.x + w, Math.min(x, b.x + b.w - w));
      y = Math.max(b.y + h, Math.min(y, b.y + b.h - h));
    }
    this.setPosition(x, y);
  }
  toScreen(p) {
    return {
      x: (p.x - this.world.x) * this.zoom + this.game.width / 2,
      y: (p.y - this.world.y) * this.zoom + this.game.height / 2,
    };
  }
  fromScreen(p) {
    return {
      x: (p.x - this.game.width / 2) / this.zoom + this.world.x,
      y: (p.y - this.game.height / 2) / this.zoom + this.world.y,
    };
  }
}
class Tilemap2D extends Node {
  prepare() {
    if (this.grid) return;
    this.grid = new Map();
    let width = this.cells[0]?.length;
    this.cells.forEach((row, y) => {
      if (row.length !== width) throw Error(this.name + " ragged grid");
      row.forEach((id, x) => this.write(x, y, id));
    });
  }
  cell(p) {
    let q = this.toLocal(p);
    return { x: Math.floor(q.x / this.cellW), y: Math.floor(q.y / this.cellH) };
  }
  point(x, y) {
    return this.toWorld({ x: x * this.cellW, y: y * this.cellH });
  }
  get(x, y) {
    return this.cells[y]?.[x];
  }
  set(x, y, id) {
    this.game.defer(() => this.write(x, y, id));
  }
  write(x, y, id) {
    if (this.get(x, y) === undefined) throw Error("Cell outside grid");
    let tile = this.tiles[id],
      key = x + "," + y;
    if (id && !tile) throw Error("Unknown tile " + id);
    if (tile?.asset) this.game.assets.get(tile.asset);
    let old = this.grid.get(key);
    if (old) this.game.dispose(old);
    this.grid.delete(key);
    this.cells[y][x] = id;
    if (tile?.kind && tile.kind !== "empty") {
      let b = this.attach(
        this.game.create("PhysicsBody2D", key, {
          x: x * this.cellW,
          y: y * this.cellH,
        }),
      );
      b.attach(
        this.game.create("Collider2D", "tile", {
          w: this.cellW,
          h: this.cellH,
          kind: tile.kind,
          layer: tile.layer ?? 1,
          mask: tile.mask ?? -1,
        }),
      );
      this.grid.set(key, b);
    }
  }
}
class PathFollower2D extends Node {
  get route() {
    if (this.path.dead) throw Error(this.name + " path was destroyed");
    let p = this.path.points.map((q) => ({
      ...q,
      ...(this.path.absolute ? q : this.path.toWorld(q)),
    }));
    if (this.mode === "loop") p.push(p[0]);
    return p;
  }
  get lengths() {
    let p = this.route;
    return p.slice(1).map((q, i) => Math.hypot(q.x - p[i].x, q.y - p[i].y));
  }
  get total() {
    return this.lengths.reduce((s, l) => s + l, 0);
  }
  get progress() {
    return this.distance / (this.total || 1);
  }
  onCreate() {
    this.sign = 1;
    this.wait = 0;
    this.seek(0);
  }
  follow(path) {
    this.path = path;
    this.start();
  }
  start(index = 0) {
    this.sign = 1;
    this.running = true;
    this.seek(this.lengths.slice(0, index).reduce((a, b) => a + b, 0));
  }
  stop() {
    this.pause();
    this.seek(0);
  }
  pause() {
    this.running = false;
  }
  resume() {
    this.running = true;
  }
  reverse() {
    this.sign *= -1;
    if (this.segment > 1e-8) this.index += this.sign === -1 ? 1 : -1;
    this.segment =
      this.segment > 1e-8
        ? this.lengths[Math.min(this.index, this.index + this.sign)] -
          this.segment
        : 0;
  }
  seekProgress(t) {
    this.seek(t * this.total);
  }
  seek(d) {
    let p = this.route,
      l = this.lengths;
    this.distance = Math.min(this.total, Math.max(0, d));
    d = this.distance;
    let i = 0;
    while (i < l.length && d >= l[i]) d -= l[i++];
    this.index = i;
    this.segment = d;
    this.wait = 0;
    let a = p[i],
      b = p[i + 1] || a,
      t = d / (l[i] || 1);
    this.parent.setPosition(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    if (this.sign < 0 && d) {
      this.index++;
      this.segment = l[i] - d;
    }
  }
  advance(dt) {
    if (!this.running) return;
    if (this.path.dead) {
      this.running = false;
      this.game.log("Path removed", this);
      return;
    }
    let p = this.route,
      b = this.parent;
    if (!this.total) {
      this.running = false;
      return;
    }
    for (let i = 0; i < 1024 && dt > 1e-10; i++) {
      if (this.wait > 0) {
        let use = Math.min(this.wait, dt);
        dt -= use;
        this.wait -= use;
        if (this.wait > 1e-9) return;
        this.wait = 0;
        this.emit("waitEnd", this.index);
      }
      let j = this.index + this.sign;
      if (!p[j]) {
        if (this.mode === "once") {
          this.running = false;
          this.emit("complete");
          return;
        }
        if (this.mode === "loop") {
          this.index = this.sign === 1 ? 0 : p.length - 1;
          this.distance = this.sign === 1 ? 0 : this.total;
          this.emit("loop");
        } else this.sign *= -1;
        continue;
      }
      if (!this.speed) return;
      let q = p[j],
        dx = q.x - b.world.x,
        dy = q.y - b.world.y,
        len = Math.hypot(dx, dy),
        amount = Math.min(this.speed * dt, len),
        r = amount / (len || 1);
      let fraction =
        b.type === "PhysicsBody2D"
          ? this.physics.move(b, dx * r, dy * r)
          : (b.setPosition(b.world.x + dx * r, b.world.y + dy * r), 1);
      this.distance += this.sign * amount * fraction;
      this.segment += amount * fraction;
      if (fraction < 1 || amount + 1e-8 < len) return;
      dt -= amount / this.speed;
      this.index = j;
      this.segment = 0;
      this.emit("waypoint", { index: j, label: q.label });
      this.wait = q.wait || 0;
      if (this.wait) this.emit("waitStart", j);
      if (!this.wait && this.mode === "once" && !p[j + this.sign]) {
        this.running = false;
        this.emit("complete");
        return;
      }
    }
  }
}
export const types = {
  Tilemap2D,
  AudioPlayer,
  AnimatedSprite2D,
  Camera2D,
  PathFollower2D,
};
