# Validation record · Skiff 0.2

**46 acceptance cases passed against the listed scenarios. T40 remains blocked on physical controller verification.** This is a tested development build. Full baseline conformance remains unverified. The original procedures and tolerances are in Platformer_Engine_Specification.md, section 19. Each numeric Node result corresponds to the T number. Sixteen additional Node regressions have descriptive names and are counted separately.

## Reproduce

1. Run `node tests/check.js` from the kit root. Node 24.24.0 was used. No install is needed. A failure prints the check and stack, then the process exits with a nonzero code after the remaining checks.
2. For browser automation, install Python 3 and run `python -m pip install playwright`, then `python -m playwright install chromium` and `python tests/browser.py`. Optionally point the CHROME environment variable at an existing Chromium executable. The harness starts a loopback server, uses a fresh browser profile, writes tests/studio.png and prints results. It grants autoplay for the sample. Audio assertions test browser playback state. Speaker output was not assessed.
3. For a manual benchmark, start the server in README.md and navigate to tests/bench.html. Wait for two output records under the viewport. The benchmark uses the same rendering and physics modules without the debug UI.
4. See tests/results.txt, tests/browser-results.txt and tests/studio.png for captured evidence. The browser keyboard route feeds real keyboard events with controlled frame timestamps. Timing measurements run separately with native requestAnimationFrame. The Node gamepad route supplies synthetic browser-style axes and button states.

## Acceptance matrix

| Case | Result | Evidence observed |
| --- | --- | --- |
| T01–03 | Pass | (120, −60) after one second at all three render rates. Gravity produced y 610 and vy 1200. |
| T04–06 | Pass | Friction reached 60 then stopped at zero. Cap 200 and mass-two impulse 50. |
| T07–08 | Pass | Floor held at y 84 with one land. Upward pass, return landing and ignored ledge worked. |
| T09–10 | Pass | Trigger enter/stay/exit sequence and same-step enter/exit, unchanged velocity. |
| T11–13 | Pass | 1 px wall stopped the body at x 50. Filter change took effect. Two pairs yielded one land. |
| T14–15 | Pass | Rider advanced 120 px. Rays hit at 10 and 60, exclusions and overlap filters worked. |
| T16–19 | Pass | Rebind, diagonal, opposing keys, shared edge across catch-up and cleared input all passed. Browser reloaded with X bound and moved on X. |
| T20–22 | Pass | Distinct contexts, restored dash, per-instance edits, behavior removal, priority and lock release. |
| T23–25 | Pass | Independent prefab references and nested state. Exact JSON round trip. Duplicate IDs and cycles rejected without replacing the game. |
| T26–27 | Pass | Frames changed at six-step intervals. Completion once. Frame sizes changed independently of collider width. |
| T28–30 | Pass | 100 px in two seconds, waits and reverse/closing traversal. Wall limited actual distance to 54 px. |
| T31 | Pass | Pause froze time and countdown. Step advanced exactly one tick. Resume continued. |
| T32 | Pass | Chromium selected Dash, edited speed to 950, stepped with overlays, exported matching JSON and displayed animation frame and live right input. |
| T33–34 | Pass | Surviving listener received exit. Timer and subscribers were removed. Ten transitions preserved session state. |
| T35–36 | Pass | Tile query and support changed after cell removal. Camera followed and round-tripped a point. |
| T37 | Pass | Generated one-second sample played, paused, resumed and stopped at zero. Volume read back as 0.4. |
| T38 | Pass | Independent blank and Catch projects loaded. Catch collected a drop and moved to its wall while the demo remained unchanged. |
| T39 | Pass | Deliberate exception isolated the script and identified hero and oops in the log. |
| T40 | **Blocked** | Keyboard and simulated pad both collected two shards and reached dusk. No physical controller connected to the test environment. |
| T41 | Pass | Two measurements below using the published scene. |
| T42 | Pass | The API guide counter, filtered ray, trigger query and movement scripts executed through the JS API. |
| T43 | Pass | Separate speed overrides and a replacement script produced 12 px/s on only one player. |
| T44 | Pass | Changed shared behavior and image ID appeared in both levels with separate instances and retained opacity overrides. |
| T45 | Pass | Same object, health, dash state, animation elapsed time, timer and velocity. Spawn applied. One exit and one enter without recreation. |
| T46 | Pass | Staged tree had no activity. Only the chosen scene received updates, contacts and timer advancement. One live player after transition. |
| T47 | Pass | Failed load, invalid spawn and duplicate key left the original actor intact. Destroying it allowed a fresh actor on the next transition. |

### Physical test for T40

Use localhost with a standard controller. Click the canvas and press the bottom face button. Check that the left stick returns to zero, an upward-right aim normalizes, the bottom face button jumps and the right shoulder triggers a single dash. Collect both shards and enter the gate. Rebind dash to a different pad button, confirm the original button no longer fires, reload and repeat. Inspect Dash and verify that unplugging the controller stops movement. Record the browser, OS, controller model and result before marking this case passed.

## Benchmark

Linux x86-64 guest, Intel Xeon Platinum 8573C reported by the guest, headless Chromium 158.0.8127.0, Canvas 2D, 800 × 450 logical pixels. GPU acceleration was not independently verified. The scene has 100 static solid colliders and 20 moving dynamic bodies, all 20 animated. Each run warms up for 30 frames then measures 120 frame intervals. Fixed time is the mean of the last completed simulation tick on sampled frames that advanced physics. It excludes drawing. FPS includes rendering and browser scheduling.

| Run | FPS | Mean sampled fixed tick | Dropped steps |
| --- | ---: | ---: | ---: |
| 1 | 58.54 | 5.96 ms | 0 |
| 2 | 59.51 | 2.72 ms | 0 |

Results vary with host contention. These values describe this environment only.

## Developer walk-throughs and polish

- **Author a player**. Added Counter without engine edits, varied movement and jump per placement and replaced one movement script. A JSON round trip exposed an undefined script property on plain nodes. The builder now omits it. A later isolation check led to copying project definition registries once per game.
- **Tune a dash**. Selected the behavior, changed speed, stepped and exported. Brought selected nodes into view, added focus return on Enter, marked derived state read-only and kept the binding labels in sync after reload. Short input edges now leave a brief visual indication.
- **Play both input routes**. At the original final block a 470 px/s jump had almost no clearance. The demo block is now 72 px high. The test waits until clear before a horizontal boost, which sets vy to zero. Both simulated routes finished with two shards, and Chromium repeated the keyboard route.
- **Debug a lift**. An upward platform originally detected its own rider as a blocker. The sweep now excludes carried bodies while sweeping each rider independently against the ceiling. A regression verifies the stop position, retained support and blocked event.
- **Move between scenes**. Repeated transitions, failed a spawn, destroyed the player and created a new one. Initial support is sampled before fixed scripts, so a character standing at a destination can jump on the first input tick.

The comparison used published workflows. [Godot debugging tools](https://docs.godotengine.org/en/stable/tutorials/scripting/debug/overview_of_debugging_tools.html) informed live collision visibility and runtime metrics. [Unity Game view](https://docs.unity.com/en-us/engine/6000.0/manual/unity-editor/editor-windows-views-reference/game-view) informed game focus and the separation of play controls from editing. No comparative performance claims or side-by-side engine runs were made.

## Limits

- Physical gamepad testing remains open. Browser checks used desktop Chromium. Other browsers and mobile devices are unverified. The example expects keyboard or standard controller input. Local file storage and controller discovery can differ under file URLs. Use localhost for repeatable testing.
- This implementation requires top-level persistent actors under an invertible scene root. Keep physics ancestry unrotated and unscaled. Move an actor subtree as a unit. Additional scene-local children should be attached to the scene root. Refresh external references on transfer.
- The physics model is translational and axis-aligned. Dynamic solids resolve sequentially. Swept trigger testing uses the relative start-to-end segment for a tick. A route that changes direction several times within one tick can miss an intermediate crossing. Avoid extreme per-tick displacements, impossibly tight spawns and circular dependencies among moving bodies. Extremely short paths and animations have iteration guards. No general rigid-body simulation is claimed.
- The inspector exports editable fields. Use source data for full prefab or scene persistence. Arbitrary script fields are read-only in the inspector. Expose settings or use JSON-compatible vars for live editing. Event and scene code runs as trusted JavaScript.
- Advanced optional roadmap features, including visual scene editing, networking, save slots and mobile distribution, were excluded. The standalone HTML simply packages the same browser demo.
