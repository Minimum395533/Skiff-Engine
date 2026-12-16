# Your first game in Skiff

You’ll make a mint square that can run, jump and collect a gold square. Then you’ll give it the same dash behavior as the pilot in Glass Harbor.

**Choose your starting point**

- [Play a game and change one number](#1-try-one-change-without-writing-code)
- [Make a game from a blank page](#2-build-a-room)
- [Add dash without copying its code](#4-borrow-the-dash)
- [Look up a function by example](#function-cookbook)
- [Find a problem](#when-something-goes-wrong)

The [API guide](API.md) gives the precise rules. Keep it open in a second tab. You can ignore most of it on your first pass.

## 1. Try one change without writing code

Download the repository with **Code → Download ZIP** and extract it. For a quick look, open [Skiff.html](Skiff.html) from the extracted folder in a desktop browser. Use a keyboard for this lesson.

![Glass Harbor with the scene tree on the left, the running game in the middle and the inspector on the right](tests/studio.png)

1. Click the game and press Space. Notice how high the pilot jumps.
2. On the left, find **hero** and select **Jump** underneath it. On the right, change **jumpSpeed** from 470 to 620. Press Enter.
3. Wait until the pilot lands. Jump again. You should clear more height.
4. Turn on **Physics** to see the rectangle that touches the ground. Pause and use **Step** to see one small change at a time.
5. Reload the page. The jump returns to 470. The inspector lets you experiment. To keep a value, put it in the project source. **Export configuration** saves a JSON fragment you can refer to while editing.

A **scene** is a room in your game. A **node** is one item in the list on the left. Nodes can contain other nodes. We call those children. The hero is a **body** that moves. One child draws the picture, a **collider** tells Skiff what can touch it, and a **script** tells it what to do. The picture and the collider can have different sizes.

See [how nodes fit together](API.md#make-a-game) and [what movement settings do](API.md#controls-and-movement).

## 2. Build a room

Install Python 3 if you do not already have it. Use a plain-text code editor. In the extracted folder containing README.md, duplicate the entire **blank** folder and name the copy **lesson**. Keep it beside **engine** and **demo**. Open a terminal in the folder containing README.md and run this command.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

If needed, use `py` on Windows or `python3` on macOS or Linux in place of `python`. Leave that terminal open. Visit [your lesson](http://127.0.0.1:8000/lesson/). A dark empty rectangle means the blank project works. Stop the server with Ctrl+C when finished.

Open **lesson/main.js**, replace its contents with the following, then save and refresh the lesson tab. Leave the original blank folder alone.

```js
import { Game } from "../engine/game.js";
import { mount } from "../engine/view.js";
import { Move, Jump, Collect } from "../demo/scripts.js";

const g = new Game({
  scripts: { Move, Jump, Collect },
  actions: {
    move: { type: "vector2", bindings: [
      { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" }
    ] },
    jump: { type: "button", bindings: [{ control: "Space" }] },
    dash: { type: "button", bindings: [{ control: "ShiftLeft" }] }
  }
});

// Make three tiny pictures. Skiff stretches each to the size we choose.
function paint(name, color) {
  const image = document.createElement("canvas");
  image.width = image.height = 1;
  const brush = image.getContext("2d");
  brush.fillStyle = color;
  brush.fillRect(0, 0, 1, 1);
  g.assets.add(name, image);
}
paint("mint", "#83e7cb");
paint("stone", "#69769c");
paint("gold", "#ffc258");

g.load("room", {
  schemaVersion: 1,
  nodes: [{ id: "root", type: "Node" }]
});
g.switchScene("room");

// Make a body, give it a shape and draw a picture over the shape.
function box(name, x, y, w, h, asset, mode, kind) {
  const body = g.root.addChild(g.create("PhysicsBody2D", name, { x, y, mode }));
  body.addChild(g.create("Collider2D", "shape", { w, h, kind }));
  body.addChild(g.create("Sprite2D", "picture", { asset, w, h }));
  return body;
}
box("floor", 0, 390, 800, 60, "stone", "static", "solid");
box("left wall", 0, 0, 8, 390, "stone", "static", "solid");
box("right wall", 792, 0, 8, 390, "stone", "static", "solid");
const player = box("player", 60, 300, 32, 32, "mint", "dynamic", "solid");
player.tags = ["player"];
player.vars = { facing: 1, shards: 0 };
player.addChild(g.create("ScriptNode", "Move", { runSpeed: 180 }, "Move"));
player.addChild(g.create("ScriptNode", "Jump", { jumpSpeed: 470 }, "Jump"));

const prize = box("prize", 340, 305, 20, 20, "gold", "static", "trigger");
prize.addChild(g.create("ScriptNode", "Collect", {}, "Collect"));

mount(g, document.querySelector("canvas"));
```

**Try it.** The mint square falls and stops on the floor. Hold D. Press Space when you are roughly halfway to the prize. The gold square should disappear when you touch it. Walk left with A. Refresh to play again. The sentence above the canvas belongs to the copied HTML page. You can replace it in lesson/index.html.

## 3. Read the game you just made

Read `box("player", 60, 300, 32, 32, "mint", "dynamic", "solid")` aloud. Make a player 60 pixels from the left and 300 down from the top. Give it a width and height of 32. Paint it mint. Let gravity move it and let it stand on other solid things.

| If you want to… | Change this | What to watch |
| --- | --- | --- |
| Move the prize right | Its x value from 340 to 500 | You travel farther before jumping. |
| Put the prize higher | Its y value from 305 to 280 | Smaller y goes up. |
| Make running faster | runSpeed from 180 to 300 | You travel more pixels each second. |
| Walk through the prize | Leave its kind as trigger | Skiff reports the touch without stopping you. |
| Jump using J | Space to KeyJ in the jump binding | The Jump script stays the same. |

Change one thing at a time. Save, refresh, and compare. See [controls](API.md#controls-and-movement) and [collision rules](API.md#bodies-and-contacts).

A few JavaScript words explain most of this file.

- `const player = …` gives a value a name. You can still change the player's settings.
- A dot means “look inside.” `player.vars.shards` is the number of prizes this player collected.
- A **function** is a named set of instructions. Parentheses supply its inputs. `return body` gives the caller the object it made.
- Braces group settings or instructions. Square brackets put items in a list. Quotation marks mean literal text. Capital letters matter.
- `import` brings in something another file provides. The two dots in `../engine/game.js` mean “go up one folder.”
- In `g.create("ScriptNode", "Jump", { jumpSpeed: 470 }, "Jump")` the second argument is the displayed name. The last argument selects the registered class. You could call the node “Spring” and still run Jump.

## 4. Borrow the dash

In lesson/main.js, add `Dash` after `Collect` in **both** the import and the scripts list. Then insert this line just before mount.

```js
player.addChild(g.create("ScriptNode", "Dash", { priority: 2, dashSpeed: 550 }, "Dash"));
```

Refresh, jump, hold D and tap left Shift. Try again before landing. You get one boost until you land. W aims up. With no direction held, the script uses the way you last faced. A sideways dash replaces upward speed, so wait until you are high enough. The dash action was already bound in the lesson. Adding the script gave that action a consequence.

Open [the actual Dash class](demo/scripts.js) next to [the behavior guide](API.md#write-and-attach-a-behavior). The engine calls onCreate once, onFixedUpdate every physics tick, and onLand when support begins. The default is 60 ticks per second. A tick lasts `dt` seconds. A velocity is already expressed per second. Multiply by dt when calculating a distance yourself.

## 5. Write a behavior yourself

Add `ScriptNode` beside `Game` in the first import. Insert the following before mount. You can keep Dash.

```js
class CountLandings extends ScriptNode {
  onCreate() {
    this.count = 0;
  }
  onLand() {
    this.count += 1;
    document.querySelector("p").textContent = "Landings so far: " + this.count;
  }
}
g.scripts.CountLandings = CountLandings;
player.addChild(g.create("ScriptNode", "Landing counter", {}, "CountLandings"));
```

The first fall counts as landing 1. Standing still leaves the count alone. Jump and land to reach 2. Here `this` means this particular counter. If you put a second counter on another actor it gets its own number. Both would write to the same paragraph, so give each its own display if you try that.

## Function cookbook

Use this section like a dictionary. These are **separate experiments**. For each experiment, start a fresh copy of the setup below in lesson/main.js, append just the example you want, and refresh. Open the browser’s developer tools and choose **Console** to see printed results. The setup loads Glass Harbor without starting its automatic clock. Most experiments print results without drawing. To see the final frame, append `render(g, canvas)` while the game is still active.

```js
import { Game, ScriptNode, Input } from "../engine/game.js";
import { render, mount } from "../engine/view.js";
import { project } from "../demo/project.js";
import { art } from "../demo/art.js";

const g = project();
art(g.assets);
g.switchScene("bay");
g.step();
const canvas = document.querySelector("canvas");
canvas.width = g.width;
canvas.height = g.height;
const p = g.scene.get("player");
const shape = p.getComponent("hull");
const clock = p.getComponent("clock");
const anim = p.getComponent("pose");
const camera = g.scene.get("camera");
const ferry = g.scene.get("ferry");
const input = g.inputs.main;
const world = g.physics;
```

### Clock, display and messages

[API · Starting and stopping](API.md#make-a-game)

```js
g.pause();
const before = g.time;
g.frame(0.5);                    // Paused. No game time passes.
console.log(g.time === before);  // true
g.step();                        // Exactly one physics tick, even while paused.
g.resume();
g.frame(1 / 60);                 // Supply a frame duration in seconds.
g.log("Ready", p);               // Add a message with the player's name.
g.error(p, new Error("Practice warning")); // Deliberate diagnostic.
console.log(g.logs);
render(g, canvas, { physics: true, paths: true });
```

```js
const stop = mount(g, canvas);   // Start the browser loop.
setTimeout(() => stop(), 3000);  // Disconnect listeners and end after 3 seconds.
```

To use **studio(g)** instead, use the full page in [index.html](index.html). The inspector needs its controls. Here is the alternative entry point for **demo/main.js**, replacing the entire file for this experiment. Do not add the cookbook setup or call mount a second time.

```js
import { project } from "./project.js";
import { art } from "./art.js";
import { studio } from "../engine/studio.js";
const g = project();
art(g.assets);
g.switchScene("bay");
studio(g);
```

### Create, find, move and remove nodes

[API · Scene tree](API.md#make-a-game)

```js
const group = g.root.addChild(g.create("Node2D", "Group", { x: 50 }));
const flag = group.addChild(g.create("Node2D", "Flag", { x: 10 }));
console.log(flag.world);                    // { x: 60, y: 0 }
console.log(group.toWorld({ x: 10, y: 0 })); // Same point in the room.
console.log(group.toLocal(flag.world));      // { x: 10, y: 0 }
flag.setPosition(80, 20);                  // World position. Local x becomes 30.
console.log(group.walk().map(n => n.name)); // Group and Flag.
console.log(g.findById(flag.id) === flag);  // true
console.log(g.findByTag("player")[0] === p);
console.log(p.getComponent("Jump").jumpSpeed);
p.getComponent("Jump").edit("jumpSpeed", 530);
flag.reparent(g.root);                     // Keeps local coordinates.
group.destroy();                           // Flag survives outside the group.
console.log(flag.active);
```

### Save a scene, reuse an actor and keep a player

A **prefab** is a reusable recipe. Two prizes made from one recipe can disappear independently. A **persistent** actor is the same live object in another room. See [API · Save and transfer](API.md#data-shared-actors-and-transfers).

```js
const copy = new Game();
copy.load("tiny", { schemaVersion: 1, nodes: [{ id: "root", type: "Node" }] });
copy.switchScene("tiny");
copy.end();                                // Finish this separate game.

const json = g.scene.save();                // Original authored data.
const staged = g.load("preview", JSON.parse(json));
console.log(staged.get("player").active);   // false until activation
g.unload("preview");                       // Discard the staged copy.
const prize = g.instantiate("shard", { gem: { x: 450, y: 340 } });
console.log(prize.id, prize.definition);
p.vars.shards = 7;
p.setPersistent("pilot");                  // The demo already uses this key.
g.switchScene("dusk", { pilot: { x: 120, y: 354, vx: 0, vy: 0 } });
console.log(g.scene.get("player") === p, p.vars.shards); // true, 7
p.setPersistent("");                       // Allow disposal on the next switch.
```

### Actions, keys and controllers

[API · Bindings and input values](API.md#controls-and-movement)

```js
const old = input.save();
input.bind("dash", [{ control: "KeyX" }, { control: "Pad5" }]);
input.key("KeyX", true);       // Simulate a key down for testing.
g.step();
console.log(input.values.dash.pressed); // true
input.key("KeyX", false);
g.step();
console.log(input.values.dash.released); // true
input.clear();                // Forget held controls.
input.load(old);              // Restore the saved JSON.
input.reset();                // Return to project defaults.
```

For a separate input experiment, use an isolated context. The running engine normally polls and samples for you. Sampling again consumes edges.

```js
const pad = new Input(g.inputs.main.actions, 1);
pad.poll({ axes: [0.575, 0], buttons: [] });
pad.sample(1 / 60);
console.log(pad.values.move.x); // About 0.5 after the deadzone.
pad.key("Space", true);
console.log(pad.down(pad.actions.jump)); // true
pad.poll(null);                // Simulate disconnect.
```

### Movement, forces and collision questions

[API · Bodies and contacts](API.md#bodies-and-contacts)

```js
p.setPosition(100, 100); // Teleport without crossing intervening objects.
p.setVelocity(120, 0);   // Replace horizontal and vertical speed.
p.addVelocity(20, -50);  // Add to both components.
p.mass = 2;
p.applyImpulse(100, 0);  // Immediate extra 50 px/s horizontally.
console.log(p.vx);       // 190
p.applyForce(0, -2400);  // For this mass, cancel gravity for one step.
g.step();
console.log(p.vy);       // Still -50. Move may change horizontal speed.
```

```js
const start = p.world;
const down = { x: 0, y: 1 };
const filter = { exclude: [p.id], triggers: false };
console.log(world.raycast(start, down, 500, filter)?.distance); // 36
console.log(world.raycastAll(start, down, 500, filter).map(hit => hit.entity.name));
console.log(world.overlapPoint({ x: 80, y: 400 }).length); // Floor.
const area = { x: 0, y: 0, w: 1120, h: 450 };
const hits = world.overlapRect(area, { triggers: true });
console.log(hits.filter(hit => hit.collider.kind === "trigger").length); // 3
const box = { ...start, w: shape.w, h: shape.h };
console.log(world.sweepRect(box, { x: 0, y: 50 }, filter)[0]?.distance); // 0 at rest.
const ray = p.addChild(g.create("Raycast2D", "Down", { direction: down, distance: 500, filter }));
console.log(ray.cast()?.entity.name); // quay
const ledge = g.scene.get("ledgeBox");
p.ignore.add(ledge.id);   // Allow crossing this one-way collider.
p.ignore.delete(ledge.id); // Restore once clear.
```

### Timers, custom events and control locks

[API · Order and scope](API.md#order-and-scope)

```js
const off = clock.on("timeout", () => g.log("Time is up!", p), p);
clock.repeat = false;
clock.start(0.1);
for (let tick = 0; tick < 6; tick++) g.step();
console.log(g.logs[0]); // Time is up!
clock.reset();          // Reload the last duration.
clock.stop();           // Stop counting.
off();                  // Remove this listener.

const unsubscribe = p.on("coins", (amount, source) => {
  source.vars.shards += amount;
});
p.emit("coins", 2);     // Queued until the engine delivers events.
g.step();
console.log(p.vars.shards); // 2
unsubscribe();
g.defer(() => p.edit("groundFriction", 30)); // Safe now or at the next boundary.

const dash = p.getComponent("Dash");
console.log(dash.lock("movement")); // true. Move checks this lock.
console.log(p.getComponent("Move").unlock("movement")); // false. Wrong owner.
dash.unlock("movement");
```

### All behavior callbacks

A **callback** is a function Skiff calls for you. Attach this logger, then read the browser console. See [behavior order](API.md#order-and-scope), [contacts](API.md#bodies-and-contacts) and [transfers](API.md#data-shared-actors-and-transfers).

```js
class Watch extends ScriptNode {
  onCreate() { this.ticks = 0; }
  onEnable() { console.log("Listening"); }
  onFixedUpdate(dt) { this.ticks++; }
  onUpdate(dt) { console.log("Rendered frame", dt); }
  onCollisionEnter(hit) { console.log("Touched", hit.entity.name, hit.type); }
  onCollisionStay(hit) { console.log("Still touching", hit.otherId); }
  onCollisionExit(hit) { console.log("Separated from", hit.otherId); }
  onLand(hit) { console.log("Supported by", hit.entity.name); }
  onLeaveGround() { console.log("Airborne"); }
  onSceneExit(oldRoom) { console.log("Leaving", oldRoom.id); }
  onSceneEnter(newRoom) { console.log("Arrived", newRoom.id); }
  onDisable() { console.log("Stopped listening"); }
  onDestroy() { console.log("Finished after", this.ticks, "ticks"); }
}
g.scripts.Watch = Watch;
const watch = p.addChild(g.create("ScriptNode", "Watch", {}, "Watch"));
g.frame(g.dt);
p.setVelocity(0, -120);
for (let k = 0; k < 20; k++) g.step();
g.switchScene("dusk");
g.step();
watch.enabled = false;
g.step();
watch.enabled = true;
g.step();
watch.destroy();
```

### Pictures, clips and cameras

A clip is a sequence of pictures. A state is the name your game uses to choose a clip. See [API · Presentation](API.md#presentation-paths-and-resources).

```js
p.getComponent("Pose").enabled = false; // Stop the demo picking a state for us.
anim.setState("run");
anim.play("run", true); // Restart explicitly.
anim.pause();
anim.seekFrame(1);      // The second picture. Counting begins at zero.
console.log(anim.frame, anim.current);
anim.seek(0.05);        // Move to 0.05 seconds into the clip.
anim.speed = 0.5;
anim.resume();
g.step();
render(g, canvas);
anim.stop();            // Return to the first picture.
const screen = camera.toScreen(p.world);
console.log(screen, camera.fromScreen(screen)); // Back to the player's world point.
```

### Moving platforms and tile grids

[API · Paths and maps](API.md#presentation-paths-and-resources)

```js
ferry.follow(g.scene.get("route")); // Attach a route and start it.
ferry.start(0);                     // Restart at waypoint zero.
ferry.pause();
ferry.seek(20);                     // 20 pixels along the path.
ferry.seekProgress(0.5);            // Halfway, regardless of length.
console.log(ferry.progress, ferry.total, ferry.route, ferry.lengths);
ferry.reverse();
ferry.resume();
g.step();
console.log(ferry.distance);        // Now moving back.
ferry.stop();                       // Return to the start.
```

```js
g.load("tiles", { schemaVersion: 1, nodes: [
  { id: "root", type: "Node" },
  { id: "map", type: "Tilemap2D", parent: "root", props: {
    x: 32, y: 32, cellW: 32, cellH: 32,
    cells: [[0, 0], [1, 0]],
    tiles: { 1: { kind: "solid", asset: "block" } }
  } }
] });
p.setPersistent(""); // Keep this experiment empty except for the map.
g.switchScene("tiles");
const map = g.scene.get("map");
map.set(1, 0, 1);                 // Column 1, row 0, tile type 1.
console.log(map.get(1, 0));        // 1
const corner = map.point(1, 0);   // World position (64, 32).
console.log(map.cell(corner));     // Column 1, row 0.
map.set(0, 1, 0);                 // Remove the other tile.
render(g, canvas);
```

### Loading and playing sounds

[API · Assets and audio](API.md#presentation-paths-and-resources). The first example reuses the included screenshot. The second lets you choose a short audio file from your computer. It stays in your browser.

```js
const assets = g.assets;
assets.add("settings", { lives: 3 });
console.log(assets.get("settings").lives);
assets.release("settings");
console.log(assets.status("settings")); // missing
await assets.load("photo", "../tests/studio.png", "image");
console.log(assets.status("photo")); // ready
```

```js
const picker = document.createElement("input");
picker.type = "file";
picker.accept = "audio/*";
document.body.prepend(picker);
picker.onchange = async () => {
  const file = picker.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  await g.assets.load("bell", url, "audio");
  const bell = g.root.addChild(g.create("AudioPlayer", "Bell", { asset: "bell" }));
  bell.volume = 0.4;
  const controls = {
    Play: () => bell.play(),
    Pause: () => bell.pause(),
    Resume: () => bell.resume(),
    Stop: () => bell.stop()
  };
  for (const [label, act] of Object.entries(controls)) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = async () => { await act(); console.log(bell.playing); };
    document.body.append(button);
  }
  picker.remove();
  window.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true });
};
```

### When something goes wrong

| Symptom | First check |
| --- | --- |
| Empty page or a module error | Use the localhost lesson link. Check that lesson and engine are siblings. Open the console and fix the first error first. |
| My changes disappeared | Save lesson/main.js and reload the lesson tab. The standalone HTML contains a separate copy of the demo. |
| The player falls through the floor | Both objects need colliders, the floor must be solid, and their masks must agree. See [collision rules](API.md#bodies-and-contacts). |
| The player does not move | Click the canvas, check the action name and check that Move was imported, registered and attached. |
| A number immediately changes back | Another script may be writing it every tick. Pause, inspect the script, and change its exposed setting. |
| A script stopped | Read the debugger console. Skiff disables a failing behavior. Correct its source and reload. |

## Optional source-reading appendix

Stop here if you only want to make games. The [public API](API.md) is the supported way to build them. The examples below show where the remaining engine methods fit when reading the source. They deliberately call internal methods on disposable test objects. Do not put them in a live game loop. Start each with the cookbook setup.

### Construction, events and cleanup

```js
const { Node, check } = await import("../engine/node.js");
const { vector } = await import("../engine/input.js");
const { Assets } = await import("../engine/media.js");
const cache = new Assets();
cache.add("probe", vector(3, 4));
console.log(cache.get("probe").normalized); // (0.6, 0.8)
check(3, { type: "integer", min: 1 }, "lives");
const raw = new Node().init(g, "Node2D", "Raw", {});
raw.define("lives", { type: "integer", min: 1 }, 3);
const tree = g.build({ schemaVersion: 1, nodes: [{ id: "test", type: "Node" }] });
tree.attach(raw);
g.root.addChild(tree);
const remove = g.subscribe(raw, "ping", value => console.log(value), raw);
raw.emit("ping", 5);
g.flush(); // Delivers 5.
remove();
const behavior = p.getComponent("Dash");
behavior.call("onCreate");
p.notify("onLand", p.floor);
g.release(behavior);
g.commit();
g.dispose(tree);
```

### Engine-owned updates

```js
const { Physics, rect } = await import("../engine/physics.js");
const physics = new Physics(g);
physics.supportSnapshot();
physics.step(g.dt);  // Also prepares the collision list used by the next calls.
console.log(rect(shape), physics.query({ mask: 1 }).length);
console.log(physics.limit(p, 0, 10)); // How far could the player move down?
physics.shift(p, 1, 0);               // Direct shift, bypassing collision response.
physics.move(p, 1, 0);                // Resolve a small movement.
p.clearContacts();
clock.tick(g.dt);
camera.follow(g.dt);
anim.validate();
anim.animate(g.dt);
anim.advance(0.02, true);             // Advance silently.
ferry.advance(g.dt);
const grid = g.create("Tilemap2D", "Grid", { cells: [[0]] });
grid.prepare();
grid.write(0, 0, 0);
const sound = g.create("AudioPlayer", "Silent");
sound.sync();                          // No-op until a sound exists.
```

For working examples of every demo behavior, see [Move, Jump, Dash, Pose, Collect and Gate](demo/scripts.js) and [where each is attached](demo/project.js). See [the block language plan](blocks.md) for a proposed way to edit these same scripts visually.

### Recognizing private helpers in source files

These examples are for reading inside the linked modules. Their names are local to those files. You do not need to import them to make a game.

| Source | Example | Meaning |
| --- | --- | --- |
| [Transforms](engine/node.js) | `rot(point(1, 0), 90)` | Make a point and rotate it to approximately (0, 1). |
| [Input](engine/input.js) | `length(3, 4)` | The local name for Math.hypot returns 5. |
| [Physics](engine/physics.js) | `allowed(shape, g.scene.get("quayBox"))` | Check both masks and ignore lists. |
| [Physics](engine/physics.js) | `overlap(rect(shape), rect(shape))` | A rectangle overlaps itself. |
| [Physics](engine/physics.js) | `penetration(rect(shape), rect(g.scene.get("quayBox")))` | Get the smallest separation and its direction. |
| [Physics](engine/physics.js) | `sweep(rect(shape), rect(g.scene.get("quayBox")), 0, 5)` | Test five pixels downward without moving anything. |
| [Inspector](engine/studio.js) | `el($("logs"), "span", pretty(2.34567))` | Find the log, format a number and append text. |
| [Project](demo/project.js) | `button("Space", "Pad0")` | Describe a button with two bindings. |
| [Project](demo/project.js) | `data(node("root", "Node", {}, null))` | Build an empty scene record. |
| [Project](demo/project.js) | `actor("a", "shard", 50, 60)` | Place one shared recipe. |
| [Project](demo/project.js) | `sprite("gem", "gem", 32, 40)` | Give the gem a picture. |
| [Project](demo/project.js) | `behavior("hero", "Jump", 1)` | Attach a script record with priority 1. |
| [Project](demo/project.js) | `solid("step", 40, 80, 100, 24, "block")` | Describe a platform and its children. |
| [Project](demo/project.js) | `level(false)` and `level(true)` | Build Bay and Dusk respectively. |
| [Project](demo/project.js) | `clip([2, 3], 9)` | Alternate two frames at nine frames per second. |
| [Behavior settings](demo/scripts.js) | `num(470)` and `str("jump")` | Describe a nonnegative number and a text setting. |
| [Blank project](blank/main.js) | `const empty = blank()` | Create the smallest running scene. |
| [Catch](second/main.js) | `const game = second()` | Build the independent Catch project. |
| [Inspector callbacks](engine/studio.js) | `guard(() => inspect(g.root))` and `refresh()` | Select the root with error reporting. Each field has its own refresh function. |
| [Binding dialog](engine/studio.js) | `profile()`, `bind("KeyX")`, `save()` | Draw the choices, capture X for the action being listened to, and store the profile. |
| [Drawing](engine/view.js) | `draw("gem", null, 10, 20, 32, 40)` and `line({x:0,y:0}, {x:30,y:0}, "white")` | Paint a gem and a debug line. |
| [Browser loop](engine/view.js) | `listen(window, "blur", clear)`, `focused()`, `requestAnimationFrame(frame)` | Clear input on focus loss, check focus and schedule the next frame. |
| [Art](demo/art.js) | `paint("dot", 8, 8, (box, poly) => { box(0, 0, 8, 8, "red"); poly("white", [0,0], [4,4], [0,8]); })` | Draw a square and a triangle into a reusable image. |
