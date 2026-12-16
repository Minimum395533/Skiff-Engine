# Reusable 2D Platformer Engine — Specification

**Version:** 0.2.0 (proposed baseline)  
**Status:** Implementation-ready draft  
**Scope:** A reusable, node-based, scriptable 2D platformer engine and its development tools  
**Implementation language:** Unrestricted

## 1. Purpose and success criteria

The engine provides the reusable systems needed to build multiple independent 2D games, especially platformers. Game authors should be able to implement movement, jumping, dashing, enemies, moving platforms, hazards, collectibles, and custom interactions by composing nodes, configuring properties, and writing short game scripts, without modifying engine internals.

A successful implementation allows an author to:

1. Create a scene containing a player, level geometry, and other entities.
2. Configure movement, collision, animation, input actions, and reusable behavior independently.
3. Attach a dash behavior to a player, read a rebindable action and direction vector, set velocity, and restore dash availability upon landing.
4. Reuse the same behavior with different settings on multiple instances.
5. Create and manipulate entities, paths, scenes, and components through a documented scripting interface.
6. Inspect and modify running game objects using an integrated debugger.
7. Save and reload scenes and prefabs and create a separate game without changing engine source.
8. Reference one shared actor definition in multiple scenes without copying its scripts, logic or art, and transfer the same persistent actor instance between scenes without losing its runtime state.

The engine is not a particular game. It must not impose a character, art style, level design, scoring system, progression system, or fixed movement feel.

## 2. Reading this specification

- **MUST / MUST NOT:** Mandatory for baseline conformance.
- **SHOULD:** Recommended; deviations must be documented.
- **MAY:** Optional.
- **API sketches:** Language-neutral semantic contracts written using JavaScript-like notation for readability. Names and behavior define the reference surface; adapters, idiomatic aliases, and implementation details may differ if the mapping is documented.
- **Defaults:** Proposed standardized defaults intended to make independent implementations comparable. Game authors may override them.
- **Baseline:** All mandatory requirements in this document, including the acceptance suite.
- **Extension:** Optional features listed separately and not required to claim baseline conformance.

No implementation language, graphics library, physics library, operating system, build tool, or file layout is prescribed. A native engine, browser engine, or engine built on another framework may qualify. Platform-specific limitations must be made explicit.

### 2.1 Scripting compatibility

The implementation language and the game-authoring language are separate choices.

The baseline requires a usable game scripting API covering the semantics in this specification. The reference authoring interface is JavaScript, reflecting the intended workflow. An implementation in another language MUST expose equivalent JavaScript behavior through a binding, interpreter, bridge, or generated scripting layer in order to qualify for the **JavaScript authoring profile**. A native-only or alternative-language implementation MAY satisfy the core engine contract but must identify itself as such rather than claim JavaScript compatibility.

Game authors MUST NOT need to edit or rebuild engine source to add a behavior. Reloading a project to apply script edits is acceptable. A native-only scripting profile MAY compile project scripts separately.

## 3. Architecture and boundaries

### REQ-ARCH-01 — System separation

The engine MUST separate the following responsibilities:

| System | Responsibility |
|---|---|
| Core | Lifecycle, simulation clock, update scheduling |
| Scene tree | Node graph, identity, transforms and hierarchy |
| Entity/component model | Physics bodies, colliders, scripts, animation and other capabilities |
| Input | Device-independent actions and bindings |
| Physics | Integration, gravity, movement and collision |
| Rendering | Sprites, viewport, layers and camera |
| Animation | Playback, states, transitions and events |
| Paths | Waypoints, sampling and following |
| Events | Built-in and custom notifications |
| Assets | Loading, caching and resource lifetime |
| Persistence | Scene/prefab data and configuration |
| Audio | Sound playback and per-channel volume |
| Debugging | Runtime inspection, modification and visualization |

Systems MAY share implementation infrastructure but MUST have documented public interfaces. Game code MUST use supported interfaces rather than undocumented engine internals.

### REQ-ARCH-02 — Game isolation

Engine source, game scripts, game assets, and scene data MUST be logically separated. Two independent projects must be able to use the same engine version without altering its behavior globally. A game may use plugins or overrides through documented extension points.

Suggested distribution layout (not mandatory):

```text
engine/
game/
  project.json
  scenes/
  prefabs/
  scripts/
  assets/
tests/
examples/
docs/
```

## 4. Simulation conventions

### REQ-TIME-01 — Units and axes

| Quantity | Reference convention |
|---|---|
| Position and dimensions | Logical world pixels (px) |
| Velocity | px/s |
| Acceleration and gravity | px/s² |
| Time and duration in scripting API | Seconds |
| +X | Right |
| +Y | Down |
| Angles | Degrees, positive clockwise |
| Scale | Unitless; 1 = original size |
| Color | RGBA, normalized channels 0–1 |

Implementations using different internal conventions MUST convert through the public reference interface. Logical world pixels are independent of display scaling or device pixel ratio.

### REQ-TIME-02 — Game loop

The engine MUST support a fixed physics timestep, default **1/60 second**, configurable per project before simulation begins. Rendering must be independent of physics frequency. Optional interpolation MUST NOT alter authoritative simulation state.

A reference simulation step has these ordered stages:

1. Commit queued structural changes and sample a fixed-step input snapshot.
2. Advance simulation timers and deliver due timer events.
3. Invoke active scripts' fixed-update callbacks in defined order.
4. Advance path-driven/kinematic bodies and resolve their supported interactions.
5. Apply forces, gravity and friction; integrate and resolve dynamic bodies.
6. Publish new contacts and grounded/wall state; deliver collision and landing events.
7. Deliver queued post-physics events and commit deferred structural changes.

Render updates run separately. Physics-affecting game logic SHOULD run in fixed updates or post-physics callbacks. Mutations outside fixed steps MUST be applied at documented safe points before the next applicable physics step.

The engine MUST support start, pause, resume and single-step. Pausing freezes simulation time, physics, gameplay timers and simulation-driven animations; the debug interface and input capture remain responsive.

A default catch-up cap of 8 physics steps per rendered frame SHOULD prevent runaway processing. If time is dropped, expose a diagnostic counter. No guarantee of bitwise determinism across hardware is required.

## 5. Nodes, scenes and entities

### REQ-NODE-01 — Scene graph

A scene is a hierarchy of nodes. A node can be a container, entity, component, script or other scene object. An actor is an entity (possibly a subtree) with a reusable authored definition and/or an independent runtime instance. Actor definitions, normal instances and persistent instances are distinct concepts.

Every node MUST expose:

| Field | Meaning |
|---|---|
| id | Unique stable identifier within the running world |
| name | Human-readable name; not necessarily unique |
| type | Registered node type |
| parent / children | Hierarchical relationships |
| enabled | Local activation flag; disabled ancestors disable descendants |
| tags | Zero or more user-defined labels |

Required operations: create, add child, remove/reparent, destroy, find by ID, find by tag, get children, retrieve child/component by name or type, and traverse descendants.

The root of a scene is a node. Cycles are forbidden. Destruction removes an entire subtree unless children are explicitly reparented first. Newly instantiated objects obtain fresh runtime IDs; serialized references within the instantiated subtree are remapped.

### REQ-NODE-02 — Transforms

Spatial nodes MUST expose local position, rotation, scale, and methods to read/set world position and convert local to world coordinates and vice versa.

Children inherit the parent's transform for rendering and supported spatial operations. Physics velocity is in world axes. Baseline collision shapes remain axis-aligned; rotating a physics collider or applying unsupported inherited transforms MUST produce a clear validation error or documented unsupported-operation result, not silent incorrect geometry.

### REQ-NODE-03 — Component ownership

The author may represent an entity as a spatial node with children or equivalent registered components. A player is an ordinary entity with optional player input and behaviors, not a privileged object with hardcoded game rules.

Reference structure:

```text
Player (Node2D / entity)
  PhysicsBody2D
  Collider2D
  AnimatedSprite2D
  InputController
  Movement (ScriptNode)
  Jump (ScriptNode)
  Dash (ScriptNode)
  Camera2D
```

A physics body owns its authoritative entity transform. Colliders attach to a body or static entity and may have local offsets. A body may have multiple colliders. The engine MUST define exactly one authoritative owner of position/velocity per body, avoiding competing transforms. Unsupported combinations must be validated.

### REQ-NODE-04 — Baseline node types

The logical types below MUST be available; exact inheritance is implementation-defined.

| Type | Minimum capability |
|---|---|
| Node | Tree management, lifecycle, messages |
| Node2D | Spatial transform |
| PhysicsBody2D | Body mode, velocity, gravity, collision response |
| Collider2D | Solid collision shape and filters |
| Trigger2D | Non-blocking overlap detection |
| Sprite2D | Static image/frame |
| AnimatedSprite2D | Animation playback and state |
| ScriptNode | Custom behavior with per-instance data |
| InputController | Action context / device assignment |
| Camera2D | Viewport control |
| Path2D | Waypoint definition |
| PathFollower2D | Path sampling and traversal |
| Timer | Delayed and repeating events |
| Raycast2D | Directional collision detection |
| Tilemap2D | Grid-based level graphics and collision |
| AudioPlayer | Sound playback |

Additional node types MAY be registered through a documented extension API.

## 6. Script system

### REQ-SCRIPT-01 — Authoring and lifecycle

Scripts are independently attachable behavior units. Each attached script has its own instance and may be added or removed at runtime. A script MUST be able to obtain its owning entity, parent, siblings, registered components, scene, input context and engine API without relying on hardcoded global object names.

Required lifecycle hooks (names are reference names):

| Hook | Invocation |
|---|---|
| onCreate | Once, after required references have been resolved |
| onEnable / onDisable | When effective activation changes |
| onFixedUpdate(dt) | Each enabled simulation step |
| onUpdate(dt) | Each enabled render update while simulation runs |
| onCollisionEnter/Stay/Exit(contact) | According to section 9 |
| onLand(contact) | Transition from not grounded to grounded |
| onLeaveGround() | Transition from grounded to not grounded |
| onDestroy | Once before disposal |
| onSceneExit(oldScene) / onSceneEnter(newScene) | Once per successful persistent actor transfer; no onCreate/onDestroy solely for transfer |

Construction and deserialization initialize all nodes before the scene's initial onCreate callbacks. Runtime additions become active at a safe point. A disabled script does not receive ordinary simulation callbacks. A failing callback MUST be reported with script and entity identity and stack/location where available. Failure MUST NOT silently terminate the engine; the runtime must isolate the faulty behavior or present a recoverable paused error state.

### REQ-SCRIPT-02 — Variables and scopes

| Reference | Scope | Lifetime |
|---|---|---|
| this.field | Individual script instance | Script lifetime |
| entity.vars | Shared by scripts of one entity | Entity lifetime |
| scene.vars | Shared within one scene | Scene lifetime |
| game.vars | Shared across gameplay scenes | Game session |

All scopes MUST support at least numbers, booleans, strings, vectors, arrays and keyed objects; runtime node references MAY be supported. No unintended sharing of mutable defaults between instances. Runtime variables are not automatically persisted to disk or prefab definitions. Explicitly configured persistent data is separate.

### REQ-SCRIPT-03 — Exposed properties

A behavior may declare inspector-editable settings with name, type, default, and optional label, description, limits, step, choices or resource/node reference type. Required types: boolean, number, integer, string, vector2, enum, node reference and asset reference.

Example:

```javascript
static properties = {
  dashSpeed: { type: "number", default: 800, min: 0 },
  maxDashes: { type: "integer", default: 1, min: 0 },
  resetOnLanding: { type: "boolean", default: true }
};
```

The engine MUST validate assigned values, store overrides per instance, serialize authoring-time overrides, and expose settings in the debugger. Invalid types/ranges MUST produce useful errors. Editing a setting MUST NOT implicitly recreate an instance or reset unrelated local variables.

### REQ-SCRIPT-04 — Scheduling and conflicting writers

Fixed-update callback order MUST be deterministic for equivalent scene state: ascending numeric priority (default 0), then scene-tree order, then script attachment order. Structural edits and event-list changes while traversing must not corrupt iteration.

When several scripts assign the same property in the same phase, the last accepted write wins unless a control mechanism prevents it. A script MUST be able to acquire and release named control locks (e.g. movement, gravity, animation) with owner identity or an ownership token; one owner cannot release another's lock. A lock MUST have an observable state and release automatically when its owner is destroyed/disabled. The baseline lock system is cooperative: behavior scripts check locks before accepting input or changing the governed properties. It does not silently prevent arbitrary low-level writes.

### REQ-SCRIPT-05 — Events and timers

Built-in and custom events MUST support subscribe, unsubscribe and emit, with source and payload. Subscription handles MUST be removable; destroyed subscribers must not receive further callbacks. Callback order MUST be documented. Re-entrant emissions MUST be handled safely (queueing is acceptable).

Timers use simulation seconds and support start, stop, reset, remaining time, one-shot/repeat and completion callbacks. A duration of zero schedules at a safe point rather than causing recursive infinite delivery.

## 7. Input and rebinding

### REQ-INPUT-01 — Named actions

Scripts read semantic actions, not physical device keys. The input system MUST support digital button, scalar axis and 2D vector actions. Required input devices on a reference desktop implementation: keyboard and standard game controller. Mouse buttons and pointer position SHOULD be supported; touchscreen is optional.

Example binding configuration:

```json
{
  "actions": {
    "move": {
      "type": "vector2",
      "bindings": [
        {"device":"keyboard", "left":"A", "right":"D", "up":"W", "down":"S"},
        {"device":"gamepad", "control":"leftStick", "deadzone":0.15}
      ]
    },
    "dash": {
      "type":"button",
      "bindings":[{"device":"keyboard","control":"Shift"},{"device":"gamepad","control":"rightShoulder"}]
    }
  }
}
```

Physical control identifiers above are semantic placeholders; adapters MUST document supported device names. Multiple controls can bind one action. Action lookups are by configurable name, not a fixed game action list.

### REQ-INPUT-02 — Action values

For button actions:

- pressed: transitioned inactive → active since the previous fixed snapshot.
- held: currently active.
- released: transitioned active → inactive since the previous fixed snapshot.
- duration: elapsed simulation time of the current hold, 0 when inactive.

For vector actions:

- x/y: signed components in [-1, 1], with +Y down.
- magnitude: length in [0, 1].
- normalized: unit direction, or (0, 0) for zero input.

Opposite digital direction inputs cancel. Diagonals are clamped to unit magnitude. Analog sticks MUST support configurable radial deadzone, default 0.15; magnitude outside the deadzone maps linearly from 0 to 1. If several vector bindings are active, choose the largest post-deadzone magnitude, with binding order breaking ties. Button actions are active when any binding is active; release occurs when the last active binding is released.

### REQ-INPUT-03 — Snapshots, contexts and rebinding

Input edges MUST remain available until consumed by a simulation step, then clear for later steps. Every script in that step observes the same edge. A press and release between ticks may produce both pressed and released in one snapshot, with held false. Rendering must not consume physics input edges.

The engine MUST allow reading and replacing bindings at runtime, resetting default bindings, saving/loading binding profiles, and assigning action contexts to entities. Rebinding cannot require changes to game scripts. It MUST provide a documented conflict policy and prevent stale held/edge states after focus loss, controller disconnection or context changes. Separate player input contexts MUST be supported; local multiplayer game rules are not required.

## 8. Physics and configurable movement

### REQ-PHYS-01 — Body modes

- **Static:** immovable by physics; useful for level geometry.
- **Kinematic:** moved explicitly by scripts or paths; may collide and carry riders.
- **Dynamic:** integrated from velocity, acceleration, gravity and forces.

The baseline is a platformer-oriented translational physics model, not a general rigid-body simulator. Angular dynamics, joints, torque and realistic mass-based dynamic-vs-dynamic impulses are optional.

### REQ-PHYS-02 — Public body state

| Property | Baseline default | Meaning |
|---|---:|---|
| x, y | 0 | World position |
| vx, vy | 0 | World velocity |
| ax, ay | 0 | Persistent additional acceleration |
| gravity | (0, 1200) | Per-body override or project gravity |
| gravityScale | 1 | Gravity multiplier |
| groundFriction | 0 | Horizontal deceleration, px/s² |
| airFriction | 0 | Horizontal deceleration, px/s² |
| maxVelocityX/Y | unlimited | Absolute component limits |
| mass | 1 | Positive mass for applied force/impulse |
| restitution | 0 | Normal bounce fraction, 0–1 |
| grounded | false | Read-only contact state |
| touchingWallLeft/Right | false | Read-only contact states |
| touchingCeiling | false | Read-only contact state |
| physicsEnabled | true | Integrate and resolve body when true |

Gravity, friction, caps, mass and restitution MUST be configurable per instance during runtime. A player movement script may define its own running speed, jump speed, acceleration, air control and other options. No default jump, dash, or character-specific behavior is intrinsic to the physics body.

### REQ-PHYS-03 — Integration semantics

For a free dynamic body, reference semi-implicit Euler integration per fixed step:

1. Sum persistent acceleration, scaled gravity, and accumulated force / mass.
2. Add acceleration × dt to velocity.
3. Apply configured friction to world-horizontal velocity toward zero, without crossing zero. Select ground or air friction from the most recent completed step's grounded state.
4. Clamp each velocity component to its configured cap.
5. Move by velocity × dt, resolving collisions.
6. Clear accumulated one-step forces.

The following MUST be available: setPosition/teleport, setVelocity, addVelocity, applyForce, applyImpulse, enable/disable physics, and read velocity and state. applyImpulse immediately changes velocity by impulse/mass at a supported mutation point. Teleport is deliberate discontinuous movement: it skips swept travel and refreshes contact state at the next physics step; overlapping a solid destination must have documented resolution behavior.

Friction deceleration and input-driven horizontal control are separate. Games that prefer custom movement friction can configure built-in friction to zero.

### REQ-PHYS-04 — Reusable player module

The engine distribution MUST include a configurable player prefab or factory built from the same public nodes, components and scripts available to game authors. It is a convenience layer, not a special physics implementation. It MUST expose the underlying body, collider, input context, animation controller and script-local/entity-local state. Authors can add, remove or replace any supplied behavior without changing engine internals.

The reference player MUST include replaceable horizontal movement and jump behaviors supporting these per-instance settings: movement action name, jump action name, maximum running speed, ground acceleration/deceleration, air acceleration/deceleration and jump velocity. The author can override input, physics and animation independently, disable the default movement behavior and attach another script. The default jump is allowed only while grounded; optional jump buffering, coyote time and variable jump height are example enhancements, not mandatory core mechanics.

The reference player SHOULD provide example idle, run, rise and fall animation state mappings, configurable by the author rather than inferred from particular sprite filenames. The game determines animation transitions and may replace the entire controller. No dash or other special-action behavior is baked into the player factory.

## 9. Collision system

### REQ-COLL-01 — Shapes and filtering

Required baseline shapes: axis-aligned rectangles, including multiple rectangles per entity, each with local offset, dimensions, enabled flag, type, layer and mask. Circle, capsule, convex polygon and arbitrary rotated shape support are extensions.

Collision geometry MUST be independent of visual sprite size and animation frame. Each collider independently specifies:

- Solid, one-way or trigger behavior.
- Layer membership (one or more layers).
- Mask describing layers it interacts with.
- Enabled state and optional tag.
- For one-way surfaces: blocking normal; at least upward-facing horizontal surfaces are required.

At least 16 named or indexed layers MUST be available. Pair interaction requires mutual mask/layer consent: A's mask includes a layer of B AND B's mask includes a layer of A. Self-colliders on the same body do not interact with each other. Queries use an explicit query filter rather than mutual object consent. A player may be configured to block terrain but overlap pickups, ignore other players, or pass through selected surfaces.

### REQ-COLL-02 — Solid resolution

Solid collisions MUST prevent penetration during supported dynamic-to-static and dynamic-to-kinematic movement, including thin obstacles and high speed within documented numeric limits. Swept AABB, conservative advancement or equivalent robust detection is required; relying solely on end-position overlap is insufficient.

The engine MUST stop or reflect the velocity component into a blocking surface according to restitution and preserve tangential movement unless friction changes it. At rest, support contacts remain observable even when acceleration is zero. Initial overlap resolution MUST be deterministic and documented. Simultaneous collisions use a stable tie-breaker and MUST NOT depend on hash iteration order.

Dynamic-vs-dynamic interactions MUST support triggers and filtering. Baseline may also allow solid resolution using documented non-rigid-body behavior. If solid dynamic-vs-dynamic resolution is not supported, conflicting configurations must be clearly rejected rather than silently ignored.

### REQ-COLL-03 — One-way and trigger interactions

One-way platforms allow crossing in the nonblocking direction and block approach from the configured solid side based on prior position, relative movement and tolerance. An entity MUST be able to temporarily ignore an individual one-way collider (e.g. drop-through).

Triggers MUST NOT alter velocity or block movement. Overlap detection must work across static, kinematic and dynamic combinations independently of response mode. Swept trigger crossing without end overlap MUST produce an enter and exit in the same step for supported moving rectangles.

### REQ-COLL-04 — Contact events and state

Contact data MUST expose self collider, other collider/entity, normal (pointing away from other toward self), contact type, and contact point if available. The engine MUST expose collision and trigger enter/stay/exit hooks or equivalent typed events.

- Enter: first contact for a collider pair.
- Stay: pair remains in contact from the previous completed step.
- Exit: pair no longer in contact, including removal/disable/filter changes.
- Land: entity transitions from no solid support to solid support beneath it.
- Leave ground: reverse transition.

Contact events are per collider pair; grounded/landing is aggregated per body. Contact events must be emitted after state is updated. For destroyed nodes, the surviving subscriber receives exit with a stable other ID, even if live references are no longer available. Collision filters and trigger overlap never count as solid grounding.

### REQ-COLL-05 — Collision queries

Required public queries:

- raycast / raycastAll: start, direction and maximum distance.
- overlapRect / overlapPoint: query geometry.
- sweepRect: rectangle, start and displacement.

Filters must include collision layers, excluded entity IDs, trigger inclusion and a documented treatment of one-way surfaces. Results return collider/entity identity and intersection location/normal where applicable. Ray and sweep results are ordered nearest first with stable ties.

### REQ-COLL-06 — Moving platforms

Kinematic platforms MUST support smooth script/path motion and carry grounded riders by platform displacement. Rider motion must still resolve against terrain. When a platform and a rider could trap the rider, the engine MUST apply a documented policy that avoids indefinite penetration (e.g. stop platform movement at obstruction) and expose a blocked/crush notification. Inheriting platform momentum on voluntary separation MUST be configurable; default is off. Automatic damage, killing, or respawning is game logic.

Sloped collision is a recommended extension, not a required baseline shape. If implemented, document walkable angle limits, normals, grounded classification and transitions.

## 10. Rendering, animation and camera

### REQ-RENDER-01 — 2D rendering

The renderer MUST support sprite images, sprite sheet frames, local/world transforms, visibility, horizontal/vertical flipping, opacity, draw layers and stable ordering among equal layers. Drawing must be independent of physics resolution. A configurable logical viewport MUST resize to fit a display while preserving aspect ratio unless configured otherwise.

### REQ-ANIM-01 — Animation playback

An animation clip is a named ordered sequence of image/frame references with positive frame durations or FPS. Required functionality: play, pause, resume, stop, loop, change playback speed, seek frame/time, query current clip/frame, and completion/frame marker events. Replaying an already-playing clip does not restart it unless requested.

An animation controller MUST support named states and script-controlled transitions. At minimum it must expose current state, setState(name), state entry/exit events and state-to-clip mapping. Automatic transitions based on numerical or Boolean conditions SHOULD be supported; precedence must be documented. No required player-specific state names. Changing animation MUST NOT silently alter colliders. A script may deliberately change them.

### REQ-CAMERA-01 — Camera

The camera MUST support world position, target following, optional smoothing, zoom, world-to-screen/screen-to-world conversion, and optional world bounds. The active camera is selectable; a no-camera scene uses a documented default view. Camera movement never moves physical entities. Screen shake, dead zones and multiple viewports are optional extensions.

## 11. Level and scene management

### REQ-SCENE-01 — Scenes and transitions

Required operations: load, unload, instantiate, switch active scene and query current scene. The baseline has one active gameplay scene at a time. A loaded but inactive scene MUST NOT execute gameplay scripts, advance physics, participate in active collision queries, advance game timers or animations, receive gameplay input, or render. Its definitions and resources may be loaded and cached. Being off-screen within the active scene does not alone disable simulation.

Scene switches MUST dispose nonpersistent scene-local nodes, timers and subscriptions while retaining game-session variables, runtime asset management and explicitly persistent actors as specified below. Failures must leave a documented recoverable state rather than display a silently partial scene.

### REQ-SCENE-02 — Persistent actor instances (mandatory)

A persistent actor is the same live actor instance transferred between scenes, not a new instance initialized from the same prefab. Any eligible actor subtree, including players, companions and scripted managers, MUST be markable as persistent through authoring configuration and runtime scripting. Persistence is opt-in; ordinary actors remain scene-local by default.

Required behavior:

- A persistent actor MUST have a stable runtime ID and preserve its actual node/component/script instances throughout a successful transition. Preserve entity and script variables, property overrides, velocities, current animation state/time, and owned timers' remaining time; do not rerun creation hooks or reset health, inventory, cooldowns or other game-defined state.
- An actor MUST belong to at most one active scene at a time. Transfer the subtree to the destination scene at a safe simulation point; never update, render or collide it twice during a transition. During the transfer it does not advance gameplay time. After transfer, its enabled state and ordinary processing resume in the destination scene.
- Default placement preserves world position; a transition MAY explicitly supply a destination spawn position/transform or named spawn point, and may explicitly override velocity. No implicit state reset.
- Old-scene contact pairs and scene-specific input/query registrations MUST be removed and contact state recomputed in the new scene before the next applicable physics update. References to disposed nodes must become invalid safely. Subscriptions involving destroyed scene-local nodes must be removed, while valid subscriptions owned by the persistent actor and its descendants remain intact. Scripts MUST be able to refresh scene references using onSceneExit(oldScene) and onSceneEnter(newScene) or equivalent events.
- Persistent actors have unique game-session persistence keys distinct from prefab IDs. If a destination includes a matching persistent placement, resolve it to the existing instance rather than instantiate a second actor; the placement may supply its destination transform but MUST NOT silently overwrite existing state. Conflicting or duplicate placements with the same key in a scene must produce validation errors.
- Scene transitions MUST retain persistent actors on failure, without duplicates or lost runtime state. Explicitly destroying an actor removes its persistence registration. Turning persistence off is allowed and makes it scene-local for subsequent transitions. Ending the game session disposes persistent actors and their owned resources.

Persistence across scene transitions is mandatory; saving these live runtime instances across application restarts is a separate optional save-game feature.

### REQ-TILE-01 — Tilemaps

Tilemaps MUST expose configurable tile dimensions, grid coordinates, tileset references, rendering layers, and mapping between tile types and collision behavior (empty, solid, one-way, trigger). Support rectangular maps, negative world coordinates via node offset, conversion between world and cell coordinates, reading and writing tile cells, and updating the corresponding render/collision representation at a safe point. Storage format and optimization are unrestricted.

## 12. Paths and scripted traversal

### REQ-PATH-01 — Path data

A path is an ordered list of at least two waypoints. Each has a position, optional nonnegative wait duration and optional event label. Paths may be defined in local coordinates transformed by the path node, or in absolute world coordinates. Paths can be shared by multiple followers. Baseline interpolation is linear; curves are an extension. Duplicate consecutive points are permitted, but a zero-length looping path MUST stop or wait without entering an infinite loop.

### REQ-PATH-02 — Follower

A path follower must expose path reference, speed (px/s), progress/distance, current waypoint, direction, pause state and playback mode.

Required modes:
- Once: stop at final endpoint and emit completion once.
- Loop: traverse closing segment from final waypoint back to first, then repeat.
- Ping-pong: reverse traversal at each endpoint.

Required operations: start, pause, resume, stop, reverse, seek by distance/progress, change speed, assign a different path, and optionally select a waypoint as the starting position. A change of path resets progress unless an explicit continuation option is supplied.

Followers emit waypoint, wait-start/end, loop and completion events. At a waypoint, clamp precisely to its coordinates, process its wait, and apply residual step time to subsequent segments where appropriate.

A path can move a nonphysical entity directly or submit a desired kinematic displacement to physics. For a physics-controlled follower, blocked motion stops advancement along the obstructed segment until actual motion can continue; progress MUST reflect actual traversal. The engine MUST prevent multiple systems from independently writing the same body's transform. Document path ownership and its interactions with scripts.

## 13. Public scripting interface

### REQ-API-01 — Reference surface

All mandatory functionality MUST be available via documented scripting methods/properties, direct calls or equivalent bindings. The examples below show semantic operations, not mandatory syntax or exact return types.

| Object | Minimum operations |
|---|---|
| engine | pause, resume, step, simulation time, query diagnostics |
| scene | create/instantiate from shared actor ID, findById, findByTag, root, vars, switchScene, destination spawn resolution |
| node | getParent, getChildren, addChild, reparent, destroy, enabled, tags |
| entity | world position, getComponent, vars, add/remove behavior, setPersistent, persistenceKey, current scene |
| body | vx/vy, acceleration, gravity, friction, contact states, forces, teleport |
| input | get/set action, bindings, context, button/vector snapshots |
| collider | enabled, layers/mask, type, geometry |
| physics | raycast, overlap and sweep queries |
| animation | play, stop, seek, setState, current state |
| follower | follow, pause, reverse, seek, speed, progress |
| events | subscribe, unsubscribe, emit |
| timer | start, stop, reset, remaining |
| assets | load, get, status, release |
| audio | play, stop, pause, loop, volume |
| debug | inspect, diagnostics, log |

The implementation MUST document value/reference semantics, units, mutability, errors, ownership, and timing for each public interface. User-level operations must not depend on undocumented internal state.

### REQ-API-02 — Reference dash implementation

The following is a sample game behavior, not a mandatory hardcoded engine mechanic. The engine must provide the primitives necessary to implement it. It demonstrates one dash per airborne period, directional input, configurable speed and local state.

```javascript
export default class Dash extends ScriptNode {
  static properties = {
    dashSpeed: { type: "number", default: 800, min: 0 }
  };

  onCreate() {
    this.body = this.entity.getComponent("PhysicsBody2D");
    this.canDash = true;
  }

  onFixedUpdate(dt) {
    if (!this.input.dash.pressed || !this.canDash) return;

    const move = this.input.move.normalized;
    const direction = move.x === 0 && move.y === 0
      ? { x: this.entity.vars.facing === -1 ? -1 : 1, y: 0 }
      : move;

    this.body.setVelocity(
      direction.x * this.dashSpeed,
      direction.y * this.dashSpeed
    );
    this.canDash = false;
  }

  onLand() {
    this.canDash = true;
  }
}
```

This is an instantaneous velocity boost, not a duration-based dash. A dash used while already grounded is not restored until the next landing; that is the example game's choice. Gravity, friction and collisions still apply. The example assumes the dash runs after normal movement on its activation step; sustained dashes MAY use timers and cooperative movement/gravity locks. An independent second instance has its own availability state. Removing this script must remove the behavior without altering engine source.

Other mechanics (jump buffering, coyote time, wall jumping, multi-jump, stamina, knockback, enemy AI, collectibles, damage) are implemented using analogous scripts.

## 14. Persistence, prefabs and authoring

### REQ-DATA-01 — Scene serialization

Scenes MUST have a documented, machine-readable representation containing schema version, stable authored node IDs, type, parent relationship, properties, component settings, script references and property overrides. JSON is the reference interchange style; another encoding is acceptable if equivalent and documented. Runtime object addresses and arbitrary callable closures must not be serialized.

Illustrative scene data:

```json
{
  "schemaVersion": 1,
  "nodes": [
    {"id":"root","type":"Node","name":"Level"},
    {"id":"player","parent":"root","type":"Node2D","properties":{"x":100,"y":200}},
    {"id":"body","parent":"player","type":"PhysicsBody2D","properties":{"gravityScale":1}},
    {"id":"dash","parent":"player","type":"ScriptNode",
     "script":"scripts/Dash.js","properties":{"dashSpeed":800}}
  ]
}
```

Loading MUST validate types, duplicate IDs, missing parents, graph cycles, unknown node types and missing resource references. Failure messages must identify the affected object/property. Unsupported schema versions must be rejected or migrated explicitly. Save/load round trips preserve author-defined properties and intra-scene references. An example complete scene, including required colliders, must be shipped with the engine.

### REQ-DATA-02 — Shared actor definitions and prefabs (mandatory)

A prefab is a serialized reusable node subtree with a stable project-wide definition ID or resource reference. A scene MUST be able to assign actors by referencing that definition, with optional instance-specific overrides, rather than embedding copies of their implementation. The same definition MUST be assignable to multiple scenes and multiple placements within one scene.

Scripts/behavior code, sprite and audio resources, animation definitions and other immutable resources are shared by reference; separate copies of source code or art files MUST NOT be needed per scene. Changes to a shared definition or referenced resource are reflected in all subsequent loads/instantiations without editing each scene, except for explicitly overridden properties. Hot reload of running instances is not mandatory.

Instantiation MUST create independent nodes, script instances, mutable variables, runtime physics state, animation playback state and editable property overrides. References within a prefab resolve to each new instance; external references require explicit parameters or validation. Sharing an actor definition does not mean sharing its mutable state. Runtime identity across scene transitions requires the persistent actor mode in REQ-SCENE-02.

Illustrative actor placements in two scene files, referencing the same definition and persistent player:

```json
{
  "sceneId": "level1",
  "actors": [
    {"id":"enemyA","prefab":"actors/enemy","overrides":{"x":100,"y":200}},
    {"id":"player","prefab":"actors/player","persistent":true,
     "persistenceKey":"mainPlayer","overrides":{"x":32,"y":64}}
  ]
}
```

```json
{
  "sceneId": "level2",
  "actors": [
    {"id":"enemyB","prefab":"actors/enemy","overrides":{"x":400,"y":300}},
    {"id":"player","prefab":"actors/player","persistent":true,
     "persistenceKey":"mainPlayer","overrides":{"x":64,"y":64}}
  ]
}
```

These placement records are conceptual additions to the scene schema in REQ-DATA-01. Position overrides for a matching persistent placement specify destination placement, not reinitialization. A scene MUST preserve actor definition references, explicit overrides and persistence settings when saved and reloaded. The debugger MUST expose definition ID, runtime ID, persistence key (if applicable), and current scene membership.

Runtime modifications do not automatically change source project files. The debugger MUST distinguish temporary edits from explicitly exported configurations. Full visual scene editing and undo/redo are extensions, but the data model MUST support future editor integration.

## 15. Asset and audio systems

### REQ-ASSET-01

The engine MUST load referenced images, animation definitions, scene/prefab data, scripts and audio. Provide loading status, error information, reusable identifiers and caching of immutable assets. A missing required asset must produce a clear error; optional placeholders must be documented. Paths should be project-relative or resolved through documented resource identifiers. Background asynchronous loading MAY be used.

### REQ-AUDIO-01

Required basic audio operations: load, play, pause/resume, stop, loop, query playing status and change volume (0–1). Independent effects and music volume SHOULD be available. On platforms that require user interaction before audio playback, report or handle the restriction without failing the simulation.

## 16. Integrated debugger

### REQ-DEBUG-01 — Runtime tooling

The engine MUST provide a debugger accessible during a running game through an input action, programmatic toggle or separate development window. It must be possible to inspect a game without rewriting game scripts.

Required capabilities:

| Area | Behavior |
|---|---|
| Scene tree | Inspect hierarchy, node IDs, types, active/disabled state |
| Entity selection | Select from the tree; selection from viewport SHOULD be available |
| Inspector | Read and edit supported runtime properties, exposed script settings and variables |
| Physics view | Toggle solid/one-way/trigger outlines, contact normals and velocity vectors |
| Paths | Toggle waypoints and path lines |
| Animation | Show current animation/state, frame and playback state |
| Inputs | Show action names, current values and pressed/held/released state |
| Simulation | Pause, resume, step one fixed update; adjust time scale SHOULD be available |
| Performance | FPS, fixed-step time, active node/body/collider counts, dropped steps |
| Logging | Script errors, warnings and user logs with entity/source identification |
| Export | Export editable selected configuration as machine-readable data |

Inspector changes MUST pass through ordinary property validation and be applied at safe points. The inspector MUST NOT lie about read-only or unsupported values. Debug overlays do not affect physics or game input; debugger focus must prevent accidental gameplay input where relevant.

Debugger UI appearance is intentionally unspecified. Equivalent tree, inspector and overlay behavior is what matters. Debug features SHOULD be disableable for production builds.

## 17. Reliability and extensibility

### REQ-QUALITY-01

- No mandatory external online service is required to run a local single-player project.
- Engine errors and invalid configuration MUST be surfaced clearly.
- Scene deletion, disabling, reloading and repeated instantiation must not leave active timers, event subscriptions or stale nodes.
- Reusable assets should not be duplicated unnecessarily.
- Collision broad-phase acceleration (spatial hash, tree or equivalent) SHOULD be used as scene sizes grow.
- Public API versions and breaking changes MUST be documented.
- Engine modules require automated regression coverage where practical.
- Tests and examples MUST run using documented setup and execution instructions.
- External libraries MAY be used; their licenses and redistribution obligations must be documented.

No absolute FPS target is imposed for unspecified hardware. Every implementation MUST provide a reproducible benchmark scene with at least 100 static colliders, 20 moving bodies and 10 simultaneous animated entities, and report hardware, renderer, resolution, measured fixed-update time and FPS. Benchmark results are informational, not a cross-platform speed guarantee.

## 18. Required documentation and example project

### REQ-DOC-01

The deliverable MUST include:

1. Installation, supported platforms, build/run steps, and a minimal blank game.
2. Scene/node hierarchy and lifecycle documentation.
3. Public scripting API reference with units, defaults, examples and errors.
4. A guide to writing behaviors, local variables, exposed properties and events.
5. Rebindable action setup and controller handling.
6. Physics, filters, one-way platforms, triggers and collision query examples.
7. Animation state and camera examples.
8. Path creation and moving platform examples.
9. Scene/prefab data schema, shared actor placement, instance overrides, persistence across transitions, lifecycle events and migration/version policy.
10. Debugger instructions and production configuration.
11. Test instructions, conformance results, limitations and optional feature status.

The engine must ship with a small original demonstration game or sandbox containing a player, terrain, one-way platform, collectible trigger, moving platform on a path, camera, animated entity and reusable dash script. It MUST contain two scenes that reference the same nonpersistent actor definition and allow the player to transfer between scenes as a persistent actor with observable state retained. It must allow switching keyboard/controller mappings and inspecting objects in the debugger. Example assets may be simple original placeholder art. The example is a validation project, not the engine's mandatory visual design.

## 19. Baseline acceptance tests

Tests are behavioral contracts. They may be automated, integration tests, or documented manual tests where real device input or visual output is necessary. Unless explicitly specified, test with fixed dt = 1/60 s, +Y down, zero friction, no gravity where noted, no caps, no restitution, and valid mutually consenting filters for collision tests. Floating-point numerical checks allow ±0.1 px for positions, ±0.1 px/s for velocities and ±0.01 for normalized input unless otherwise justified. Contact tests allow a documented small collision tolerance, no visible penetration, and exact event counts.

| ID | Test procedure | Pass condition |
|---|---|---|
| T01 | Run a gravity-zero body at (120, -60) px/s for 60 fixed steps from (0,0). | Position (120,-60). |
| T02 | Repeat T01 with render rates 30, 60 and 144 FPS without dropped simulation steps. | Same state after 60 fixed steps. |
| T03 | Start from rest under gravity 1200 px/s² for 60 steps, no obstacles. | vy =1200, y=610 using reference integration. |
| T04 | Start grounded at vx=120, ground friction=60; maintain support for 60 steps. | vx=60; friction never reverses sign. |
| T05 | Set vx=500, maxVelocityX=200 and advance one step. | vx=200 after integration. |
| T06 | Apply an impulse of (100,0) to mass=2, initially at rest and no friction/gravity. | vx=50. |
| T07 | Drop a body onto a solid floor; keep it resting for another 60 steps. | No penetration; grounded true; one land event; support persists. |
| T08 | Jump upward through a one-way floor, then fall back onto it. | Pass upward, land from above; per-collider ignore permits dropping through. |
| T09 | Cross a pickup trigger and leave it over separate steps. | Enter once, stay during continued overlap, exit once; no velocity modification. |
| T10 | Cross a thin trigger completely during one step. | Enter and exit within that step; no blocking. |
| T11 | Move across a 1 px wall using vx=12000 px/s; start 50 px from wall, gravity zero. | Body cannot pass through; normal velocity is zero at rest. |
| T12 | Configure mutually excluding masks, then enable consent at runtime. | No interaction while excluded; interactions update at safe point. |
| T13 | Use two colliders on one body; land while both contact floor. | Per-pair contacts; only one body-level land event. |
| T14 | Ride a kinematic platform moving +120 px without obstructions. | Rider moves +120 px relative to stationary world while maintaining support. |
| T15 | Trigger ray and overlap queries against two known colliders with filters. | Correct results, nearest-first rays, exclusions honored. |
| T16 | Bind dash to Shift then rebind to another key. | Same action script works with new key, old key no longer triggers. |
| T17 | Press right + up, then left + right; test zero stick. | Diagonal magnitude 1, opposites cancel, zero normalized vector safe. |
| T18 | Inject a button press before three fixed catch-up steps; two scripts read it. | Both scripts see pressed on first step only; held persists. |
| T19 | Disconnect or lose focus while action is held. | No stuck movement or stale held state. |
| T20 | Attach two Dash instances to separate test entities in isolated input contexts; dash one, try again airborne, land and dash again. | Independent state, one boost before landing, restored on landing. |
| T21 | Change one Dash instance speed and remove its script. | Only that instance changes; removed behavior no longer responds. |
| T22 | Execute two scripts in known order, acquire/release a cooperative lock, destroy owner. | Stable priority order; ownership enforced; no leaked locks. |
| T23 | Instantiate same prefab twice and alter nested properties/variables of one instance. | Distinct IDs, local state and internal references; other instance unchanged. |
| T24 | Serialize and reload a scene containing nodes, paths, colliders and settings. | Authored hierarchy, settings, resource references and internal links preserved. |
| T25 | Load malformed scene with duplicate ID or cycle. | Useful validation failure, no silently partial active scene. |
| T26 | Play a three-frame clip, 0.1 s per frame, nonlooping. | Correct succession of frames; completion once at 0.3 s, within one fixed step. |
| T27 | Animate sprite through several frames of differing visual sizes. | Collider geometry unchanged unless script changes it. |
| T28 | Follow (0,0) → (100,0) at speed 50, no wait. | Endpoint at 2 s, completion once, stops precisely. |
| T29 | Repeat path in loop and ping-pong modes with a 0.5 s endpoint wait; test pause/resume. | Correct closing/reverse traversal, wait duration and no paused advancement. |
| T30 | Place obstacle in path-driven solid body's route. | No pass-through; follower progress reflects actual movement. |
| T31 | Pause simulation, wait in real time, single-step, resume. | Frozen physics/timers; exactly one fixed step; normal continuation. |
| T32 | Inspect/edit a node, enable overlays, observe a running animation and input. | Accurate view and live valid modification; game unaffected by overlay visibility. |
| T33 | Destroy an entity with repeating timer, event subscription and collider. | No future callbacks to destroyed entity; surviving collider receives exit if needed. |
| T34 | Switch scenes repeatedly with scene-local timers and game vars. | Scene-local state disposed; game vars retained; no stale subscriptions. |
| T35 | Set a solid tile, query/collide with it; remove tile and advance a step. | Graphics and collision update consistently. |
| T36 | Follow moving target with camera; convert points to screen and back. | Correct camera tracking and coordinate round trip within tolerance. |
| T37 | Play, pause, resume and stop an audio sample; set volume. | Playback and state reflect each command, subject to documented platform restrictions. |
| T38 | Run two game projects using same engine package. | Separate project content/config, no engine source modifications. |
| T39 | Run a behavior with deliberate runtime error. | Diagnostic identifies script/entity; engine remains inspectable/recoverable. |
| T40 | Complete supplied example using keyboard and physical controller; rebind dash and inspect it. | Named-action controls, example mechanics and debugger all usable. |
| T41 | Run published benchmark twice on documented hardware. | Required metrics recorded; no fabricated performance claim. |
| T42 | Verify API-reference examples on declared authoring profile. | Examples execute or have documented syntax mapping; JS profile examples execute via JS interface. |
| T43 | Create two reference players; configure different running/jump speeds; disable movement script on one; attach a custom movement script. | Distinct behavior from same prefab; underlying body remains usable, configured action names respected, no engine modification. |
| T44 | Assign one actor definition to two scenes with different property overrides; change its shared script and sprite reference, then reload both scenes. | Both scenes reference the original definition, use updated shared code/art with no per-scene source copies, retain overrides and instantiate independent mutable state. |
| T45 | Transfer a persistent player between two scenes with the same persistence key, preserving health, local script variables, velocity, animation state and a running timer. | Same runtime ID and instances; timer does not reset or advance in transfer; destination placement applied; no duplicate, no extra create/destroy hooks; correct scene exit/enter events. |
| T46 | Load two scenes concurrently, activate one; count script updates, physics contacts, timers and animation changes in each. Switch active scene. | Only active scene processes; persistent actor belongs to and updates exactly once in destination; no stale collisions or activity from inactive scene. |
| T47 | Attempt invalid transition and duplicate persistence-key placement; then transfer successfully, destroy persistent actor, and transition again. | Invalid operations reported; failed transition retains original actor state; destroyed actor registration is removed; future matching placement can create a fresh instance. |

For interactive tests, retain screenshots or a test record describing expected and actual behavior. Report pass, fail, blocked or not applicable with reasons. A blocked mandatory test is not a pass; optional capabilities must be marked separately.

## 20. Implementation milestones

Order is recommended; implementations may combine or parallelize milestones if dependency contracts remain stable.

| Milestone | Deliverable | Completion evidence |
|---|---|---|
| M1 — Foundation | Clock, scene graph, transforms, node lifecycle, minimal renderer | T01/T02 with prototype body, basic node tests |
| M2 — Physics | Dynamic/static/kinematic bodies, shapes, filtering, queries | T03–T15 |
| M3 — Scripting and input | Script lifecycle, variables, settings, actions, events, timers | T16–T22, T39, T43 |
| M4 — Presentation | Sprites, animation, camera, audio | T26/T27/T36/T37 |
| M5 — Scene data | Scene format, shared actor definitions, persistent actor transfer, tilemaps, transitions | T23–T25/T34/T35/T44–T47 |
| M6 — Paths | Followers, platform carry, waits and blocked behavior | T14/T28–T30 |
| M7 — Tooling | Integrated debugger, inspection, pause/step, logs | T31–T33 |
| M8 — Release | Example project, separate game reuse, docs and conformance matrix | Full suite including T38/T40–T42 |

Debug diagnostics and test infrastructure should begin at M1. Milestones are not considered done until relevant tests and documentation are recorded.

## 21. Optional extension roadmap

These features are intentionally outside the required baseline and may be implemented without altering the core contract:

| Extension | Scope |
|---|---|
| Advanced collision | Slopes, capsules, circles, polygons, rotated shapes, rigid-body impulse exchange |
| Advanced paths | Bézier/spline curves, easing, pathfinding/navigation |
| Visual editor | Scene editing, drag/drop nodes, undo/redo, prefab editing |
| Advanced visuals | Particles, lighting, shaders, parallax, post-processing |
| Additional inputs | Touchscreen, gesture input, accessibility remapping utilities |
| UI | HUD widgets, menus, localization and responsive layout |
| Disk save-game persistence | Save slots, inventory/progression across application restarts; in-session scene persistence is mandatory |
| Multiplayer | Networking, authority, replication, rollback/prediction |
| Determinism | Bitwise reproducible simulation, replay and rollback |
| Tools | Hot reload, script breakpoints, timeline, profiler, asset import pipeline |
| Packaging | Native executables, browser bundles, mobile distribution |

Coyote time, dash cooldown, jump buffering and other platformer mechanics MAY be shipped as reusable example scripts or optional behavior libraries. They must not be required by the core physics model.

## 22. Decisions and exclusions

This draft standardizes an axis convention, fixed-rate default, AABB baseline, cooperative script locking, reference integration, action interface, and data model to improve cross-implementation consistency. These are proposed design decisions rather than original user-mandated parameters. Physics tolerances, renderer/backend, internal architecture, programming language, native-vs-browser host, implementation distribution, visual styling and optional extension priority remain open.

This document does not require online multiplayer, a full visual game editor, a specific game, a fully general physical simulation, advanced shapes or exact cross-platform determinism. It requires the reusable fundamentals and a working authoring/debugging workflow.

Any implementation that omits a mandatory core requirement must report the deviation rather than quietly claim conformance. Changes to mandatory observable behavior should update the specification and acceptance tests together.

**Definition of done:** The baseline engine, a documented authoring profile, example project and integrated debugger run successfully; all applicable mandatory acceptance tests pass with recorded evidence; a second independent game can reuse the same engine unchanged. Shared actor definitions across scenes and persistent live actor transfer are mandatory. JavaScript authoring compatibility is declared only after its scripting profile is implemented and verified.
