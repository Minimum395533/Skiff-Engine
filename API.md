# Skiff API 0.2 · JavaScript authoring

The code targets the supplied 0.2.0 reference. Import Game, Node, ScriptNode and Input from engine/game.js. Use mount or render from engine/view.js. The module files are the supported authoring surface. Project content is independent of the bundled preview. This is the first release. Schema 1 is supported. Future incompatible changes require an explicit version bump and conversion notes. Unknown schema versions throw.

For a guided start, [build your first game](beginners.md). For short, runnable examples, open the [function cookbook](beginners.md#function-cookbook).

## Make a game

Copy blank/ to a sibling folder and edit main.js. Its blank() function shows the minimum project. For a playable example open second/main.js. Each new Game owns its own assets, input snapshots, event queue, clock and session vars. Supply fresh project registries or treat shared definitions as immutable. Runtime state is separate.

- Constructor options are width 800, height 450, hz 60, gravity {x:0,y:1200}, actions, contexts, scripts, prefabs and scenes. Supply these before starting. Coordinates use logical pixels, right and down positive, seconds, clockwise degrees, unit scale, and normalized opacity. HTML presentation preserves aspect ratio through CSS.
- Call g.load(id,data) to stage an inactive scene. Omit data to use g.scenes[id]. g.switchScene(id) loads if needed and activates. g.unload(id) drops staged data. Switching disposes the old scene. g.end() tears down the session. g.scene, g.root and g.nodes expose the active scene, root and a fresh preorder array of live node references. g.scene.get(authoredId), g.findById(runtimeId) and g.findByTag(tag) query nodes. Authored IDs are local to their definition. Use getComponent inside prefab instances.
- mount(g,canvas) drives simulation and rendering and returns a teardown function. Use a focusable canvas with tabindex 0. Omit studio.js for production. For tooling copy index.html and its CSS and call studio(g) instead of mount. The help text and example binding captions in the page correspond to Glass Harbor. The tree, overlays, inputs and inspector use the running scene. For headless runs call g.frame(realSeconds), or g.step() for exactly one tick even when paused. g.pause(), g.resume(), g.scale, g.paused, g.time, g.dt, g.dropped, g.ms and browser g.fps control or describe timing. At most eight ticks run per frame. The fractional remainder is retained.
- g.create(type,name,props,scriptName) returns a detached node. Attach with parent.addChild(node), move via node.reparent(newParent), remove with node.destroy(). node.parent, children, name, type, id, tags, enabled, active, dead, scene and vars are available. Treat identity, hierarchy arrays, active, dead and computed state as read-only. node.walk() includes self. getComponent(typeOrName) returns the node itself for its own type or the first matching direct child. Physical entities use PhysicsBody2D as their root. Static shapes need a static body.
- Node2D and other spatial nodes use x, y, rotation, sx, sy. node.world returns a new position, setPosition(x,y) accepts world coordinates, toWorld(point) and toLocal(point) convert coordinates. Parent transforms compose. Physics rejects rotated or scaled collider hierarchies and nested bodies. Nonphysical transform inversion needs nonzero scale. Reparent preserves local values.

## Write and attach a behavior

The following extract is executed in tests/workflow.js. It adds a per-instance counter to the demo player, handles an owned timer and queries the world. Call example(g) after activating bay. The timer must be a sibling named clock.

```js
export class Counter extends ScriptNode {
  static properties = { amount: { type: "integer", default: 1, min: 1 } };
  onCreate() {
    this.hits = 0;
    this.entity.getComponent("clock").on(
      "timeout",
      () => {
        this.hits += this.amount;
      },
      this,
    );
  }
}
export function example(g) {
  let p = g.scene.get("player");
  g.scripts = { ...g.scripts, Counter };
  let counter = p.addChild(
    g.create("ScriptNode", "count", { amount: 2 }, "Counter"),
  );
  let ray = g.physics.raycast(p.world, { x: 0, y: 1 }, 500, {
    exclude: [p.id],
  });
  let pickups = g.physics
    .overlapRect({ x: 0, y: 0, w: 1120, h: 450 }, { triggers: true })
    .filter((hit) => hit.collider.kind === "trigger");
  return { counter, ray, pickups };
}
```

Import ScriptNode in the module as shown in demo/scripts.js. Register the class once per project and reference it by its registry name. The optional last argument to on is the subscription owner. Always pass this when subscribing to a different node.

### Order and scope

The engine resolves references before creation. Hooks run as onCreate, onEnable, onFixedUpdate(dt), collision and grounded hooks, onUpdate(renderDt), onDisable and onDestroy as applicable. Scripts are children of the entity. Use this.entity, parent, scene, game, physics and input. Instance fields last for the script lifetime. entity.vars shares keyed data among siblings, scene.vars aliases the scene root variables, and game.vars lasts for the session. Use JSON-compatible data for editable variables. Node references are live. Check dead before retaining one beyond scene changes.

Each step commits queued mutations, samples inputs, advances timers and their events, runs scripts by ascending priority then tree order, advances followers and kinematics, resolves dynamics, publishes contacts, advances clips and cameras, dispatches queued events and commits edits. Direct value writes are immediate between ticks or in the current hook. Later writes win. Structural changes defer during traversal. Use g.defer(fn) for grouped edits at a boundary. Avoid simulation writes in render updates. Disabling an ancestor disables its subtree. Unhandled script errors log the owner, behavior and stack, disable the failing node and leave the runtime inspectable. Use g.log(message,node) for the console.

Declare static properties with type and default, optional label, description, min, max, step, choices. Supported types are number, integer, boolean, string, vector2, enum, node and asset. A node property can be supplied by a serialized ref. Assets use registered IDs. Set through node.edit(name,value) or an exposed property. Invalid typed edits throw. Use new objects when changing vectors. Do not mutate their members to bypass validation. Inspector edits preserve instance state. Script-local primitive fields are visible read-only. Use exposed settings or vars for editable state.

Use this.lock(name) and this.unlock(name). A lock is cooperative. Check this.entity.locks.has(name) before writing. Only the owning script can unlock, and disable or destruction releases ownership. source.on(name,fn,owner) returns an unsubscribe function. source.emit(name,data) queues FIFO delivery to fn(data,source) in registration order. Nested emissions append. Removing a subscription suppresses pending callbacks. Timers use duration, repeat, running, remaining, start(seconds), stop() and reset(). Reset reloads the countdown without changing running. Zero duration fires at most once per tick. Subscribe to timeout.

## Data, shared actors and transfers

Both scene and prefab data use one root and flat nodes. Each record has a unique string id, type or prefab, optional parent, name, props, script and overrides. Root parent is absent or null. Parent order is unrestricted. Props use plain JSON. Reference another node in the same scope with {"ref":"id"}. Missing parents, missing resources, cycles, incompatible transforms, invalid types, unknown props and duplicate IDs produce errors. Use the following placement in a project configured as in demo/project.js.

```json
{"schemaVersion":1,"nodes":[
  {"id":"root","type":"Node"},
  {"id":"player","parent":"root","prefab":"player",
   "props":{"x":72,"y":354,"key":"pilot"},
   "overrides":{"Move":{"runSpeed":280},"Dash":{"dashSpeed":520}}},
  {"id":"camera","type":"Camera2D","parent":"root","props":{"target":{"ref":"player"}}}
]}
```

- g.instantiate(definitionId,overrides,parent=g.root) creates fresh instances. Override keys refer to authored node IDs within the prefab. Root placement props apply last. All placements share scripts and asset IDs. Each instance owns vars, settings and internal references. Edit the registered source then reload to propagate changes. Use JSON.stringify(g.prefabs.player) to save a definition. g.scene.save() returns the authored scene JSON. Parse it and pass to g.load. Temporary runtime changes are excluded. Inspector exports are selected property fragments, not entire scenes.
- Place a persistent actor directly below the scene root. Supply a unique key or use actor.setPersistent("pilot"). Pass an empty string to opt out. One matching destination placement is allowed. Its x/y position applies, with the existing actor retaining its other state. If absent the runtime preserves world position. Explicit g.switchScene("dusk",{pilot:{x:80,y:354,vx:0,vy:0}}) takes priority. Supply both velocity components or neither. A spawn value may instead be a destination node ID. Identity, timers, owned subscriptions, locks and animation state travel with the subtree. Refresh scene-dependent references in onSceneExit(oldScene) and onSceneEnter(newScene). Destroying the actor releases the key. Transfers do not serialize gameplay state to disk.
- Use a separate placement record in each scene to get a local lookup name there. The live instance may transfer without a placement and remains discoverable by runtime ID or tag. Only the active tree runs. g.load caches an inactive tree. Destruction makes stale references report dead. A failed validation leaves the current scene intact.

## Controls and movement

Read this.input[actionName] in fixed updates. Button snapshots give pressed, held, released and duration. Axis returns a number. Vector2 gives x, y, magnitude and normalized. Values last one tick. Opposites cancel, diagonals clamp and radial deadzone defaults to 0.15. The strongest binding wins ties by first appearance. Button bindings combine with OR. Multiple actions may deliberately share a physical control.

Use demo/project.js actions as a working map. Button bindings have control set to a KeyboardEvent.code such as KeyD, Space or ShiftLeft, Mouse0 for the primary pointer or Pad0 through the browser button indices. Vector bindings use left, right, up, down or x and y set to Axis0 and Axis1, plus optional deadzone. Axis uses left/right or x. g.inputs.main.pointer is a viewport position. Contexts map names to controller indices. Attach an InputController with a context property. Keyboard bindings can be different per context and use the same keyboard. For a second context, pass contexts with main 0 and alt 1 and set the second controls node to alt.

Inspect i.actions, call i.bind(name,array), i.reset(), i.save() for JSON and i.load(profile) on a context. Focus loss, disconnect and remapping clear stale input. UI input pauses while a dialog is open. The debugger briefly labels recent edges so a one-tick press can be seen. Controller support depends on browser Gamepad availability and focus. Prefer localhost for device testing.

Move uses action, runSpeed, groundAccel, groundDecel, airAccel and airDecel. Jump uses action and positive jumpSpeed. Dash uses action, directionAction and dashSpeed. Change these by override or inspector. Replace a behavior by disabling or destroying its child and attaching another ScriptNode. The game defines facing, dash count and poses.

## Bodies and contacts

Use mode static, kinematic or dynamic. vx/vy, ax/ay and forces use world axes. setVelocity, addVelocity, applyForce and applyImpulse take x,y numbers. Force lasts one step. Impulse divides by mass immediately. gravity overrides project gravity. gravityScale defaults to 1, mass to 1, groundFriction, airFriction and restitution to 0, maxVx and maxVy to effectively unlimited. Integration adds acceleration, scaled gravity and force per mass, decelerates toward zero, clamps, sweeps and clears force. physicsEnabled toggles processing. setPosition teleports. Use velocity for swept travel.

Collider2D offsets x/y use the top-left corner and w/h dimensions. kind is solid, oneWay (upward face) or trigger. Trigger2D starts as trigger. Signed 32-bit layer and mask default to 1 and -1. Both masks must consent. Add a platform collider runtime ID to body.ignore for drop-through and delete it after clearing the surface. grounded, touchingWallLeft, touchingWallRight and touchingCeiling are derived. Script hooks onCollisionEnter/Stay/Exit receive self, other, otherId, entity, normal and type. A trigger reports type trigger. Normals point toward self. onLand receives the aggregate floor contact. onLeaveGround has no argument.

Solid movement uses swept AABB with up to three sliding passes. Dynamics resolve sequentially in tree order against current positions with no mass exchange. Stable equal hits use collider order. A small overlap at spawn uses the shallowest escape axis, vertical first, for up to eight corrections. Avoid impossible spawns inside sealed spaces. Use ordinary finite pixel coordinates and velocities. The tested high-speed case is 12,000 px/s at 60 Hz against 1 px. Contact tolerance is 1e-7 px. Broad-phase pair publication sorts swept horizontal extents. Rider displacement is restricted by terrain. A lift stops when blocked and emits blocked with the normal. Set inherit true to inherit platform velocity on an upward departure. Leave false for ordinary platformer separation.

Queries on g.physics accept an optional final filter with mask, exclude (body runtime ID array), triggers (default false) and oneWay (default true, treated as full rectangles). overlapRect({x,y,w,h}) and overlapPoint({x,y}) return arrays. raycastAll(origin,direction,maxDistance) and sweepRect(rect,displacement) return stable nearest-first results. raycast returns the first or undefined. Results include collider, entity and box. Sweeps also provide distance, normal, t and point (moving origin at impact). Raycast2D.cast() uses its world origin, direction, distance and filter. See the executable example above.

## Presentation, paths and resources

- g.assets.add(id,data) registers a shared immutable-by-convention resource. Await g.assets.load(id,url,type) with image, audio, script or JSON data before loading dependent scenes. Browser URLs resolve against the page. get(id), status(id), release(id) retrieve, inspect or evict. Only release unused assets. Missing required assets throw. Optional placeholders must be supplied by the game.
- Sprite2D uses asset, optional sheet [sx,sy,sw,sh], w/h, x/y, visible, flipX, flipY, opacity and z. Equal layers draw in tree order. AnimatedSprite2D adds clips (resource ID), states (state-to-clip object), state and transitions. A clip contains fps or positive duration on each frame, loop and frames. Frame properties include sheet, asset, w, h, marker. play(name,restart), pause, resume, stop, seek(seconds), seekFrame(index), setState(name), speed, loop, clip, frame, running and elapsed control or report playback. Listen for marker, complete, enter and exit. First matching transition wins using optional from, parent vars field, equals and to. See Pose in demo/scripts.js and the motion asset in demo/project.js.
- Set g.camera to an active Camera2D or allow the first active camera. No camera uses a top-left origin. target, zoom, smoothing (exponential rate, zero snaps), bounds {x,y,w,h}, toScreen and fromScreen control following and conversions. See the camera record in demo/project.js.
- Tilemap2D uses rectangular cells, cellW/H, tiles keyed by cell ID and z. Each tile entry can include asset, sheet, kind, layer and mask. Zero is empty by convention. Use point(column,row), cell(worldPoint), get(column,row), set(column,row,id). Writes commit at a structural boundary. A negative map offset works. Generated static tile bodies are managed by the map.
- Path2D has points with x,y and optional wait and label. Set absolute true for world space. PathFollower2D belongs to a Node2D or kinematic body. Set path by ref, running true, speed in px/s and mode once, loop or pingpong. A loop includes the closing line. Use follow(path), start(index), pause(), resume(), stop(), reverse(), seek(distance) or seekProgress(fraction). Read index, sign, distance, progress, wait and running. The follower owns position. Use seek for explicit relocation and avoid competing script writes. Blockage limits actual progress. Subscribe to waypoint, waitStart, waitEnd, loop and complete. The route and ferry records in demo/project.js implement a moving lift.
- AudioPlayer takes an audio asset, loop, volume 0–1 and channel effects or music. Use play(), pause(), resume(), stop() and playing. Channel volume lives at g.assets.channels.effects and music. Browser playback may need a click. Rejections are reported to g.logs. Audio state is separate from the fixed simulation clock.
