# Portable projects · review guide

Run `python -m http.server 8000 --bind 127.0.0.1` in the repository root and open [Project mode](http://127.0.0.1:8000/blocks/#project). Or launch from **File** on the demo page. The standalone [module editor](http://127.0.0.1:8000/blocks/) also offers New and Open under File. Use a current browser with modules, import maps and module workers.

## Try a complete edit

1. In the platformer project, select Dash. Change 800 to 650. In Code, confirm the new default. The project title gains a dot.
2. Choose **Studio** inside the project editor. Select Dash in the tree and edit dashSpeed. Tab out and review the old and new values before choosing **Apply reviewed value**. Try editing the hero's X in bay. This placement edit should leave dusk unchanged. Undo twice to walk back across both modules. Activity in the separate landing-page demo stays temporary.
3. Choose **File → Download ZIP copy**. Use **Open Project** to open the ZIP and review its entry point. Click **Open for editing**. Opening reads source without starting the game. Choose **Play** to run a disposable snapshot. Only run games from trusted sources. Click the canvas for controls. Close the preview to stop it.
4. Choose **Export Game**. Open the offline HTML directly. For the web ZIP, extract and serve its directory over HTTP. Try both builds with keyboard input and verify that the editor is absent. Keep the editable ZIP.

**Save Project** and Ctrl/Cmd+S package all modules and assets. Shift adds Save As. The standalone editor keeps per-module shortcuts. **Save JS** exports just the selected module. It cannot save other project changes. Open ZIP for local editing uses file handles where available. The editor checks for an external change before writing and verifies the written bytes. Other browsers request a download. Check that your download completed. A downloaded copy cannot confirm disk replacement.

**Recovery copies** live in this browser's IndexedDB, per session. Editing schedules a snapshot after 600 ms of inactivity. Downloaded copies retain local recovery. A verified disk save of the current revision clears its recovery entry. Storage can be unavailable, cleared or evicted. Keep backups. Syntax errors can be saved separately with Save Draft As. Repair errors before playing or exporting.

## Format

A standard ZIP contains a root project.json. One enclosing folder is accepted. A missing manifest opens a setup wizard to choose the entry module. Unknown format versions offer a file listing only. Format 1 requires a title, engineVersion and relative entry path. File roles are optional.

```json
{
  "formatVersion": 1,
  "title": "Glass Harbor",
  "engineVersion": "0.2.0",
  "entry": "demo/main.js",
  "files": { "project": "demo/project.js", "behaviors": ["demo/scripts.js"] }
}
```

Preserve the runtime folder and existing relative paths. The archive contains source and original assets. Studio history, local settings, preview state and disk handles stay out. File contents survive a no-edit round trip. ZIP metadata and empty folder entries may change. The ZIP worker accepts conventional single-disk stored or Deflate entries with UTF-8 paths. Review limits are 4,096 entries, 64 MiB per file, 128 MiB compressed or expanded overall, with additional path and expansion checks. Encrypted, linked and ZIP64 projects are unsupported.

## Review boundaries

- Blank, Glass Harbor and Catch demonstrate different layouts. The blank script file is a starting point. Project wiring for custom registries still requires Code. Script classes use the [behavior API](API.md#write-and-attach-a-behavior). The project editor derives Blocks from the current JavaScript.
- Inspector persistence handles uniquely mapped primitive literals in the supported helpers, including demo room positions and shared behavior defaults. Arbitrary computed properties, transient values and ambiguous mappings stay temporary. The embedded Studio expects engine/view.js and the standard mount call. The demo shell has platformer-specific labels.
- Project undo tracks source revisions and resource changes. Adding a new module and changing disk destinations are outside the undo history. Renaming under assets/ updates direct literal assets.load references. Computed references, arbitrary fetch calls and external dependencies need manual review.
- Export follows local ES module imports and recognized literal asset calls. It does not bundle arbitrary web pages, servers or package registries. Nonliteral imports and script assets have restrictions. The offline build embeds resources and can require extra memory. Web export requires a static server. Play and Studio run scripts in a sandboxed iframe. Exported games are executable documents.
- Browser tests simulate writable file handles. Native permission dialogs, real controllers, mobile storage limits, audio policy and large archives still need physical device review.

## Verification

Run `node tests/projects.js` and `node tests/blocks.js`. With Python Playwright installed, run `python tests/projects-browser.py`, `python tests/build-browser.py` and `python tests/blocks-browser.py`. Set CHROME to a local Chromium executable if needed. The project browser test covers the ZIP round trip, play, inspector, grouped undo, both exports, asset rename, draft recovery, conflicts and malformed input.

The editor bundles inflateSync and zipSync from fflate 0.8.4 under the [MIT license](blocks/vendor/fflate-LICENSE.txt). Rebuild by re-exporting these two functions in a temporary module and bundling with esbuild using --bundle --format=esm --minify. The game builds do not require the ZIP library.
