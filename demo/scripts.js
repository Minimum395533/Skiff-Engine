import { ScriptNode } from "../engine/game.js";
const num = (value) => ({ type: "number", default: value, min: 0 }),
  str = (value) => ({ type: "string", default: value });
export class Move extends ScriptNode {
  static properties = {
    action: str("move"),
    runSpeed: num(220),
    groundAccel: num(1800),
    groundDecel: num(2000),
    airAccel: num(900),
    airDecel: num(600),
  };
  onFixedUpdate(dt) {
    let b = this.entity;
    if (b.locks.has("movement")) return;
    let x = this.input[this.action].x,
      delta = x * this.runSpeed - b.vx;
    let rate = b.grounded
      ? x
        ? this.groundAccel
        : this.groundDecel
      : x
        ? this.airAccel
        : this.airDecel;
    b.vx += Math.sign(delta) * Math.min(Math.abs(delta), rate * dt);
    if (x) b.vars.facing = Math.sign(x);
  }
}
export class Jump extends ScriptNode {
  static properties = { action: str("jump"), jumpSpeed: num(470) };
  onFixedUpdate() {
    if (this.entity.grounded && this.input[this.action].pressed)
      this.entity.vy = -this.jumpSpeed;
  }
}
export class Dash extends ScriptNode {
  static properties = {
    dashSpeed: num(800),
    action: str("dash"),
    directionAction: str("move"),
  };
  onCreate() {
    this.canDash = true;
  }
  onFixedUpdate() {
    if (!this.input[this.action].pressed || !this.canDash) return;
    let d = this.input[this.directionAction].normalized;
    if (!d.x && !d.y) d = { x: this.entity.vars.facing || 1, y: 0 };
    this.entity.setVelocity(d.x * this.dashSpeed, d.y * this.dashSpeed);
    this.canDash = false;
  }
  onLand() {
    this.canDash = true;
  }
}
export class Pose extends ScriptNode {
  onFixedUpdate() {
    let b = this.entity,
      a = b.getComponent("AnimatedSprite2D");
    a.flipX = b.vars.facing < 0;
    a.setState(
      !b.grounded
        ? b.vy < 0
          ? "rise"
          : "fall"
        : Math.abs(b.vx) > 1
          ? "run"
          : "idle",
    );
  }
}
export class Collect extends ScriptNode {
  onCollisionEnter({ entity }) {
    if (!entity.tags.includes("player")) return;
    entity.vars.shards++;
    this.game.log("Shard collected · " + entity.vars.shards, this);
    this.entity.destroy();
  }
}
export class Gate extends ScriptNode {
  static properties = { destination: str("bay") };
  onCollisionEnter({ entity }) {
    if (entity.tags.includes("player")) this.game.switchScene(this.destination);
  }
}
