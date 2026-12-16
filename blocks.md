# Skiff Blocks · design proposal

**Status** — [Review build, setup, test results and remaining limitations](blocks/README.md). This document describes the full design target. The runtime continues to use ordinary JavaScript.

**Design test** — A new author can add a rebindable dash without knowing a method name. A JavaScript author can open the resulting file, change the behavior, and return to blocks without cleaning up generated wrappers or recovering lost comments.

[Beginner lesson](beginners.md) · [Existing API](API.md) · [Behavior source](demo/scripts.js) · [Actor and input definitions](demo/project.js)

## One program with two ways to edit it

The project’s ordinary ES module is the saved program. The existing Skiff runtime continues to load it. No block runtime, hidden behavior file, generated base class, mandatory IDs in comments, or extra build step. An optional local layout file can remember which sections are collapsed and where a user was looking. Deleting it must have no effect on code, execution or conversion.

Three views share one editing session. **Blocks** shows the structure as editable statements. **Code** shows the source. **Split** highlights the same statement on both sides. Selecting a variable highlights its definition and uses in the same scope. Editing either side updates the other after a valid edit. Saving once saves the same file.

The central distinction is between **preserving a program** and **understanding every construct visually**. Every valid JavaScript module supported by the parser must survive a round trip. Common expressions and Skiff operations get structured blocks. Unrecognized syntax becomes an editable JavaScript block carrying the exact original text, visible in place. The editor must report how much remains in JavaScript. Never present an opaque region as fully translated.

## What a beginner sees

Start with the player selected in the scene tree. The author chooses **Add behavior**, names it Dash, and picks **Run every physics step**. Beside each empty slot, a plus button opens choices that fit. Typing is optional except when inventing names or literal text.

| User intent | What the editor offers | What the user can learn without memorizing it |
| --- | --- | --- |
| Do this when I land | Events → Ground → Land | Preview shows `onLand(hit)` and a contact object. |
| Check a button once | Input → Button → Just pressed → dash | The picker shows keyboard and pad bindings together. Holding is a separate choice. |
| Aim | Input → Direction → move → Unit direction | A small arrow explains diagonals and zero input. |
| Change speed | This actor → Body → Set velocity | Two numeric sockets labeled horizontal and vertical, both in px/s. Up uses negative y. |
| Remember a value | Variables → This behavior → New boolean | The editor offers behavior, actor, room or session and explains when each resets. |
| Reuse a setting | Settings → dashSpeed | Show the current override, shared default, minimum and unit. |
| Find a sibling | This actor → Children → Jump | Show the real child name, type and the scenes where it exists. |
| Pick an asset or destination | Project → Images, clips or scenes | Show registered IDs and previews. Missing IDs stay visible until repaired. |

Clicking a socket lists compatible values, recent choices and an example. Search should accept everyday words such as “floor,” “boost,” “button down” and “wait.” Each choice has a plain-language description, the exact JavaScript it represents, its expected result, and a link to the relevant [example](beginners.md#function-cookbook). Keyboard navigation must offer every drag action. Use text and shape as well as color to distinguish expressions, actions and events.

Use static project records and an explicitly provided project manifest to populate choices. For computed definitions, offer a trusted running project’s read-only catalog or manual selection. Opening an unfamiliar source file must never execute it just to build menus. If information is unknown, say so. Preserve an existing dynamic expression instead of guessing an action or actor.

## A two-way example using the shipped Dash class

Open [demo/scripts.js](demo/scripts.js) and select Dash. The file also defines other classes and helper functions. Leave those intact. The following is the source of the selected class. Its num and str helpers are already in that module.

```js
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
```

The visual editor should present the following cards in this order. Nesting represents JavaScript scope. The displayed words need no extra runtime logic.

| Card | Visible contents | Preserved code detail |
| --- | --- | --- |
| Settings | Speed 800, button action dash, direction action move | Keep the original num and str calls. |
| Created | Set this behavior’s canDash to true | An instance field, independent for every player. |
| Fixed update, first statement | Return if **either** the configured action was not just pressed **or** canDash is false | Keep the early return, short-circuit order and computed key. |
| Fixed update, second statement | Make local d from the configured direction’s unit vector | Preserve let. Later code reassigns d. |
| Fixed update, third statement | If both components are zero, assign d a horizontal direction using facing or 1, with y equal to 0 | Preserve the logical OR fallback, including its behavior for zero. |
| Fixed update, fourth statement | Set this actor’s velocity to d.x × dashSpeed and d.y × dashSpeed | Keep the method receiver and argument order. |
| Fixed update, last statement | Set canDash to false | Keep this after the velocity call. |
| Landed | Set canDash to true | A landing restores the charge. No extra reset every tick. |

**Blocks → code.** Select the shared Speed setting and change 800 to 650. The only source edit should be the number inside `num(800)`. The result is `dashSpeed: num(650),`. Keep comments, indentation, quote style, surrounding helpers, line endings and unrelated classes byte-for-byte. An instance override of 550 still wins. The editor must show that override and offer an explicit choice between changing the recipe or the placement.

**Code → blocks.** In the same file, change the velocity call’s second argument to `d.y * this.dashSpeed * 0.75`. Reopen Blocks. The vertical socket now shows an extra multiplication by 0.75. The horizontal socket is unchanged. A straight-up dash at speed 650 requests vy = −487.5 before gravity. Remove that last multiplication using the block editor. The source should once again contain the original expression.

**A new behavior from an empty file.** Choose the existing ScriptNode import, a class name, the Land event and a call to the game log. The output should be ordinary Skiff code.

```js
import { ScriptNode } from "../engine/game.js";

export class LandingNote extends ScriptNode {
  onLand(hit) {
    this.game.log("Landed on " + hit.entity.name, this);
  }
}
```

Save it as demo/LandingNote.js. Offer a separate, previewable edit to register and attach it. In the current demo, re-exporting LandingNote from demo/scripts.js makes it visible through the namespace import in demo/project.js. Add `behavior("hero", "LandingNote")` to the player recipe. Verify that it logs once on landing. If the project uses a different registry, ask the author to select the insertion point. Never silently change shared actor definitions.

## Block vocabulary and API coverage

Each row is a palette category. Generate method blocks from a versioned catalog. Each catalog entry needs an owner type, method or field, argument names and types, units, optional values, return type, side effects, allowed contexts, source pattern, aliases, example and documentation target. Test the catalog against the engine exports and the [cookbook](beginners.md#function-cookbook) on each release.

| Palette | Starter choices | Contract |
| --- | --- | --- |
| Events and time | Creation, enable, disable, fixed step, render frame, collisions, land, leave ground, scene exit/enter, destruction, timers, subscribe, emit and unsubscribe | [Order and scope](API.md#order-and-scope) |
| Values and flow | Literal, list, object, variable declaration, assignment, comparisons, arithmetic, boolean logic, if/else, early return, loops, call, function, class and import | [Behavior structure](API.md#write-and-attach-a-behavior) |
| Actors and rooms | Find, create, attach, inspect children, reparent, destroy, transform, instantiate, persist, load and switch | [Scene data](API.md#data-shared-actors-and-transfers) |
| Controls | Named snapshots, context, bindings and profiles. Offer vector components only for vectors. | [Input](API.md#controls-and-movement) |
| Physics | Velocity, force, impulse, grounded, layers, masks, triggers, one-way ignore, ray, sweep and overlap | [Bodies and contacts](API.md#bodies-and-contacts) |
| Presentation | Sprite, clip, state, camera, tiles, path, follower, resources and audio | [Media](API.md#presentation-paths-and-resources) |
| Diagnostics | Log, pause, resume and step in the appropriate host context | [Game lifecycle](API.md#make-a-game) |

For example, a velocity block has receiver PhysicsBody2D, name setVelocity, two numeric arguments x and y, units px/s, and no output socket. Lower it to a normal method call on the selected receiver. Match an existing call only when its receiver and signature are compatible. A user-defined object with another setVelocity method gets a generic call block until its type is known. Exclude internal engine update calls from beginner menus.

## How conversion works

1. **Parse without running the module.** Use a standards-compatible JavaScript module parser with token ranges, comments, original source slices and syntax diagnostics. Retain raw bytes, encoding, line endings and a table converting parser offsets to byte offsets. Preserve any leading byte-order mark. Reject unsupported encodings with a clear message before editing.
2. **Resolve names.** Build lexical scopes for imports, exports, classes, fields, parameters, locals and closures. Track aliases and shadowing. Identify Skiff types from resolved imports and project declarations. A method name alone is insufficient.
3. **Project syntax into blocks.** Map each recognized syntax node to a block that points back to its original range and revision. Represent expressions as nested sockets and statements as ordered lists. Store declaration kind, operator, grouping, optional chaining, spread, computed access, async behavior and attached comments. Keep source order even when two operations look mathematically interchangeable.
4. **Handle unknowns explicitly.** A valid but unsupported expression becomes a JavaScript expression socket. An unsupported statement or declaration becomes a JavaScript card in its original scope. Keep the original text, bindings and position. Offer Edit code at every such card. If moving or renaming could alter a closure, private field or unresolved reference, block the structural change and explain where to edit the source.
5. **Apply the smallest edit.** For a literal, replace its token only. For a structural edit, print the smallest affected subtree, preserving untouched child slices. Match surrounding indentation, quotes and semicolon use for new code. Insert parentheses when precedence requires them. Keep comments with their owner. If comment ownership is ambiguous, show the diff before saving.
6. **Validate before committing.** Reparse the proposed full module and compare its structure with the intended edit. Check identifiers, scope bindings, evaluation order, required sockets and known Skiff types. Show a focused diff. If validation fails, retain the prior file and editable draft. Never write placeholder values just to make a file parse.
7. **Synchronize.** Store one revision identifier per file. Every block edit carries its base revision. When text changes, parse again and reconcile selection using scope, surrounding syntax and ranges. If an external change overlaps a pending edit, show both versions and require resolution. Undo returns the exact old source and selection. Group related file changes into a single undo action.

An unchanged Code → Blocks → Code cycle returns the original bytes, even for files the editor only partly understands. A new Blocks → Code → Blocks cycle must restore equivalent structure, values and scope bindings. Formatting is not a reason to rewrite an imported file. Only explicit edits may alter its behavior. Never introduce a block interpreter, numeric dispatch table or hidden state machine into a user’s source.

### Failure cases to design around

| Input or edit | Required behavior |
| --- | --- |
| Incomplete `if (` while typing | Keep the draft. Mark the last valid block view stale and disable conflicting edits until parsing succeeds. |
| `this.input[this.action]` | Show a setting reference. Do not replace it with a fixed action name. |
| A side-effecting call inside short-circuit logic | Preserve order, receiver and number of evaluations. Do not evaluate either branch for a preview. |
| User renames a local that shadows another variable | Rename only references resolved to that declaration. Reject accidental capture. |
| Unsupported generator, tagged template or unfamiliar third-party call | Preserve verbatim or show a generic call. Keep neighboring statements editable. |
| Prettier reformats the open file on disk | Reparse the new revision. Never apply stale byte offsets. |
| Removed action or missing actor | Mark the original reference unresolved, show its source and offer replacements without auto-selecting one. |
| Direct code edit adds an unsupported dialect | Preserve the entire file in code view and explain the parser limit. Never discard text. |

## Delivery sequence and acceptance

1. **Read-only projection.** Parse all shipped modules without executing them. Open Move, Jump, Dash, Pose, Collect and Gate as structured blocks. Count opaque regions. Gate release on zero opaque regions in those six behavior bodies and byte-identical no-op saves across the repository.
2. **Bidirectional editing.** Implement literal, operator, socket, ordering, scope and comment edits with a unified undo history. Run the two Dash edits above both ways. Include fixtures for comments, Unicode, CRLF, missing semicolons, nested scopes, computed keys and mixed code cards. Require a clean second round trip after each edit.
3. **Guided creation.** Add context menus, typed choices, examples and explicit registration previews. Have a beginner create LandingNote, bind a dash, change one instance and inspect the generated source without a method-name lookup. Record every point where the user has to guess a name, unit or required argument. Fix those gaps in the catalog.
4. **Behavior parity.** Run the [engine checks](tests/check.js) and [workflow](tests/workflow.js) against original and regenerated copies in isolated test projects. Compare tick-by-tick position, velocity, action edges, event order, dash availability, shard count and persistent identity relationships. Compare the edited dash with a handwritten 650-speed reference. Exercise invalid drafts, concurrent edits and restoration from undo.

**Ready for use** means an author can switch views at any valid edit, save ordinary runnable JavaScript, reopen it with no editor metadata, and continue editing. The first release must disclose any syntax still represented as code cards. A file with opaque cards is preserved, but it is not fully editable through structured blocks.
