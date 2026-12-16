# Finding and fixing problems in Blocks

Select **Checks** or the issue count in the footer. A plus sign means there are other levels to review. The list covers open modules, with errors first. Select a message to open the file at the relevant line in Code. You can also switch back to Blocks to make the repair. The editor checks again as you edit.

| Level | Example | What to do |
| --- | --- | --- |
| Error | A velocity input is text, or a loop resets its own counter. | Supply two numbers or use a separate variable inside the loop. A rejected visual edit leaves the previous source intact. |
| Warning | A block follows a return in the same stack. | Move the block above the return if it should run. You can keep editing and testing. |
| Suggestion | A local variable is never read. | Check whether another block should use it. You can ignore the suggestion. |

JavaScript stays editable even when it contains errors. On the project-files branch, errors in any open module block running the project, opening it in Studio and exporting a game. Use **Save Draft As** to keep a repair copy. Resolve errors and check again before sharing a playable build.

## What gets checked

- **Variables and deletion** – Keep declarations used in nested callbacks, including ones hiding another variable with the same name. Check that deleting a block keeps adjacent statements separate. Replace references before deleting their definition.
- **Movement and lists** – Check known values, including choices and arithmetic, for incompatible types, nonfinite numbers and zero divisors. Use a list for list operations.
- **Loops** – Check counter direction, changes to the counter or limit, and obvious missing exits. For a conditional loop, confirm that the condition can change on every path.
- **Events and engine names** – Reserve engine members and helper names. Use contact data in the matching event. Register listeners once during creation. Use the guarded audio and map blocks when a component may be missing.

## Diagnostic plan and verification

1. Parse without running game code. Use the syntax error location when parsing fails. Otherwise inspect scopes, control flow and known values. Reuse results until the document changes.
2. Reject newly introduced errors before applying a visual edit. Keep warnings and suggestions advisory. For a new rule, include a failing example and a valid example, then verify that correcting the problem clears the finding.
3. From the repository root run `node tests/diagnostics.js`. Run `python tests/diagnostics-browser.py` with Playwright and Chromium installed. Set `CHROME` to the browser executable if needed. Verify source preservation, line navigation, recovery and, where available, project gates. Run `python tests/build-browser.py` to compare visual gameplay with handwritten code.

Checks are conservative. Some intentional JavaScript patterns can trigger them. Values supplied at runtime, indirect calls and complex loop exits can escape analysis. A clear list cannot guarantee termination or correct gameplay. Future work should prioritize testing more conditional paths and evaluating an execution budget for imported scripts.
