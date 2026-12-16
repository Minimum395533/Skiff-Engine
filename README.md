# Skiff · JavaScript platformer kit

Skiff runs 2D games with a fixed simulation clock and a Canvas 2D viewport. **Glass Harbor** is the example. Its pilot, art, controls and movement all live in `demo/`. The engine has no game-specific dependencies.

![Glass Harbor running in the inspector](tests/studio.png)

**New to game development?** [Build your first game](beginners.md) or [look up a function by example](beginners.md#function-cookbook).

**[Project files and game exports](PROJECTS.md)** · Open [project mode](http://127.0.0.1:8000/blocks/#project) for the shared Studio, Blocks and Code workspace. Use File to save or open an ordinary ZIP.

**[Skiff Blocks](blocks/README.md)** is available for review on this branch. After starting the server, [open the editor](http://127.0.0.1:8000/blocks/) to edit a behavior as blocks or JavaScript. [Design and acceptance plan](blocks.md).

## Run locally

Use a recent desktop Chromium browser and a keyboard. Unzip the kit, open a terminal in the folder containing this README, then run the following command with Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [Glass Harbor](http://127.0.0.1:8000/). Use [Blank](http://127.0.0.1:8000/blank/) to start a project, [Catch](http://127.0.0.1:8000/second/) to see a separate game, or [Benchmark](http://127.0.0.1:8000/tests/bench.html) to measure performance. Stop the server with Ctrl+C. Some systems call Python 3 `python3` or `py`. The source uses browser modules and needs HTTP. The separate Skiff.html file bundles Glass Harbor for direct opening. No game build step, package installation, account or network service is required.

## Try the full loop

1. Move with A/D or arrow keys. Jump with Space. Use WASD or arrows to aim and Shift to dash. Standard gamepads use the left stick, bottom face button and right shoulder. Press a button with the viewport focused to let the browser discover a pad.
2. Jump onto the mint ledge and jump again to collect the first shard. The orange lift moves along a shared path. Ride it or continue along the ground.
3. At the tall block, jump and wait for your feet to clear the top before dashing right. A horizontal dash sets vertical speed to zero. Collect the second shard and enter the gate. The sky changes. Select **hero** and check the runtime ID and the shards field under **vars**. They carry over. The gate in the second scene returns to the first.
4. Select **Dash** under **hero**, change dashSpeed from 800 to 450 and press Enter. Jump, dash and try to dash again before landing. The canDash flag resets on landing. A grounded dash also consumes the charge until the next landing.
5. Toggle **Physics** and **Paths**. Pause, hold a direction in the viewport, then step. Select **pose** to inspect the clip and frame. Click a collider in the viewport to select its body. **Export configuration** downloads the selected editable fields. Copy desired fields into the authored props or prefab overrides and reload to keep changes. Runtime edits disappear on reload.
6. **Edit bindings** pauses the simulation. Choose Listen, then press a key or pad button. The other device family remains bound. The JSON fields accept full binding arrays. Done restores the previous pause state. Changes persist by browser and page path when storage is available. Restore defaults clears custom mappings. Click the viewport after editing to play.

## Three stages

Each stage had a one-hour budget. Work advanced when its checks passed.

| Stage | Deliverables | Evidence |
| --- | --- | --- |
| 1 · Runtime | Clock, node lifecycle, input snapshots, behaviors, timers, swept AABBs and queries | T01–22, T33, T39, T43 |
| 2 · World | Prefabs, scene isolation, transfers, animation, images, audio, camera, tilemaps and paths | T23–30, T34–37, T44–47 |
| 3 · Developer workflow | Inspector, example projects, benchmark, test records and reference | T31–32, T38, T40–42 |

[API and authoring](API.md) · [Validation and polish](VALIDATION.md) · [Original specification](Platformer_Engine_Specification.md)

## Source guide

- `engine/game.js` owns time, construction, events, validation and scene transitions.
- `engine/node.js` defines nodes, typed settings, transforms, bodies and script hooks.
- `engine/input.js`, `physics.js`, `media.js`, `view.js` and `studio.js` handle their respective systems.
- `demo/project.js` builds serializable data. The reusable player and its overrides are ordinary records. `demo/scripts.js` contains the actual movement, jump, dash, pose, pickup and gate behaviors. `demo/art.js` draws the original sprite sheets once.
- `blank/main.js` and `second/main.js` use the same modules without loading the debugger. The second game uses a separate control map, scene, assets and scripts.
- `tests/check.js` and `tests/workflow.js` run with Node 22+ using `node tests/check.js`. See VALIDATION.md for browser checks.

The runtime uses browser APIs and contains no third-party runtime libraries. The standalone copy was bundled with esbuild. Prettier formatted the source. Playwright and Chromium were used externally for testing. These tools are not distributed in the kit. Only load scripts from trusted projects. They execute as JavaScript in the page.
