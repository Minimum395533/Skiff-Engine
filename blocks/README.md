# Skiff Blocks · branch review

See [Diagnostic levels and test plan](DIAGNOSTICS.md) for help with errors, warnings and suggestions.

Start the server from the repository root with `python -m http.server 8000 --bind 127.0.0.1`. Open [Blocks](http://127.0.0.1:8000/blocks/) or select **Blocks ↗** in the [game](http://127.0.0.1:8000/). Use the source project. The prebuilt Skiff.html demo is unchanged. The editor requires no package install.

## Coming from Scratch

Choose **Dash** and **Split**. Each yellow hat shows when Skiff calls a method. **Every physics step** checks input, while **When landing** lets you dash again. Green blocks combine conditions. The blue input inside **not** checks a named action, so changing the key binding still works. A **return** ends this call only. Motion uses pixels per second and negative Y points up.

On screens wider than 1220 pixels, select **Motion**. Drag **set velocity** to the purple line under **When created**. Check the new line in JavaScript, then Undo. Escape cancels a drag. Click a palette block to choose a destination and edit its values. **Events** finds an existing stack or creates its method. On smaller screens use **＋ Add block** in the target stack.

## Five-minute review

1. **Edit a block.** Choose Dash. Change 800 to 650 and select Apply. Inspect the num call in Split. Only that number should change. Select action to see named buttons and current bindings. Switch to Move to see a vector action.
2. **Edit the code.** Multiply the second setVelocity argument by 0.75. Click the line to see its block. Click the last multiplication symbol, then Keep only d.y * this.dashSpeed. Undo and redo. Try an incomplete expression. The last valid blocks dim, saving stops and the draft stays editable.
3. **Build a behavior.** In scripts.js use the plus by Behaviors. Name the class LandingNote, choose When landing, then Add block. Search for Log landing. Insert it. Select Attach behavior, read the proposed change, then apply. This targets both demo rooms. The new exported class lives alongside Dash so the existing namespace import finds it.
4. **Test the saved game.** Select each changed module and choose Save JS. The built-in examples open as copies. Put both downloads in a separate local copy of demo/ under their original filenames. Reload the game. Landing should write one message to the inspector. The editor never executes the source being edited.
5. **Open your files.** Open JS accepts multiple modules. For project-aware demo editing, select scripts.js and project.js together. Open copies uses downloads. When available on localhost, Open for local editing asks the browser for file handles and allows writes to those chosen files. If an outside edit is detected at save time, compare versions, download the draft separately or load the disk version. Undo restores the draft. Keep backups when testing. Unsaved edits live in memory only.

**Keyboard** — Tab and Enter operate the picker, event and statement controls. Ctrl or Command with Z undoes, Shift Z redoes, and S saves the current module. The ••• menu moves adjacent expression statements, inserts before a statement or removes it. Use Code for structural changes that involve scope or comments.

## Implementation boundaries

- The editor recognizes top-level classes extending a named ScriptNode import from engine/game.js or engine/node.js, including aliases. The JavaScript file is the source of truth. A syntax tree with source offsets drives the controls. The original text is retained. No code is generated during a no-op save. The JS card count describes the selected view, not total project coverage.
- A JavaScript card keeps unsupported syntax editable. Module-level imports, helpers and project declarations are available under Module code. Expression chips can also open a source editor. Unsupported dialects and syntax errors remain text drafts. Resolve syntax errors before saving. Only UTF-8 input is supported.
- The toolbox offers guided templates with editable previews. It extracts common demo settings, actions, scene names, actor children, clips and assets statically. Unknown dynamic registries, full type inference, exhaustive method coverage and runtime manifests are outside this build. Some templates assume the example component names. Check custom projects in Code. Scope-aware rename is conservative and can reject otherwise safe changes.
- Palette drops target statement boundaries in braced stacks. Use the ••• menu to reorder existing statements. Loose blocks are unsupported. Standalone history is per file. See [project mode](../PROJECTS.md) for cross-file undo, archive saving and preview. Actor attachment targets the shipped helper structure and requires an exported class. There is no atomic multi-file save, automatic merge, continuous external-file watcher or live execution of edited code. Reopen external changes or use the handle-backed save check. Real device tests of native file permissions and user studies with beginning developers are outstanding.
- The [design](../blocks.md) records the broader target. This branch is a review build. [API](../API.md) and [examples](../beginners.md#function-cookbook) cover runtime behavior.

## Repeat the tests

Run from the repository root.

```sh
node tests/check.js
node tests/blocks.js
python -m pip install playwright
python -m playwright install chromium
python tests/blocks-browser.py
python tests/browser.py
```

Set CHROME to an installed Chromium executable to override Playwright’s default. Set CAPTURE to a directory to write seven screenshots during the blocks browser run. The original browser suite overwrites tests/studio.png. Run it in a disposable checkout if you want the tracked screenshot unchanged.

| Check | Observed in the review environment |
| --- | --- |
| Source preservation | 20 JS modules round-tripped byte-for-byte. The restored project passed 59 engine checks. UTF-8 BOM, mixed syntax, comments, CRLF and opaque tagged templates were tested. |
| Behavior parity | 360 ticks per keyboard and simulated controller path. Compared position, velocity, input edges, collisions, landing, room transitions, shard count and player identity. The 650-speed edit matched a handwritten 650 reference and differed from the default. |
| Browser workflow | All six demo behaviors showed zero fallback cards in their class views. Edited 800 → 650, inserted a 0.75 multiplier in code, removed it visually, recovered from a syntax error, added a setting and registered LandingNote. The saved module pair logged exactly one landing in a fresh test game. |
| Data safety | The browser preserved an imported file byte-for-byte without executing its test side effect. A simulated file handle detected an outside write and preserved the draft in undo. Tested a 390 px viewport in desktop Chromium. |
| Original demo | Keyboard route collected two shards and transferred to Dusk. Two 800 × 450 benchmark samples ran at 58.54 and 60.00 FPS with zero dropped steps on the test host. This measures the game separately from the editor. Physical controller verification is still open. |

The Node tests require no dependencies. The editor-only [parser bundle](vendor/parser.mjs) includes Acorn, eslint-scope and estraverse. See [licenses](vendor/LICENSES.txt). To rebuild, install acorn@8.19.2, eslint-scope@9.1.3, estraverse@5.3.0 and esbuild@0.28.2 in a temporary directory. Create deps.js with `export {parse} from "acorn"; export {analyze} from "eslint-scope";` and run `npx esbuild deps.js --bundle --format=esm --minify --outfile=parser.mjs`. Copy the output and updated notices to blocks/vendor/.

## Building from a blank behavior

Choose **Build…** below any stack. Filter for **If**, then pick **And**. Use **Actor · grounded** on one side and **Read · pressed** on **Action · jump** on the other. In the new stack, build **Set variable**, select **Actor · vy**, then **Negative** of the number 470. Use **••• → Build value** to replace a statement input. The preview shows exactly what will be inserted.

Use **My block** to define a helper and **Return value** to send a result back. Search for **Call** to use it. **Repeat** provides a scoped counter. A **Listen** body receives data and sender. While loops include a visible break at first to avoid locking up a frame. Make sure each iteration approaches termination before removing the break. API entries are grouped by receiver. Select components that exist on the target.

Run `CHROME=/path/to/chromium python tests/build-browser.py` with Playwright installed. This builds all six reference behaviors using the UI in an empty module and runs the download in an isolated copy of the demo. It checks two 360-tick traces, direction fallback, airborne restrictions, tags, pickup ownership, both gate destinations, a helper, a loop and a timer callback. The fixture supplies project registration. **Attach behavior** can target unique literal actor IDs in data-based registries using the demo helpers. Computed registries still require Code.

The API list is curated. Types are partially checked. The editor cannot guarantee termination, resolve arbitrary runtime IDs, migrate every call when a signature changes or infer the meaning of every imported expression. A zero JavaScript-card count measures display coverage.
