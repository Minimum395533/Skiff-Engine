import { diagnose, validateEdit, removeStatement } from "./diagnostics.js";
import { studioPreview, authoredEdit } from "./inspector.js";
import { encode, inspect, locate as locateArchive, same } from "./archive.js";
import {
  metadata,
  processZip,
  starter,
  getBytes,
  safeName,
  storeDraft,
  downloadFile,
  collision,
} from "./project.js";
import { player, sandbox } from "./player.js";
import {
  checkName,
  freshTemplate,
  vocabulary,
  symbols,
  compile,
} from "./builder.js";
import {
  Editor,
  read,
  walk,
  patch,
  rename,
  binding,
  insertIn,
  indent,
  decode,
  slice,
  literal,
  newline,
  register,
  attachmentTargets,
} from "./model.js";
import { hooks, params, actions, docLinks } from "./catalog.js";
const $ = (id) => document.getElementById(id),
  code = $("code"),
  main = document.querySelector("main"),
  dialog = document.querySelector("dialog"),
  content = $("content");
const make = (p, tag, css = "", label = "") => {
  const el = document.createElement(tag);
  el.className = css;
  el.textContent = label;
  p.append(el);
  return el;
};
const div = (p, c, label) => make(p, "div", c, label);
const btn = (p, label, fn, css = "", hint = "") => {
  let b = make(p, "button", css, label);
  b.title = hint;
  b.onclick = (e) => {
    e.stopPropagation();
    safe(fn);
  };
  return b;
};
const option = (p, key, label = key) => {
  let o = make(p, "option", "", label);
  o.value = key;
  return o;
};
const status = (s, bad = false) => {
  $("status").textContent = s;
  $("status").className = bad ? "bad" : "";
};
async function safe(fn) {
  try {
    await fn();
  } catch (e) {
    if (dialog.open) {
      $("error").textContent = e.message;
      $("error").scrollIntoView({ block: "nearest" });
    } else status(e.message, true);
  }
}
function modal(title) {
  $("heading").textContent = title;
  content.replaceChildren();
  $("error").textContent = "";
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
$("cancel").onclick = () => dialog.close();
function field(label, value = "", multi = false) {
  const l = make(content, "label", "", label),
    i = make(l, multi ? "textarea" : "input");
  i.value = value;
  if (multi) i.rows = Math.min(11, Math.max(3, value.split("\n").length + 1));
  i.spellcheck = false;
  return i;
}
function select(label, entries, value) {
  const l = make(content, "label", "", label),
    s = make(l, "select");
  for (let [key, title] of entries) option(s, key, title);
  if (value !== undefined) s.value = value;
  return s;
}
function confirmBtn(label, fn, focus) {
  const b = btn(div(content, "actions"), label, fn, "primary");
  if (focus) {
    focus.focus();
    focus.select();
    focus.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        b.click();
      }
    };
  }
  return b;
}
function link(group) {
  let a = make(content, "a", "note", "See example ↗");
  a.href = "../beginners.md#" + docLinks[group];
  a.target = "_blank";
}
let files = new Map(),
  file,
  ed,
  selected,
  focusNode,
  activeMethod,
  opaque,
  view = "split",
  rev,
  offsets = [],
  recent = [],
  manifest = {};
const text = (n) => slice(ed.doc.source, n);
const current = () => ed.doc?.classes.find((c) => c.id.name === selected);
function addFile(name, s, handle = null) {
  files.set(name, {
    ed: new Editor(s),
    saved: s,
    handle,
    selected: name === "scripts.js" ? "Dash" : "",
  });
}
function choose(name) {
  if (file) file.selected = selected;
  file = files.get(name);
  ed = file.ed;
  selected = file.selected;
  focusNode = null;
  activeMethod = null;
  $("file").replaceChildren();
  for (let [k, v] of files)
    option($("file"), k, k + (v.saved !== v.ed.source ? " •" : ""));
  $("file").value = name;
  $("filename").textContent = name;
  sync();
  $("scroll").scrollTop = 0;
}
$("file").onchange = (e) => choose(e.target.value);
const checkCache = new WeakMap();
function checks(editor) {
  if (editor.error)
    return [
      {
        rule: "syntax",
        severity: 0,
        level: "Error",
        message: editor.error.message,
        line: editor.error.loc?.line || 1,
        start: editor.error.pos || 0,
      },
    ];
  if (!checkCache.has(editor.doc))
    checkCache.set(editor.doc, diagnose(editor.doc));
  return checkCache.get(editor.doc);
}
function findings() {
  return [...files]
    .flatMap(([name, f]) => checks(f.ed).map((issue) => ({ ...issue, name })))
    .sort((a, b) => a.severity - b.severity);
}
function updateChecks() {
  const all = findings();
  const b = $("diagnostics");
  b.dataset.level = all[0]?.level || "Clear";
  const counts = ["Error", "Warning", "Suggestion"]
    .map((label, i) => {
      const n = all.filter((x) => x.severity === i).length;
      return n ? n + " " + label + (n === 1 ? "" : "s") : "";
    })
    .filter(Boolean);
  b.title = counts.join(" · ") || "No known issues in open modules";
  b.textContent = counts[0]
    ? counts[0] + (counts.length > 1 ? " +" : "")
    : "✓ Checks";
  b.setAttribute("aria-label", "Diagnostics · " + b.title);
}
$("diagnostics").onclick = () =>
  safe(() => {
    modal("Diagnostics");
    make(
      content,
      "p",
      "",
      "Errors block unsafe edits. Warnings flag possible gameplay problems. Suggestions are optional. Select a finding to see the code.",
    );
    const all = findings();
    if (!all.length)
      make(
        content,
        "p",
        "",
        "No known issues in open modules. Test your game to check runtime behavior.",
      );
    for (const d of all) {
      const b = btn(
        content,
        "",
        () => {
          dialog.close();
          if (file !== files.get(d.name)) choose(d.name);
          switchView("code");
          const pos = ed.source
            .slice(0, d.start)
            .replace(/\r\n?/g, "\n").length;
          code.focus();
          code.setSelectionRange(pos, pos);
          cursor();
          code.scrollTop = Math.max(0, (d.line - 4) * 22);
        },
        "choice diagnostic",
      );
      b.dataset.level = d.level;
      make(b, "strong", "", d.level + " · " + d.name + " · line " + d.line);
      make(b, "small", "", d.message);
    }
  });

function sync(typing = false) {
  updateChecks();
  recordProjectChange();
  scheduleDraft();
  if (!typing) {
    code.value = ed.source;
    code.scrollLeft = 0;
  }
  let d = ed.doc;
  if (!d) {
    $("board").textContent =
      "Unable to parse this module. Use Code to repair it.";
    $("classes").replaceChildren();
    switchView("code");
  }
  if (!ed.error) {
    if (!current() && selected !== "@module")
      selected = d.classes[0]?.id.name || "@module";
    if (
      !activeMethod ||
      !current()?.body.body.some((n) => n.key?.name === activeMethod)
    )
      activeMethod =
        current()?.body.body.find((n) => n.key?.name === "onFixedUpdate")?.key
          .name ||
        current()?.body.body.find((n) => n.type === "MethodDefinition")?.key
          .name;
    rev = ed.revision;
    draw();
  }
  $("board").inert = !!ed.error;
  $("board").style.opacity = ed.error ? ".45" : "1";
  for (let id of [
    "tray",
    "define",
    "tools",
    "classes",
    "new",
    "event",
    "attach",
    "setting",
  ])
    $(id).inert = !!ed.error;
  $("undo").disabled = !(workspace ? workspace.undo : ed.undoStack).length;
  $("redo").disabled = !(workspace ? workspace.redo : ed.redoStack).length;
  $("save").disabled = !!ed.error;
  $("dirty").textContent = workspace
    ? changed()
      ? "Project changed"
      : "Project current"
    : [...files.values()].filter((f) => f.saved !== f.ed.source).length +
      " unsaved";
  for (let o of $("file").options) {
    let f = files.get(o.value);
    o.textContent =
      o.value +
      ((workspace ? f.baseline : f.saved) === f.ed.source ? "" : " •");
  }
  if (ed.error) status("Blocks paused · " + ed.error.message, true);
  else
    status(
      (checks(ed).some((d) => !d.severity)
        ? "Check errors · "
        : "●  In sync   ·   ") +
        opaque +
        " JavaScript card" +
        (opaque === 1 ? "" : "s") +
        " in selection",
      checks(ed).some((d) => !d.severity),
    );
  if (!typing) locate(current() || d?.ast);
  else paint();
}
function setSource(s, sel = selected) {
  validateEdit(ed.doc, s);
  ed.set(s, rev);
  selected = sel;
  dialog.close();
  sync();
}
function replace(n, s, explicit = false) {
  const dropsComment = ed.doc.comments.some(
    (c) => c.start >= n.start && c.end <= n.end && !s.includes(text(c)),
  );
  if (!explicit && dropsComment) {
    modal("Review comment removal");
    make(
      content,
      "p",
      "",
      "This edit removes a comment. Check the before and after source first.",
    );
    make(content, "pre", "", "Before\n" + text(n) + "\n\nAfter\n" + s);
    confirmBtn("Apply change", () => replace(n, s, true));
    return;
  }
  setSource(patch(ed.source, [{ ...n, text: s }]));
}
function switchView(v) {
  view = v;
  main.dataset.view = v;
  document
    .querySelectorAll("[data-view] button[data-view],#views button")
    .forEach((b) => b.classList.toggle("current", b.dataset.view === v));
  if (v !== "blocks") locate(focusNode || current());
}
for (let b of $("views").children) b.onclick = () => switchView(b.dataset.view);
function locate(n) {
  focusNode = n;
  if (n) {
    code.scrollTop = Math.max(
      0,
      (n.loc.start.line -
        (n.type === "ClassDeclaration"
          ? 3
          : Math.max(3, Math.floor(code.clientHeight / 44)))) *
        22,
    );
    code.scrollLeft = 0;
  }
  paint();
}
$("find").onclick = () => locate(current() || ed.doc?.ast);
function scroll() {
  for (let k of ["ink", "numbers"]) $(k).scrollTop = code.scrollTop;
  $("ink").scrollLeft = code.scrollLeft;
}
code.onscroll = scroll;
function paint() {
  const ink = $("ink"),
    s = ed.source,
    d = ed.doc;
  ink.replaceChildren();
  const lines = s.split(/\r\n?|\n/);
  offsets = [0];
  for (let m of s.matchAll(/\r\n?|\n/g)) offsets.push(m.index + m[0].length);
  $("numbers").textContent = lines.map((_, i) => i + 1).join("\n") + "\n";
  let at = 0;
  if (!ed.error) {
    const variable = focusNode && binding(d, focusNode);
    const refs = new Set(
      variable
        ? [
            ...variable.identifiers,
            ...variable.references.map((r) => r.identifier),
          ].map((n) => n.start)
        : [],
    );
    for (let t of [...d.tokens, ...d.comments].sort(
      (a, b) => a.start - b.start,
    )) {
      if (t.start > at) ink.append(s.slice(at, t.start));
      let l = t.type.label,
        css = !l
          ? "comment"
          : t.type.keyword
            ? "kw"
            : l === "string" || l === "template"
              ? "val"
              : l === "num"
                ? "num"
                : l === "name" && s[t.end] === "("
                  ? "fn"
                  : "";
      if (
        focusNode &&
        focusNode.type !== "ClassDeclaration" &&
        focusNode.type !== "Program" &&
        t.start >= focusNode.start &&
        t.end <= focusNode.end
      )
        css += " focus";
      if (refs.has(t.start)) css += " ref";
      make(ink, "span", css, text(t));
      at = t.end;
    }
  }
  ink.append(s.slice(at) + "\n");
  scroll();
  $("position").textContent = ed.error
    ? "Draft"
    : focusNode
      ? "Line " + focusNode.loc.start.line
      : "";
}
function cursor() {
  if (ed.error) return;
  let parts = code.value.slice(0, code.selectionStart).split("\n"),
    pos = offsets[parts.length - 1] + parts.at(-1).length;
  let c = ed.doc.classes.find((n) => n.start <= pos && pos <= n.end);
  let target = c?.id.name || "@module";
  if (target !== selected) {
    selected = target;
    draw();
  }
  let found;
  walk(ed.doc.ast, (n) => {
    if (n.start <= pos && n.end >= pos) found = n;
    else return false;
  });
  focusNode = found;
  paint();
  let hits = [...$("board").querySelectorAll("[data-start]")].filter(
    (el) => +el.dataset.start <= pos && +el.dataset.end >= pos,
  );
  let hit = hits.at(-1);
  for (let u of $("board").querySelectorAll(".active"))
    u.classList.remove("active");
  if (hit) {
    hit.classList.add("active");
    hit.scrollIntoView({ block: "nearest" });
  }
}
code.onclick = cursor;
code.onkeyup = (e) => {
  if (e.key.startsWith("Arrow")) cursor();
};
code.oninput = () => {
  let a = ed.source,
    b = code.value,
    prev = a.replace(/\r\n?/g, "\n"),
    i = 0,
    j = 0;
  while (i < prev.length && prev[i] === b[i]) i++;
  while (
    j < prev.length - i &&
    j < b.length - i &&
    prev[prev.length - j - 1] === b[b.length - j - 1]
  )
    j++;
  // Textarea normalizes CRLF. Translate only the changed interval back to file offsets.
  const offset = (k) => {
    const left = prev.slice(0, k);
    return (
      offsets[left.split("\n").length - 1] + k - left.lastIndexOf("\n") - 1
    );
  };
  ed.set(
    a.slice(0, offset(i)) +
      b.slice(i, b.length - j).replaceAll("\n", newline(a)) +
      a.slice(offset(prev.length - j)),
    ed.revision,
    true,
  );
  focusNode = null;
  sync(true);
  cursor();
};
function recordProjectChange() {
  const w = workspace;
  if (!w) return;
  const current = new Map([...files].map(([name, f]) => [name, f.ed.source]));
  if (w.last) {
    const diff = [];
    for (let [name, value] of current)
      if (w.last.has(name) && w.last.get(name) !== value)
        diff.push({ name, before: w.last.get(name), after: value });
    if (w.lastData !== w.data)
      diff.push({ assets: true, before: w.lastData, after: w.data });
    if (diff.length && !w.replaying) {
      w.undo.push(diff);
      if (w.undo.length > 150) w.undo.shift();
      w.redo = [];
    }
  }
  w.lastData = w.data;
  w.last = current;
}
function projectHistory(back) {
  const w = workspace,
    from = back ? w.undo : w.redo,
    to = back ? w.redo : w.undo;
  const diff = from.pop();
  if (!diff) return;
  w.replaying = true;
  try {
    for (let edit of diff) {
      if (edit.assets) {
        w.data = back ? edit.before : edit.after;
        continue;
      }
      let dest = files.get(edit.name).ed;
      dest.set(back ? edit.before : edit.after, dest.revision, true);
    }
    to.push(diff);
    const name = diff[0].name;
    if (name && file !== files.get(name)) choose(name);
    else sync();
    if (!current()) switchView("code");
  } finally {
    w.replaying = false;
  }
}

function history(back) {
  if (workspace) return projectHistory(back);
  ed.history(back);
  sync();
}
$("undo").onclick = () => history(true);
$("redo").onclick = () => history(false);
document.addEventListener("keydown", (e) => {
  if (dialog.open || !(e.ctrlKey || e.metaKey)) return;
  let k = e.key.toLowerCase();
  if (["z", "y", "s"].includes(k)) {
    e.preventDefault();
    if (k === "s")
      workspace ? safe(() => saveProject(e.shiftKey)) : $("save").click();
    else history(k === "z" && !e.shiftKey);
  }
});
function tag(el, n) {
  el.dataset.start = n.start;
  el.dataset.end = n.end;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    locate(n);
    for (let u of $("board").querySelectorAll(".active"))
      u.classList.remove("active");
    el.classList.add("active");
  });
  return el;
}
function rawEdit(n, title = "Edit JavaScript") {
  locate(n);
  modal(title);
  const input = field(
    "Source · changes are checked before applying",
    text(n),
    true,
  );
  confirmBtn("Apply edit", () => replace(n, input.value, true));
  input.focus();
}
function fallback(p, n) {
  opaque++;
  let b = btn(
    p,
    "JS  " + text(n).slice(0, 76) + (text(n).length > 76 ? "…" : ""),
    () => rawEdit(n),
    "chip raw",
    text(n),
  );
  b.style.whiteSpace = "pre-wrap";
}
function label(p, s, c = "verb") {
  return make(p, "span", c, s);
}
function compose(body, anchor, hook, existing, target = false) {
  const pos = existing?.start ?? anchor?.start ?? body.end - 1;
  const library = vocabulary(ed.doc, current(), pos, manifest);
  const revision = ed.revision,
    owner = ed;
  modal(existing ? "Build a value" : "Build a block");
  const root = div(content, "composer");
  const preview = make(content, "pre", "", "Choose a block");
  let build;
  function refresh() {
    try {
      preview.textContent = build();
    } catch (e) {
      preview.textContent = e.message;
    }
  }
  function slot(parent, title, mode = "value", original) {
    const box = div(parent, "slot");
    const row = div(box, "slothead");
    make(row, "strong", "", title);
    let getter;
    if (["name", "index", "handle"].includes(mode)) {
      const input = make(row, "input");
      input.placeholder = mode === "index" ? "i" : "Name";
      input.oninput = refresh;
      return () => checkName(input.value.trim(), mode === "handle", current());
    }
    const finder = make(row, "input");
    finder.placeholder = "Filter…";
    finder.setAttribute("aria-label", "Filter " + title);
    const menu = make(row, "select");
    menu.setAttribute("aria-label", title);
    const kids = div(box, "branches");
    const entries = library.filter((a) =>
      mode === "statement"
        ? a.kind !== "value"
        : mode === "target"
          ? a.write
          : ["value", "both"].includes(a.kind),
    );
    if (mode === "value") {
      entries.unshift(
        ...["Number", "Text", "True", "False", "Null"].map((title) => ({
          title,
          group: "Literal",
        })),
      );
      if (original)
        entries.unshift({ title: "Keep current value", group: "Original" });
    }
    function list() {
      menu.replaceChildren();
      option(menu, "", "Choose…");
      let groups = new Map();
      entries.forEach((a, i) => {
        if (
          !(a.group + " " + a.title)
            .toLowerCase()
            .includes(finder.value.trim().toLowerCase())
        )
          return;
        if (!groups.has(a.group)) {
          const g = make(menu, "optgroup");
          g.label = a.group;
          groups.set(a.group, g);
        }
        option(groups.get(a.group), String(i), a.title);
      });
    }
    finder.oninput = () => {
      list();
      kids.replaceChildren();
      getter = null;
      refresh();
    };
    list();
    menu.onchange = () => {
      const a = entries[menu.value];
      kids.replaceChildren();
      getter = null;
      if (!a) return refresh();
      if (a.group === "Original") getter = () => "(" + original + ")";
      else if (a.group === "Literal") {
        if (["Text", "Number"].includes(a.title)) {
          const input = make(kids, "input");
          input.placeholder = a.title;
          input.type = a.title === "Number" ? "number" : "text";
          input.oninput = refresh;
          getter = () => {
            if (a.title === "Text") return JSON.stringify(input.value);
            if (!input.value || !Number.isFinite(Number(input.value)))
              throw Error("Enter a number.");
            return String(Number(input.value));
          };
        } else getter = () => a.title.toLowerCase();
      } else {
        if (["While", "Do until"].includes(a.title))
          make(
            kids,
            "p",
            "warn",
            "Starts with a safety break. Add a terminating condition before removing it. Loops run within one tick.",
          );
        const reads = a.slots.map((k, i) =>
          slot(
            kids,
            k,
            ["index", "handle", "name"].includes(k) &&
              [
                "Count down",
                "Repeat",
                "Create local",
                "For each",
                "Listen with handle",
                "Unsubscribe",
              ].includes(a.title)
              ? k
              : k === "target"
                ? "target"
                : "value",
            i === 0 && mode === "value" ? original : null,
          ),
        );
        getter = () => {
          let values = reads.map((f) => f());

          if (
            [
              "actor · setVelocity",
              "entity · setVelocity",
              "entity · addVelocity",
              "entity · applyImpulse",
              "entity · applyForce",
            ].includes(a.title) &&
            values.some((x) => /^(true|false|null|"|\[|\(\{)/.test(x))
          )
            throw Error("Choose numbers for both axes.");
          let s = compile(a, values);
          return mode === "statement" && a.kind !== "statement" ? s + ";" : s;
        };
      }
      refresh();
    };
    if (original && mode === "value") {
      menu.value = "0";
      menu.onchange();
    }
    return () => {
      if (!getter) throw Error("Choose " + title + ".");
      return getter();
    };
  }
  build = slot(
    root,
    existing ? "Value" : "Block",
    existing ? (target ? "target" : "value") : "statement",
    existing ? text(existing) : null,
  );
  confirmBtn(existing ? "Replace value" : "Insert block", () => {
    if (ed !== owner || ed.revision !== revision)
      throw Error("The module changed. Reopen the builder.");
    let s = build();
    if (existing) return replace(existing, target ? s : "(" + s + ")");
    let before = ed.source,
      pad = anchor ? newline(before) + indent(before, anchor) : "";
    let next = anchor
      ? patch(before, [
          {
            start: anchor.start,
            end: anchor.start,
            text: s.split("\n").join(pad) + pad,
          },
        ])
      : insertIn(ed.doc, body, s);
    let ok = false,
      at = anchor ? body.body.indexOf(anchor) : body.body.length;
    walk(read(next).ast, (n) => {
      if (
        n.start === body.start &&
        n.type === "BlockStatement" &&
        n.body.length === body.body.length + 1
      )
        ok = body.body.every(
          (x, i) => text(x) === slice(next, n.body[i < at ? i : i + 1]),
        );
    });
    if (!ok)
      throw Error(
        "Cannot safely separate these statements. Check the surrounding code.",
      );
    activeMethod = hook;
    setSource(next);
  });
}
function defineMethod() {
  if (!current()) throw Error("Select a behavior.");
  modal("Define my block");
  const name = field("Block name"),
    args = field("Input names, separated by commas");
  confirmBtn("Create block", () => {
    const key = checkName(name.value.trim(), true, current());
    const names = args.value.trim()
      ? args.value.split(",").map((s) => checkName(s.trim()))
      : [];
    if (names.length !== new Set(names).size)
      throw Error("Each input needs a unique name.");
    activeMethod = key;
    setSource(
      insertIn(ed.doc, current().body, key + "(" + names.join(", ") + ") {\n}"),
    );
    $("scroll").scrollTop = $("scroll").scrollHeight;
  });
}
$("define").onclick = () => safe(defineMethod);

function changeValue(n, key) {
  locate(n);
  modal("Edit " + (key || "value"));
  if (!key)
    btn(
      content,
      "Build a value",
      () => compose(null, null, null, n),
      "choice input",
    );
  let choices =
    typeof n.value === "boolean"
      ? ["true", "false"]
      : key === "action"
        ? selected === "Move"
          ? manifest.vectors
          : manifest.buttons
        : key === "directionAction"
          ? manifest.vectors
          : key === "destination"
            ? manifest.scenes
            : manifest.all?.includes(n.value)
              ? manifest.all
              : null;
  const val = field(
    typeof n.value === "number"
      ? "Number" + (key?.endsWith("Speed") ? " · px/s" : "")
      : "Value",
    String(n.value),
  );
  if (choices && !choices.includes(n.value) && typeof n.value !== "boolean")
    make(
      content,
      "p",
      "",
      "Unresolved in the project catalog. The current value is preserved.",
    );
  if (choices?.length && key && manifest.controls?.[n.value])
    make(
      content,
      "p",
      "",
      "Current bindings · " + manifest.controls[n.value].join(" / "),
    );
  if (choices) {
    let row = div(content, "actions");
    for (let v of choices)
      btn(row, v, () => {
        val.value = v;
      });
  }
  if (key && manifest.overrides?.[selected]?.[key] !== undefined)
    make(
      content,
      "p",
      "",
      "Placement override: " +
        manifest.overrides[selected][key] +
        ". This edit changes only the shared setting.",
    );
  confirmBtn(
    "Apply",
    () => {
      if (
        key &&
        Number(val.value) < 0 &&
        text(current()).includes(key + ": num(")
      )
        throw Error("Use a nonnegative setting.");
      replace(n, literal(ed.source, n, val.value));
    },
    val,
  );
}
function changeName(n) {
  locate(n);
  modal("Local variable");
  if (!binding(ed.doc, n)?.identifiers.includes(n))
    btn(
      content,
      "Build a value",
      () => compose(null, null, null, n),
      "choice input",
    );
  const v = field("Rename in this scope", n.name);
  let variable = binding(ed.doc, n);
  if (variable)
    make(
      content,
      "p",
      "",
      variable.references.length +
        " references · lines " +
        [
          ...new Set(
            variable.references.map((r) => r.identifier.loc.start.line),
          ),
        ].join(", "),
    );
  confirmBtn("Rename uses", () => setSource(rename(ed.doc, n, v.value)), v);
  btn(content, "Edit this expression only", () => rawEdit(n), "tiny");
}
function expr(p, n) {
  if (!n) return;
  let chip = (s, fn = () => rawEdit(n), css = "") =>
    btn(p, s, fn, "chip " + css, text(n));
  switch (n.type) {
    case "Literal":
      if (n.regex || n.bigint) return fallback(p, n);
      return chip(String(n.value), () => changeValue(n), "value");
    case "Identifier":
      return chip(n.name, () => changeName(n));
    case "ThisExpression":
      return chip("this");
    case "MemberExpression": {
      // Keep the computed setting as a reference. Never inline its default action.
      const prop = n.property?.name,
        base = n.object;
      if (
        !n.optional &&
        !n.computed &&
        base?.computed &&
        !base.optional &&
        text(base.object) === "this.input" &&
        [
          "pressed",
          "held",
          "released",
          "normalized",
          "magnitude",
          "x",
          "y",
        ].includes(prop)
      ) {
        const q = div(
          p,
          "socket sensing" +
            (["pressed", "held", "released"].includes(prop)
              ? " predicate"
              : ""),
        );
        label(q, "input");
        expr(q, base.property);
        btn(
          q,
          {
            pressed: "just pressed?",
            held: "held?",
            released: "released?",
            normalized: "unit direction",
          }[prop] || prop,
          () => rawEdit(n),
          "tiny",
          text(n),
        );
        return;
      }
      if (
        !n.computed &&
        !n.optional &&
        /^(this|[\w$]+)(\.[\w$]+)+$/.test(text(n))
      ) {
        let pretty = text(n)
          .replace(/^this\.entity\./, "actor.")
          .replace(/^this\./, "");
        return chip(pretty, () => socket(n));
      }
      let q = div(p, "socket");
      expr(q, n.object);
      label(q, n.optional ? "?." : n.computed ? "[" : ".");
      if (n.computed) {
        expr(q, n.property);
        label(q, "]");
      } else chipAt(q, n.property);
      return;
    }
    case "BinaryExpression":
    case "LogicalExpression":
    case "AssignmentExpression": {
      let q = div(
        p,
        "socket operator" +
          (["===", "!==", "==", "!=", ">", "<", ">=", "<="].includes(n.operator)
            ? " predicate"
            : ""),
      );
      expr(q, n.left);
      btn(
        q,
        { "||": "or", "&&": "and", "=": "←" }[n.operator] || n.operator,
        () => operator(n),
        "op",
        "Change operator or remove an operand",
      );
      expr(q, n.right);
      return;
    }
    case "UnaryExpression":
    case "UpdateExpression":
      if (n.operator === "!") {
        let q = div(p, "socket operator predicate");
        btn(q, "not", () => rawEdit(n), "op");
        expr(q, n.argument);
        return;
      }
      if (n.prefix) btn(p, n.operator, () => rawEdit(n), "op");
      expr(p, n.argument);
      if (!n.prefix) btn(p, n.operator, () => rawEdit(n), "op");
      return;
    case "ConditionalExpression": {
      let q = div(p, "socket");
      label(q, "if");
      expr(q, n.test);
      label(q, "then");
      expr(q, n.consequent);
      label(q, "else");
      expr(q, n.alternate);
      return;
    }
    case "CallExpression": {
      if (n.optional || n.callee.type === "Super") return fallback(p, n);
      let q = div(p, "socket");
      chipAt(q, n.callee);
      label(q, "(");
      n.arguments.forEach((a, i) => {
        if (i) label(q, ",");
        expr(q, a);
      });
      label(q, ")");
      return;
    }
    case "SpreadElement":
      label(p, "…");
      expr(p, n.argument);
      return;
    case "ArrowFunctionExpression": {
      if (n.async || !n.params.every((a) => a.type === "Identifier"))
        return fallback(p, n);
      const q = div(p, "callback");
      label(q, "When called · " + n.params.map(text).join(", "));
      if (n.body.type === "BlockStatement")
        statements(div(q, "stack"), n.body, activeMethod);
      else expr(q, n.body);
      return;
    }
    case "ObjectExpression":
    case "ObjectPattern": {
      let q = div(p, "socket");
      label(q, "{");
      for (let a of n.properties) {
        if (a.type === "SpreadElement") {
          expr(q, a);
          continue;
        }
        if (
          a.type !== "Property" ||
          a.method ||
          a.computed ||
          a.kind !== "init"
        ) {
          fallback(q, a);
          continue;
        }
        if (!a.shorthand) label(q, text(a.key) + ":");
        expr(q, a.value);
      }
      label(q, "}");
      return;
    }
    case "ArrayExpression": {
      let q = div(p, "socket");
      label(q, "[");
      n.elements.forEach((a, i) => {
        if (i) label(q, ",");
        expr(q, a);
      });
      label(q, "]");
      return;
    }
    default:
      fallback(p, n);
  }
}
function chipAt(p, n) {
  btn(p, text(n), () => rawEdit(n), "chip");
}
function operator(n) {
  locate(n);
  modal("Edit expression");
  make(content, "pre", "", text(n));
  let list = [
    ["+", "-", "*", "/", "%"],
    ["&&", "||"],
    ["===", "!==", ">", "<", ">=", "<="],
    ["=", "+=", "-=", "*=", "/="],
  ].find((l) => l.includes(n.operator));
  let row = div(content, "actions");
  for (let op of list || []) {
    btn(row, op, () => {
      let token = ed.doc.tokens.find(
        (t) =>
          t.start >= n.left.end &&
          t.end <= n.right.start &&
          text(t) === n.operator,
      );
      if (!token) throw Error("Edit this operator in Code.");
      let s = patch(ed.source, [{ ...token, text: op }]);
      let check = read(s),
        ok = false;
      walk(check.ast, (a) => {
        if (
          a.start === n.start &&
          a.operator === op &&
          a.left?.end === n.left.end &&
          a.end === n.end + op.length - n.operator.length
        )
          ok = true;
      });
      if (!ok)
        throw Error("That changes grouping. Add explicit parentheses in Code.");
      setSource(s);
    });
  }
  for (let child of [n.left, n.right])
    btn(
      content,
      "Keep only " + text(child),
      () =>
        replace(
          n,
          [
            "BinaryExpression",
            "LogicalExpression",
            "AssignmentExpression",
            "ConditionalExpression",
            "SequenceExpression",
            "ObjectExpression",
          ].includes(child.type) &&
            !ed.doc.tokens.some(
              (t) =>
                t.start >= n.end &&
                t.start === n.end &&
                [")", ",", ";"].includes(text(t)) &&
                ["(", ",", "="].includes(
                  ed.source.slice(0, n.start).trimEnd().at(-1),
                ),
            )
            ? "(" + text(child) + ")"
            : text(child),
        ),
      "choice logic",
    );
  btn(content, "Edit JavaScript", () => rawEdit(n), "tiny");
}
function socket(n) {
  locate(n);
  modal("Choose a value");
  make(content, "pre", "", text(n));
  let list = [
    "this.entity.vx",
    "this.entity.vy",
    "this.entity.grounded",
    "this.entity.world.x",
    "this.entity.world.y",
    "this.game.time",
  ];
  for (let id of manifest.children)
    list.push("this.entity.getComponent(" + JSON.stringify(id) + ")");
  for (let key of manifest.buttons)
    for (let edge of ["pressed", "held", "released"])
      list.push("this.input[" + JSON.stringify(key) + "]." + edge);
  for (let key of manifest.vectors)
    for (let axis of ["x", "y", "normalized", "magnitude"])
      list.push("this.input[" + JSON.stringify(key) + "]." + axis);
  for (let p of current()?.body.body.find((a) => a.key?.name === "properties")
    ?.value?.properties || [])
    if (p.key?.name) list.unshift("this." + p.key.name);
  let m = field("Multiply this value by", "0.75");
  let multiplier = btn(content, "Add multiplier", () => {
    if (!m.value.trim() || !Number.isFinite(Number(m.value)))
      throw Error("Enter a number");
    replace(n, "(" + text(n) + " * " + Number(m.value) + ")");
  });
  btn(content, "Edit expression", () => rawEdit(n));
  let items = div(content, "choices");
  let target = false,
    numeric = false;
  walk(ed.doc.ast, (x) => {
    if (
      x.type === "CallExpression" &&
      [
        "this.entity.setVelocity",
        "this.entity.addVelocity",
        "this.entity.applyImpulse",
        "this.entity.applyForce",
      ].includes(text(x.callee)) &&
      x.arguments.some((a) => a.start <= n.start && a.end >= n.end)
    )
      numeric = true;
    if (
      (x.type === "AssignmentExpression" && x.left === n) ||
      (x.type === "UpdateExpression" && x.argument === n)
    )
      target = true;
  });
  btn(
    content,
    "Build a value",
    () => compose(null, null, null, n, target),
    "choice input",
  );
  for (let [path, v] of symbols(ed.doc, current(), n.start).vars)
    if (!target || v.writable)
      btn(content, v.title, () => replace(n, path), "choice data");
  if (target) {
    multiplier.remove();
    m.parentElement.remove();
  }
  if (numeric) {
    const numbers = new Set(
      current()
        ?.body.body.find((n) => n.key?.name === "properties")
        ?.value?.properties?.filter(
          (a) =>
            a.value?.callee?.name === "num" ||
            a.value?.properties?.some(
              (p) =>
                p.key?.name === "type" &&
                ["number", "integer"].includes(p.value.value),
            ),
        )
        .map((a) => "this." + a.key.name),
    );
    list = list.filter(
      (v) => numbers.has(v) || /\.(vx|vy|x|y|time|magnitude)$/.test(v),
    );
  }
  for (let item of list)
    if (!target || ["this.entity.vx", "this.entity.vy"].includes(item))
      btn(items, item, () => replace(n, item), "choice input");
}
function statement(parent, n, body, hook) {
  let v = n.type === "ExpressionStatement" ? n.expression : n,
    call = v.type === "CallExpression" ? text(v.callee) : "",
    isVelocity = call === "this.entity.setVelocity" && v.arguments.length === 2;
  const category =
    isVelocity ||
    /^this\.entity\.(addVelocity|setPosition|applyImpulse|applyForce)$/.test(
      call,
    )
      ? "motion"
      : n.type === "IfStatement" ||
          n.type === "ReturnStatement" ||
          [
            "ForOfStatement",
            "ForStatement",
            "WhileStatement",
            "DoWhileStatement",
            "BreakStatement",
            "ContinueStatement",
          ].includes(n.type)
        ? "logic"
        : text(n).includes("this.input")
          ? "input"
          : "data";
  let unit = tag(div(parent, "unit " + category), n),
    p = div(unit, "bits");
  unit.addEventListener("click", () => (activeMethod = hook));
  if (body) snapTarget(unit, body, n, hook);
  if (
    [
      "IfStatement",
      "ForOfStatement",
      "ForStatement",
      "WhileStatement",
      "DoWhileStatement",
    ].includes(n.type)
  )
    unit.classList.add("wrap");
  if (
    ["ReturnStatement", "BreakStatement", "ContinueStatement"].includes(n.type)
  )
    unit.classList.add("cap");
  if (
    n.type === "ForStatement" &&
    n.init?.type === "VariableDeclaration" &&
    n.init.declarations.length === 1
  ) {
    const d = n.init.declarations[0];
    label(p, "for " + n.init.kind);
    expr(p, d.id);
    label(p, "from");
    expr(p, d.init);
    label(p, "while");
    expr(p, n.test);
    label(p, "step");
    expr(p, n.update);
  } else if (["WhileStatement", "DoWhileStatement"].includes(n.type)) {
    label(p, n.type === "WhileStatement" ? "while" : "do, then repeat while");
    expr(p, n.test);
  } else if (
    ["BreakStatement", "ContinueStatement"].includes(n.type) &&
    !n.label
  ) {
    label(p, n.type === "BreakStatement" ? "break" : "continue");
  } else if (n.type === "VariableDeclaration") {
    label(
      p,
      n.kind === "let"
        ? "set local"
        : n.kind === "const"
          ? "define local"
          : "var",
    ).title = n.kind;
    n.declarations.forEach((d, i) => {
      if (i) label(p, ",");
      expr(p, d.id);
      if (d.init) {
        label(p, "=");
        expr(p, d.init);
      }
    });
  } else if (n.type === "IfStatement") {
    label(p, "if");
    expr(p, n.test);
    label(p, "then");
  } else if (n.type === "ForOfStatement") {
    label(p, "For each");
    expr(p, n.left.declarations?.[0]?.id || n.left);
    label(p, "of");
    expr(p, n.right);
  } else if (n.type === "ReturnStatement") {
    label(p, "return").title = "Leave this function now";
    expr(p, n.argument);
  } else if (isVelocity) {
    label(p, "set velocity");
    for (let i of [0, 1]) {
      label(p, i ? "y" : "x");
      expr(p, v.arguments[i]);
    }
    label(p, "px/s", "units");
  } else if (v.type === "AssignmentExpression") {
    label(p, v.operator === "=" ? "set" : "update");
    expr(p, v.left);
    btn(p, v.operator === "=" ? "to" : v.operator, () => operator(v), "op");
    expr(p, v.right);
  } else if (n.type === "ExpressionStatement") expr(p, v);
  else fallback(p, n);
  btn(
    p,
    "•••",
    () => commands(n, body, hook),
    "tiny more",
    "Edit, reorder or delete",
  );
  if (
    [
      "IfStatement",
      "ForOfStatement",
      "ForStatement",
      "WhileStatement",
      "DoWhileStatement",
    ].includes(n.type)
  ) {
    for (let child of [n.consequent || n.body, n.alternate].filter(Boolean)) {
      if (child === n.alternate) label(div(unit, "bits"), "Otherwise");
      let stack = div(unit, "stack");
      if (child.type === "BlockStatement") statements(stack, child, hook);
      else statement(stack, child, null, hook);
    }
  }
}
function statements(p, body, hook) {
  snapTarget(p, body, null, hook);
  for (let n of body.body) statement(p, n, body, hook);
  btn(
    p,
    "＋ Add block",
    () => {
      activeMethod = hook;
      palette("", body);
    },
    "add",
  );
  btn(
    p,
    "Build…",
    () => compose(body, null, hook),
    "build",
    "Combine expressions, variables, loops and API calls",
  );
}
function commands(n, body, hook) {
  locate(n);
  modal("Statement");
  if (body)
    btn(
      content,
      "Build before this block",
      () => compose(body, n, hook),
      "choice logic",
    );
  const parts =
    n.type === "IfStatement" ||
    n.type === "WhileStatement" ||
    n.type === "DoWhileStatement"
      ? [n.test]
      : n.type === "ReturnStatement"
        ? [n.argument]
        : n.type === "VariableDeclaration"
          ? n.declarations.map((d) => d.init)
          : n.type === "ExpressionStatement"
            ? n.expression.type === "AssignmentExpression"
              ? [n.expression.right]
              : n.expression.arguments || []
            : [];
  parts.forEach((a, i) => {
    if (a && a.type !== "SpreadElement")
      btn(
        content,
        "Build value " + (i + 1),
        () => compose(null, null, hook, a),
        "choice input",
      );
  });
  make(content, "pre", "", text(n));
  btn(content, "Edit JavaScript", () => rawEdit(n), "choice raw");
  if (!body) {
    btn(
      content,
      "Remove action (keep branch)",
      () => replace(n, "{}"),
      "choice data",
    );
    return;
  }
  let i = body.body.indexOf(n);
  for (let [direction, other] of [
    ["up", body.body[i - 1]],
    ["down", body.body[i + 1]],
  ])
    if (other)
      btn(
        content,
        "Move " + direction,
        () => {
          if (
            [n, other].some((a) => a.type !== "ExpressionStatement") ||
            ed.doc.comments.some(
              (c) =>
                c.start >= Math.min(n.start, other.start) &&
                c.end <= Math.max(n.end, other.end),
            )
          )
            throw Error(
              "Move declarations, control flow or comments in Code to check their scope.",
            );
          let next = patch(ed.source, [
            { ...n, text: text(other) },
            { ...other, text: text(n) },
          ]);
          let parsed = read(next),
            same = false;
          walk(parsed.ast, (b) => {
            if (
              b.type === body.type &&
              b.start === body.start &&
              b.end === body.end &&
              b.body.length === body.body.length
            )
              same = true;
          });
          if (!same)
            throw Error("Moving this would change statement boundaries.");
          setSource(next);
        },
        "choice logic",
      );
  btn(content, "Insert before", () => palette("", body, n), "choice input");
  btn(
    content,
    "Delete this statement",
    () => setSource(removeStatement(ed.doc, body, n)),
    "choice data",
  );
}
function group(tone, title, n, sub = "") {
  let box = tag(div($("board"), "group " + tone), n),
    head = div(box, "row");
  label(head, tone === "event" ? "⚡" : "≡", "icon");
  label(head, title, "caption");
  make(head, "small", "", sub);
  return box;
}
function draw() {
  stops = [];
  manifest = projectInfo();
  displayShelf();
  let d = ed.doc,
    nav = $("classes"),
    board = $("board");
  opaque = 0;
  nav.replaceChildren();
  board.replaceChildren();
  for (let [k, name] of [
    ...d.classes.map((c) => [c.id.name, c.id.name]),
    ["@module", "Module code"],
  ]) {
    let b = btn(
      nav,
      name,
      () => {
        selected = k;
        activeMethod = null;
        if (view === "code" && k !== "@module") switchView("split");
        sync();
        $("scroll").scrollTop = 0;
      },
      k === selected ? "selected" : "",
    );
    b.prepend(
      make(
        document.createDocumentFragment(),
        "i",
        "",
        k === "@module" ? "{}" : "ƒ",
      ),
    );
  }
  let c = current();
  $("define").disabled = !c;
  $("setting").disabled = !c;
  $("title").textContent = c?.id.name || "Module code";
  $("event").disabled = !c;
  if (!c) {
    for (let n of d.other) {
      let box = group(
        "raw",
        n.type === "ImportDeclaration" ? "Import" : "JavaScript",
        n,
        "Line " + n.loc.start.line,
      );
      fallback(div(box, "settings"), n);
    }
    if (!d.other.length)
      make(
        board,
        "p",
        "note",
        "Add a behavior with the + beside Behaviors, or type in Code.",
      );
  } else {
    for (let n of c.body.body) {
      let k = n.key?.name;
      if (
        n.type === "PropertyDefinition" &&
        n.static &&
        k === "properties" &&
        n.value?.type === "ObjectExpression"
      ) {
        let box = group("data", "Settings", n, "Shared defaults"),
          list = div(box, "settings");
        for (let a of n.value.properties) {
          let row = div(list, "bits"),
            key = a.key?.name;
          if (!key || a.computed || a.method || a.kind !== "init") {
            fallback(row, a);
            continue;
          }
          let v = a.value,
            def =
              v.type === "CallExpression" &&
              ["num", "str"].includes(v.callee.name)
                ? v.arguments[0]
                : v.properties?.find((p) => p.key?.name === "default")?.value;
          if (!def || def.type !== "Literal") {
            label(row, key);
            expr(row, v);
            continue;
          }
          btn(row, key, () => rawEdit(a), "tiny");
          if (
            /^(action|directionAction|destination)$/.test(key) &&
            !manifest.all.includes(def.value)
          )
            label(row, "⚠ unknown", "warn");
          if (manifest.overrides[selected]?.[key] !== undefined)
            label(row, "override " + manifest.overrides[selected][key], "warn");
          if (key.endsWith("Speed")) make(row, "small", "", "px/s");
          btn(
            row,
            String(def.value),
            () => changeValue(def, key),
            "chip value",
            "Edit " + key,
          );
        }
      } else if (
        n.type === "MethodDefinition" &&
        !n.computed &&
        !n.static &&
        !n.value.generator &&
        !n.value.async &&
        n.kind === "method"
      ) {
        let box = group(
          "event",
          hooks[k] || k || text(n.key),
          n,
          text(n.key) + "(" + n.value.params.map(text).join(", ") + ")",
        );
        box.addEventListener("click", () => (activeMethod = k));
        btn(box.firstChild, "⋯", () => rawEdit(n), "tiny", "Edit method");
        statements(div(box, "stack"), n.value.body, k);
      } else fallback(div(board, "unit raw"), n);
    }
    if (!c.body.body.length)
      make(
        board,
        "p",
        "note",
        "Choose an event to tell this behavior when to run.",
      );
  }
  $("summary").textContent = c
    ? c.body.body.filter((n) => n.type === "MethodDefinition").length +
      " methods"
    : d.other.length + " items";
}
function eventPicker(after) {
  let c = current();
  if (!c) throw Error("Choose a behavior first.");
  modal("Add an event to " + selected);
  const list = div(content, "choices");
  for (let [k, title] of Object.entries(hooks))
    if (!c.body.body.some((n) => n.key?.name === k)) {
      btn(
        list,
        title + "  ·  " + k,
        () => {
          activeMethod = k;
          setSource(insertIn(ed.doc, c.body, k + "(" + params(k) + ") {\n}"));
          let n = current().body.body.find((n) => n.key.name === k);
          locate(n);
          $("scroll").scrollTop = $("scroll").scrollHeight;
          if (after) after(n.value.body);
        },
        "choice event",
      );
    }
  link("event");
}
$("event").onclick = () => safe(() => eventPicker());
function setting() {
  const c = current();
  if (!c) return;
  modal("New shared setting");
  let key = field("Setting name", "strength"),
    kind = select("Type", [
      ["number", "Number"],
      ["integer", "Integer"],
      ["boolean", "Boolean"],
      ["string", "Text"],
      ["vector2", "Direction or position"],
      ["enum", "Choice"],
      ["asset", "Asset ID"],
    ]),
    val = field("Default", "100");
  const choices = field("Choice labels, separated by commas", "idle, run");
  choices.parentElement.hidden = true;
  kind.onchange = () => {
    choices.parentElement.hidden = kind.value !== "enum";

    val.value =
      {
        boolean: "true",
        string: "move",
        enum: "idle",
        asset: manifest.assets[0] || "image",
        vector2: '{"x":0,"y":0}',
      }[kind.value] || "100";
  };
  confirmBtn(
    "Add setting",
    () => {
      if (
        !/^[A-Za-z_$][\w$]*$/.test(key.value) ||
        [
          "constructor",
          "__proto__",
          "game",
          "entity",
          "name",
          "id",
          "type",
          "enabled",
          "vars",
          "priority",
          "key",
        ].includes(key.value)
      )
        throw Error("Choose an unused JavaScript setting name.");
      checkName(key.value, true, c);
      const string = ["string", "enum", "asset"].includes(kind.value);
      let v = string ? val.value : JSON.parse(val.value);
      const options = choices.value.split(",").map((v) => v.trim());
      if (kind.value === "enum" && !options.includes(v))
        throw Error("Choose one of the labels for the default.");

      if (
        kind.value === "integer"
          ? !Number.isInteger(v)
          : kind.value === "vector2"
            ? !Number.isFinite(v?.x) || !Number.isFinite(v?.y)
            : !string && typeof v !== kind.value
      )
        throw Error("Default does not match type.");
      const entry =
        key.value +
        ': { type: "' +
        kind.value +
        '", default: ' +
        JSON.stringify(v) +
        (kind.value === "enum" ? ", choices: " + JSON.stringify(options) : "") +
        " }";
      const prop = c.body.body.find(
        (n) => n.static && n.key.name === "properties",
      );
      if (!prop)
        return setSource(
          insertIn(ed.doc, c.body, "static properties = { " + entry + " };"),
        );
      if (
        prop.value?.type !== "ObjectExpression" ||
        prop.value.properties.some((a) => a.key?.name === key.value)
      )
        throw Error("Existing setting or custom declaration. Check Code.");
      let pos = prop.value.start + 1;
      setSource(
        patch(ed.source, [
          {
            start: pos,
            end: pos,
            text:
              newline(ed.source) + indent(ed.source, prop) + "  " + entry + ",",
          },
        ]),
      );
    },
    key,
  );
}
$("setting").onclick = () => safe(setting);
function newClass() {
  modal("New behavior");
  const name = field("Class name", "LandingNote");
  make(
    content,
    "p",
    "",
    "This adds an exported class to the current module. Attach it separately when you are ready.",
  );
  confirmBtn(
    "Create behavior",
    () => {
      if (!/^[A-Za-z_$][\w$]*$/.test(name.value))
        throw Error("Use a JavaScript name without spaces.");
      const d = ed.doc,
        s = d.source,
        nl = newline(s);
      const base = d.ast.body
        .flatMap((n) =>
          n.type === "ImportDeclaration" &&
          /engine\/(game|node)\.js$/.test(n.source.value)
            ? n.specifiers
            : [],
        )
        .find((n) => n.imported?.name === "ScriptNode")?.local.name;
      if (!base && s.trim())
        throw Error(
          "Import ScriptNode from your engine/game.js first, or use a new module.",
        );
      let prefix = base
        ? s
        : 'import { ScriptNode } from "../engine/game.js";' + nl;
      setSource(
        prefix +
          nl +
          "export class " +
          name.value +
          " extends " +
          (base || "ScriptNode") +
          " {" +
          nl +
          "}" +
          nl,
        name.value,
      );
      eventPicker();
    },
    name,
  );
}
$("new").onclick = () => safe(newClass);
function dependencyNotice(title, hook) {
  if (
    title === "Log landing" &&
    ![
      "onLand",
      "onCollisionEnter",
      "onCollisionStay",
      "onCollisionExit",
    ].includes(hook)
  )
    return "Requires a contact parameter named hit. Choose a contact event.";
  if (title === "Play a sound")
    return "Check that the actor has an AudioPlayer. The demo hero has none.";
  if (title === "Set a tile")
    return "Requires a map named map. The demo rooms have none.";
  if (title === "Switch scene" && hook === "onLand")
    return "A scene change may trigger another landing. Guard the destination before switching.";
  if (
    title === "Listen for timeout" &&
    ["onFixedUpdate", "onUpdate"].includes(hook)
  )
    return "This registers a new listener on every update. Prefer When created.";
  return "";
}
function palette(groupKey = "", body, anchor, preset) {
  if (!current()) throw Error("Select a behavior first.");
  if (groupKey === "event") return eventPicker();
  let methods = current().body.body.filter(
    (n) => n.type === "MethodDefinition" && n.value.body,
  );
  if (!methods.length)
    return eventPicker((b) => palette(groupKey, b, undefined, preset));
  modal("Add a block · " + selected);
  let method =
    methods.find((n) => n.value.body === body) ||
    methods.find((n) => n.key.name === activeMethod) ||
    methods[0];
  let where = select(
    "Inside",
    methods.map((n, i) => [i, hooks[n.key.name] || text(n.key)]),
    methods.indexOf(method),
  );
  if (body) where.disabled = true;
  function apply(s) {
    const b = body || methods[where.value].value.body;
    if (!s.trim()) throw Error("Provide a statement.");
    if (
      ed.doc.comments.some(
        (c) =>
          c.start >= b.start &&
          c.end <= b.end &&
          c.loc.end.line === b.loc.end.line &&
          c.type === "Line",
      )
    )
      throw Error("Insert on a new line in Code to preserve this comment.");
    let before = ed.doc.source;
    let next = anchor
      ? patch(before, [
          {
            start: anchor.start,
            end: anchor.start,
            text:
              s.split("\n").join(newline(before) + indent(before, anchor)) +
              newline(before) +
              indent(before, anchor),
          },
        ])
      : insertIn(ed.doc, b, s);
    const inserted = read(next);
    let retained = false;
    const slot = anchor ? b.body.indexOf(anchor) : b.body.length;
    walk(inserted.ast, (x) => {
      if (x.start !== b.start || x.type !== "BlockStatement") return;
      const added = x.body.length - b.body.length;
      retained =
        added > 0 &&
        b.body.every(
          (old, i) =>
            text(old) === slice(next, x.body[i < slot ? i : i + added]),
        );
    });
    if (!retained)
      throw Error(
        "Error · Inserting here changes the surrounding statements. Check semicolons in Code.",
      );
    activeMethod = methods[where.value].key.name;
    setSource(next);
    let target = current().body.body.find((n) => n.key.name === activeMethod);
    locate(target);
    $("board")
      .querySelector('[data-start="' + target.start + '"]')
      ?.scrollIntoView({ block: "nearest" });
  }
  if (!preset)
    btn(
      content,
      "Build a block · variables, expressions and API",
      () =>
        compose(
          body || methods[where.value].value.body,
          anchor,
          methods[where.value].key.name,
        ),
      "build",
    );
  const q = field("Find a block");
  q.placeholder = "Try floor, boost, button down, wait…";
  let list = div(content, "choices");
  function show() {
    list.replaceChildren();
    let entries = actions.map(([key, title, source, d]) => [
      key,
      title,
      freshTemplate(source, ed.doc),
      d,
    ]);
    if (!groupKey || groupKey === "data")
      entries.unshift([
        "data",
        "New variable",
        null,
        "Remember a number, boolean or text in a scope.",
      ]);
    for (let name of manifest.buttons)
      for (let key of ["pressed", "held", "released"])
        entries.push([
          "input",
          name + " · " + key,
          "if (this.input[" +
            JSON.stringify(name) +
            "]." +
            key +
            ') {\n  this.game.log("' +
            key +
            '", this);\n}',
          "Button down or release · " + name,
        ]);
    entries = entries
      .filter(
        (a) =>
          (!groupKey || a[0] === groupKey) &&
          (
            a.join(" ") +
            (a[1] === "Set velocity" ? " push dash boost speed" : "")
          )
            .toLowerCase()
            .includes(q.value.toLowerCase()),
      )
      .sort((a, b) => recent.indexOf(b[1]) - recent.indexOf(a[1]));
    for (let [group, title, s, description] of entries) {
      let b = btn(
        list,
        title,
        () => {
          modal(title);
          if (!body) content.append(where.parentElement);
          make(content, "p", "", description);
          const notice = dependencyNotice(title, activeMethod);
          if (notice) make(content, "p", "warn", notice);

          const go = (value) => {
            apply(value);
            recent = recent
              .filter((r) => r !== title)
              .concat(title)
              .slice(-8);
          };
          if (s === null) {
            let scope = select("Keep it for", [
              ["this", "This behavior"],
              ["this.entity.vars", "This actor"],
              ["this.scene.vars", "This scene"],
              ["this.game.vars", "This session"],
            ]);
            let name = field("Name", "canDash"),
              val = field("Initial value (JSON)", "true");
            confirmBtn("Insert variable", () => {
              if (
                !/^[a-zA-Z_$][\w$]*$/.test(name.value) ||
                ["__proto__", "constructor", "prototype"].includes(name.value)
              )
                throw Error("Invalid name.");
              checkName(name.value, scope.value === "this", current());
              go(
                scope.value +
                  "." +
                  name.value +
                  " = " +
                  JSON.stringify(JSON.parse(val.value)) +
                  ";",
              );
            });
          } else {
            let input = field("JavaScript preview · editable", s, true);
            if (title === "Check image status" && manifest.assets.length) {
              let res = select(
                "Image ID",
                [...new Set(manifest.assets)].map((k) => [k, k]),
              );
              res.onchange = () =>
                (input.value =
                  "this.game.log(this.game.assets.status(" +
                  JSON.stringify(res.value) +
                  "), this);");
              res.onchange();
            }
            if (title === "Switch scene" && manifest.scenes.length) {
              let dest = select(
                "Destination",
                manifest.scenes.map((k) => [k, k]),
                manifest.scenes.includes("dusk") ? "dusk" : manifest.scenes[0],
              );
              dest.onchange = () =>
                (input.value =
                  "this.game.switchScene(" + JSON.stringify(dest.value) + ");");
              dest.onchange();
            }
            if (title === "Change animation" && manifest.clips.length) {
              let clip = select(
                "State",
                manifest.clips.map((k) => [k, k]),
                "run",
              );
              clip.onchange = () =>
                (input.value =
                  'this.entity.getComponent("pose").setState(' +
                  JSON.stringify(clip.value) +
                  ");");
            }
            if (title === "Set velocity" || title === "Change velocity") {
              let x = field(
                  "Horizontal · px/s",
                  title === "Set velocity" ? "200" : "50",
                ),
                y = field(
                  "Vertical · px/s",
                  title === "Set velocity" ? "-100" : "0",
                );
              x.type = y.type = "number";
              x.oninput = y.oninput = () =>
                (input.value =
                  "this.entity." +
                  (title === "Set velocity" ? "setVelocity" : "addVelocity") +
                  "(" +
                  x.value +
                  ", " +
                  y.value +
                  ");");
              let options = div(content, "actions");
              for (let key of current().body.body.find(
                (a) => a.key?.name === "properties",
              )?.value?.properties || []) {
                if (key.value?.callee?.name === "num")
                  for (let axis of ["X", "Y"])
                    btn(options, axis + " = " + key.key.name, () => {
                      let nodes = read(input.value).ast.body[0].expression
                        .arguments;
                      input.value = patch(input.value, [
                        {
                          ...nodes[axis === "X" ? 0 : 1],
                          text: "this." + key.key.name,
                        },
                      ]);
                    });
              }
            }
            confirmBtn("Insert block", () => {
              let parsed = read(
                "class Draft { method(){\n" + input.value + "\n} }",
              );
              walk(parsed.ast, (n) => {
                if (
                  n.type === "CallExpression" &&
                  [
                    "this.entity.setVelocity",
                    "this.entity.addVelocity",
                  ].includes(slice(parsed.source, n.callee)) &&
                  (n.arguments.length !== 2 ||
                    n.arguments.some(
                      (a) =>
                        a.type === "Literal" && typeof a.value !== "number",
                    ))
                )
                  throw Error(
                    "Velocity requires two numbers or numeric expressions.",
                  );
              });
              go(input.value);
            });
          }
          link(group);
        },
        "choice " + group,
      );
      make(b, "small", "", description);
      if (preset === title) {
        b.click();
        return;
      }
    }
    if (!entries.length)
      make(
        list,
        "p",
        "",
        "No matches. Try another word or add custom JavaScript.",
      );
  }
  q.oninput = show;
  show();
  if (!preset) q.focus();
}
// Insertion points are AST statement boundaries, never screen coordinates
// guessed from the displayed labels. A stale drag cannot edit another file.
let stops = [],
  category = "motion",
  drag = null;
const names = {
  motion: "Motion",
  media: "Looks & world",
  event: "Events",
  logic: "Control",
  input: "Sensing",
  data: "Variables",
  raw: "JavaScript",
};
const samples = {
  "Set velocity": "set velocity x [200] y [-100]",
  "Change velocity": "change vx by [50] vy by [0]",
  "Jump from the floor": "if grounded then jump",
  Teleport: "go to x [100] y [100]",
  "Apply impulse": "impulse x [100] y [0]",
  "Apply force": "force x [0] y [-1200]",
  "Look for ground": "look down [100] px",
  "Check nearby objects": "check area [32] × [32]",
  "Check ahead": "check [40] px ahead",
  "Set collision mask": "set collision mask to [1]",
  "Move with stick or keys": "set vx to move x × [220]",
  "Log a message": "log [Hello]",
  "Start timer": "start clock for [1] s",
};
function snapTarget(el, body, anchor, hook) {
  stops.push({ el, body, anchor, hook });
}
function nearest(x, y) {
  let area = $("scroll").getBoundingClientRect();
  if (x < area.left || x > area.right || y < area.top || y > area.bottom)
    return;
  let min = 44,
    result;
  for (let stop of stops) {
    const { el, anchor, body } = stop;
    if (!anchor && body.body.at(-1)?.type === "ReturnStatement") continue;
    let r = (
      anchor ? el : el.querySelector(":scope > .add")
    ).getBoundingClientRect();
    if (r.top < area.top - 3 || r.top > area.bottom) continue;
    let score = Math.abs(y - r.top) + Math.max(0, r.left - x) * 0.5;
    if (score < min) {
      result = { ...stop, r };
      min = score;
    }
  }
  return result;
}
function highlight(x, y) {
  if (!drag) return;
  let { ghost, line } = drag;
  ghost.style.left = x + 12 + "px";
  ghost.style.top = y + 8 + "px";
  drag.stop = nearest(x, y);
  line.hidden = !drag.stop;
  if (drag.stop) {
    let r = drag.stop.r;
    Object.assign(line.style, {
      left: r.left + "px",
      top: r.top - 2 + "px",
      width: Math.max(95, r.width) + "px",
    });
  }
}
function finishDrag(apply) {
  if (!drag) return;
  let { ghost, line, stop, item, revision, owner, el } = drag;
  drag = null;
  ghost.remove();
  line.remove();
  document.body.classList.remove("dragging");
  if (
    !apply ||
    !stop ||
    ed !== owner ||
    revision !== ed.revision ||
    ed.error ||
    !stop.el.isConnected
  )
    return;
  safe(() => {
    const { body, anchor, hook } = stop;
    activeMethod = hook;
    let [key, title, source] = item;
    if (!source || key === "raw" || dependencyNotice(title, hook))
      return palette(key, body, anchor, title);
    if (
      anchor &&
      ed.doc.comments.some(
        (c) =>
          c.end <= anchor.start &&
          c.start >=
            (body.body[body.body.indexOf(anchor) - 1]?.end ?? body.start),
      )
    )
      throw Error("Use Code to insert before a commented statement.");
    let before = ed.source;
    const next = anchor
      ? patch(before, [
          {
            start: anchor.start,
            end: anchor.start,
            text:
              source
                .split("\n")
                .join(newline(before) + indent(before, anchor)) +
              newline(before) +
              indent(before, anchor),
          },
        ])
      : insertIn(ed.doc, body, source);
    let parsed = read(next),
      found = false;
    const count = read("function check(){" + source + "}").ast.body[0].body.body
      .length;
    walk(parsed.ast, (n) => {
      if (
        n.type === "BlockStatement" &&
        n.start === body.start &&
        n.body.length === body.body.length + count
      ) {
        const at = anchor ? body.body.indexOf(anchor) : body.body.length;
        found = body.body.every(
          (old, i) =>
            slice(before, old) === slice(next, n.body[i < at ? i : i + count]),
        );
      }
    });
    if (!found)
      throw Error("This would join two statements. Check semicolons in Code.");
    setSource(next);
    const method = current().body.body.find((n) => n.key?.name === hook);
    locate(method);
    status("Added " + title + " · Undo to remove");
  });
}
function draggablePiece(el, item) {
  let suppress = false;
  el.addEventListener(
    "click",
    (e) => {
      if (suppress) {
        e.stopImmediatePropagation();
        suppress = false;
      }
    },
    true,
  );
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || ed.error || !current()) return;
    suppress = false;
    const x = e.clientX,
      y = e.clientY;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => {
      if (!el.hasPointerCapture(ev.pointerId)) return;
      if (!drag && Math.hypot(x - ev.clientX, y - ev.clientY) > 6) {
        suppress = true;
        let ghost = el.cloneNode(true);
        ghost.classList.add("ghost");
        document.body.append(ghost);
        const line = div(document.body, "snapline");
        drag = { ghost, line, item, revision: ed.revision, owner: ed, el };
        document.body.classList.add("dragging");
      }
      highlight(ev.clientX, ev.clientY);
    };
    el.onpointerup = (ev) => {
      if (drag) {
        highlight(ev.clientX, ev.clientY);
        finishDrag(true);
      }
      el.onpointermove = null;
    };
    el.onpointercancel = () => finishDrag(false);
  });
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && drag) {
    drag.el.onpointermove = null;
    finishDrag(false);
  }
});
window.addEventListener("blur", () => finishDrag(false));
function displayShelf() {
  const shelf = $("pieces"),
    query = $("search").value.trim().toLowerCase();
  shelf.replaceChildren();
  $("trayTitle").textContent = query ? "Search results" : names[category];
  for (let child of $("tools").children)
    child.classList.toggle("chosen", !query && child.dataset.kind === category);
  let entries = actions.map(([key, title, source, d]) => [
    key,
    title,
    freshTemplate(source, ed.doc),
    d,
  ]);
  for (let name of manifest.buttons)
    for (let edge of ["pressed", "held", "released"]) {
      const action = JSON.stringify(name);
      entries.push([
        "input",
        name + " · " + edge,
        "if (this.input[" +
          action +
          "]." +
          edge +
          ') {\n  this.game.log("' +
          edge +
          '", this);\n}',
        "Check a named button",
      ]);
    }
  if (!query && category === "data")
    btn(
      shelf,
      "＋ Make a variable",
      () => palette("data", undefined, undefined, "New variable"),
      "createvar",
    );
  shelf.previousElementSibling.textContent =
    category === "event" && !query
      ? "Click to add an event or find its stack."
      : "Drag into a stack or click to edit.";
  if (category === "event" || query) {
    for (let [key, title] of Object.entries(hooks)) {
      if (query && !(title + " " + key).toLowerCase().includes(query)) continue;
      let existing = current()?.body.body.find((n) => n.key?.name === key);
      btn(
        shelf,
        title,
        () => {
          if (!current()) throw Error("Choose a behavior first.");
          if (!existing) {
            activeMethod = key;
            setSource(
              insertIn(
                ed.doc,
                current().body,
                key + "(" + params(key) + ") {\n}",
              ),
            );
          }
          const event = current().body.body.find((n) => n.key?.name === key);
          activeMethod = key;
          locate(event);
          $("board")
            .querySelector('[data-start="' + event.start + '"]')
            ?.scrollIntoView({ block: "nearest" });
        },
        "piece event",
        existing ? "Go to " + key : "Add " + key,
      );
    }
    if (!query) return;
  }
  for (let item of entries) {
    const [key, title, s, desc] = item;
    if (
      query
        ? ![...item, samples[title]].join(" ").toLowerCase().includes(query)
        : category !== key
    )
      continue;
    let el = btn(
      shelf,
      "",
      () => palette(key, undefined, undefined, title),
      "piece " + key,
      title + " · " + desc,
    );
    el.setAttribute("aria-label", title);
    for (let [index, part] of (samples[title] || title)
      .split(/[\[\]]/)
      .entries())
      if (index % 2) make(el, "span", "sample", part);
      else el.append(part);
    draggablePiece(el, item);
  }
  if (!shelf.children.length) make(shelf, "p", "", "No matching blocks.");
}
$("search").oninput = displayShelf;
for (let [key, title] of Object.entries(names)) {
  let b = btn(
    $("tools"),
    title,
    () => {
      if (innerWidth <= 1220 || view === "code") return palette(key);
      category = key;
      $("search").value = "";
      displayShelf();
      $("pieces").parentElement.scrollTop = 0;
    },
    key,
  );
  b.dataset.kind = key;
  b.prepend(document.createElement("i"));
}
function projectInfo() {
  const base = {
    buttons: [],
    vectors: [],
    axes: [],
    scenes: [],
    all: [],
    overrides: Object.create(null),
    controls: Object.create(null),
    clips: [],
    children: [],
    assets: [],
  };
  const d = files.get(named("project.js"))?.ed.doc;
  if (!d) return base;
  walk(d.ast, (n) => {
    if (
      n.type === "CallExpression" &&
      n.callee.name === "node" &&
      n.arguments[3]?.value === "hero" &&
      typeof n.arguments[0]?.value === "string"
    )
      base.children.push(n.arguments[0].value);
    if (
      n.type === "Property" &&
      n.key?.name === "asset" &&
      typeof n.value?.value === "string"
    )
      base.assets.push(n.value.value);
    if (n.type === "VariableDeclarator" && n.id.name === "actions")
      for (let p of n.init?.properties || []) {
        const key = p.key?.name || p.key?.value;
        if (!key) continue;
        if (
          p.value?.properties?.some(
            (s) => s.key?.name === "type" && s.value?.value === "axis",
          )
        )
          base.axes.push(key);
        if (p.value?.callee?.name === "button")
          base.controls[key] = p.value.arguments
            .map((a) => a.value)
            .filter((v) => typeof v === "string");
        if (p.value?.type === "ObjectExpression") {
          const bindings = p.value.properties.find(
            (b) => b.key?.name === "bindings",
          )?.value?.elements;
          if (bindings)
            base.controls[key] = bindings.flatMap(
              (b) =>
                b?.properties
                  ?.map((x) => x.value?.value)
                  .filter((v) => typeof v === "string") || [],
            );
        }
        if (
          p.value.callee?.name === "button" ||
          p.value.properties?.some(
            (s) => s.key?.name === "type" && s.value.value === "button",
          )
        )
          base.buttons.push(key);
        if (
          p.value.properties?.some(
            (s) => s.key?.name === "type" && s.value.value === "vector2",
          )
        )
          base.vectors.push(key);
      }
    if (n.type === "Property" && n.key.name === "states")
      base.clips =
        n.value.properties?.map((p) => p.key?.name).filter(Boolean) || [];
    if (n.type === "Property" && n.key.name === "scenes")
      base.scenes =
        n.value.properties?.map((p) => p.key?.name).filter(Boolean) || [];
    if (
      n.type === "CallExpression" &&
      n.callee.name === "actor" &&
      n.arguments[1]?.value === "player"
    )
      for (let a of n.arguments[5]?.properties || [])
        for (let p of a.value?.properties || [])
          if (a.key && p.key && p.value.type === "Literal")
            (base.overrides[a.key.name] ??= {})[p.key.name] = p.value.value;
  });
  base.all = [...base.buttons, ...base.vectors, ...base.scenes];
  return base;
}
$("attach").onclick = () =>
  safe(() => {
    if (file !== files.get(named("scripts.js")) || !current())
      throw Error("Select an exported class in demo/scripts.js.");
    let source = Object.fromEntries(
      [...files].map(([k, v]) => [k, v.ed.source]),
    );
    if (workspace)
      for (let n of ["project.js", "scripts.js"])
        source[n] = files.get(named(n))?.ed.source;
    const targets = attachmentTargets(source["project.js"]);
    if (!targets.length)
      throw Error(
        "No editable actor definitions found. Check the project registry in Code.",
      );
    modal("Attach " + selected);
    const destination = select(
      "Actor ID in shared definition",
      targets.map((id) => [id, id]),
      targets.includes("hero") ? "hero" : targets[0],
    );
    const priority = field("Priority · lower runs first", "0");
    priority.type = "number";
    make(
      content,
      "p",
      "",
      "Every placement of this definition will change. Save both modules after reviewing the change.",
    );
    const preview = make(content, "pre");
    const plan = () => {
      const delta = register(
        source,
        selected,
        destination.value,
        Number(priority.value),
      );
      if (Object.keys(delta).length !== 1)
        throw Error("Export this class in Code before attaching.");
      return delta["project.js"];
    };
    destination.onchange = priority.oninput = () => {
      try {
        preview.textContent = plan()
          .split("\n")
          .filter((line) => !source["project.js"].split("\n").includes(line))
          .join("\n");
      } catch (e) {
        preview.textContent = e.message;
      }
    };
    destination.onchange();
    confirmBtn("Apply to project draft", () => {
      if (files.get(named("project.js")).ed.source !== source["project.js"])
        throw Error("Project changed. Reopen the attachment dialog.");
      files.get(named("project.js")).ed.set(plan());
      dialog.close();
      choose(named("project.js"));
      switchView("code");
      let at = code.value.indexOf(
        "behavior(" +
          JSON.stringify(destination.value) +
          ', "' +
          files.get(named("scripts.js")).selected +
          '"',
      );
      if (at >= 0) {
        code.focus();
        code.setSelectionRange(at, at + 20);
        cursor();
        code.scrollTop = (code.value.slice(0, at).split("\n").length - 4) * 22;
      }
    });
  });

async function ingest(items) {
  let first;
  for (let { f, handle } of items) {
    let name = workspace
        ? workspace.meta.entry.split("/").slice(0, -1).concat(f.name).join("/")
        : f.name,
      source = decode(await f.arrayBuffer());
    if (workspace && !/\.m?js$/i.test(name))
      throw Error("Select a JavaScript module.");
    let old = files.get(name);
    if (
      old &&
      (workspace || old.saved !== old.ed.source) &&
      old.ed.source !== source
    ) {
      let i = 1;
      const copy = (k) =>
        workspace
          ? name.replace(/(\.m?js)$/i, "-" + k + "$1")
          : name + " (" + k + ")";
      while (files.has(copy(i))) i++;
      name = copy(i);
    }
    first ??= name;
    addFile(name, source, handle);
  }
  manifest = projectInfo();
  if (first) choose(first);
}
$("open").onclick = () =>
  safe(async () => {
    modal("Open JavaScript");
    make(
      content,
      "p",
      "",
      "Open one or more modules as text. The editor never runs imported code. Choose scripts.js and project.js together for the demo registry.",
    );
    btn(
      content,
      "Open copies…",
      () => {
        dialog.close();
        $("files").click();
      },
      "choice input",
    );
    if (window.showOpenFilePicker)
      btn(
        content,
        "Open for local editing…",
        async () => {
          let handles = await window.showOpenFilePicker({
            multiple: true,
            types: [
              {
                description: "JavaScript",
                accept: { "text/javascript": [".js", ".mjs"] },
              },
            ],
          });
          await ingest(
            await Promise.all(
              handles.map(async (handle) => ({
                f: await handle.getFile(),
                handle,
              })),
            ),
          );
          dialog.close();
        },
        "choice motion",
      );
    btn(
      content,
      "New empty module",
      () => {
        let i = 1;
        while (files.has("behavior" + i + ".js")) i++;
        let name = "behavior" + i + ".js";
        addFile(name, "");
        choose(name);
        dialog.close();
        newClass();
      },
      "choice event",
    );
  });
$("files").onchange = () =>
  safe(async () => {
    await ingest([...$("files").files].map((f) => ({ f })));
    $("files").value = "";
  });
function download(name, source) {
  let a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("save").onclick = () =>
  safe(async () => {
    let f = file,
      name = $("file").value,
      s = f.ed.source,
      revision = f.ed.revision;
    if (f.ed.error) throw Error("Correct the draft before saving.");
    if (f.handle) {
      const disk = decode(await (await f.handle.getFile()).arrayBuffer());
      if (f !== file || f.ed.revision !== revision)
        throw Error("Selection changed. Save the current revision again.");
      if (disk !== f.saved) {
        modal("File changed on disk");
        make(
          content,
          "p",
          "",
          "The external version and your current draft differ. The original file has not been changed.",
        );
        make(content, "pre", "", "On disk\n" + disk);
        make(content, "pre", "", "Your draft\n" + s);
        btn(
          content,
          "Download draft separately",
          () => {
            download(name.split("/").at(-1) + ".draft.js", s);
            dialog.close();
          },
          "choice logic",
        );
        btn(
          content,
          "Load disk version · keep draft in Undo",
          () => {
            f.ed.set(disk, f.ed.revision, true);
            f.saved = disk;
            dialog.close();
            sync();
          },
          "choice input",
        );
        return;
      }
      const writer = await f.handle.createWritable();
      if (
        decode(await (await f.handle.getFile()).arrayBuffer()) !== disk ||
        f.ed.revision !== revision
      ) {
        await writer.abort();
        throw Error("File changed while saving. Review before retrying.");
      }
      await writer.write(s);
      await writer.close();
    } else
      download(
        name
          .split("/")
          .at(-1)
          .replace(/ \(\d+\)$/, ""),
        s,
      );
    f.saved = s;
    sync(true);
    status(f.handle ? "Saved " + name : "Download requested · " + name);
  });
window.addEventListener("beforeunload", (e) => {
  if (changed()) {
    e.preventDefault();
    e.returnValue = true;
  }
});
$("help").onclick = () => {
  modal("Working in Skiff Blocks");
  for (let line of [
    "Pick a behavior, then click a value to edit it. On wide screens drag a block from the palette to the purple line. Escape cancels. Use + Add block inside an event to search for actions. Click ••• to move or remove a statement.",
    "Open Checks in the footer to review errors, warnings and suggestions across modules.",
    "Click source text to find its block. Click a card to locate its source. JS cards keep unsupported syntax verbatim. Syntax errors pause block editing until fixed.",
    "Ctrl / ⌘ Z undoes in the current module. Shift Z redoes with the same modifier. Ctrl / ⌘ S saves it. Use Tab and Enter to select controls.",
    "The demo opens as local drafts. Save JS downloads the current file. Replace your own demo copy and reload the game to test it. Open for local editing can write to a file you select on supported browsers.",
    "The toolbox uses Glass Harbor names. Verify unknown actions, resources and components for other projects. No imported module executes here.",
  ])
    make(content, "p", "", line);
  link("raw");
};
// Project mode owns a file map. The per-module buffers stay the source of truth.
let workspace,
  timer,
  busy = false;
function named(name) {
  if (!workspace) return name;
  const m = workspace.meta;
  return (
    (name === "project.js" ? m.files?.project : m.files?.behaviors?.[0]) ||
    [...files.keys()].find((p) => p.endsWith("/" + name)) ||
    name
  );
}
function changed() {
  return (
    !!workspace?.dirty ||
    workspace?.savedData !== workspace?.data ||
    [...files.values()].some((f) =>
      workspace ? f.ed.source !== f.baseline : f.ed.source !== f.saved,
    )
  );
}
function snapshot() {
  const out = new Map(workspace.data);
  for (const [path, f] of files) out.set(path, encode(f.ed.source));
  return out;
}
function scheduleDraft() {
  clearTimeout(timer);
  if (!workspace) return;
  $("projectTitle").textContent =
    workspace.meta.title + (changed() ? " •" : "");
  $("projectTitle").title = workspace.name;
  if (!changed()) return;
  const w = workspace;
  timer = setTimeout(() => {
    if (w === workspace)
      storeDraft("save", {
        id: w.id,
        title: w.meta.title,
        time: Date.now(),
        data: snapshot(),
      }).catch(() => status("Recovery unavailable. Save a ZIP now.", true));
  }, 600);
}
function install(data, meta, handle, disk, dirty = false) {
  const next = new Map();
  for (let [path, bytes] of data) {
    if (!/\.m?js$/i.test(path)) continue;
    let source = decode(bytes);
    next.set(path, {
      ed: new Editor(source),
      saved: source,
      baseline: source,
      selected: path.endsWith("/scripts.js") ? "Dash" : "",
    });
  }
  const first = next.has(meta.files?.behaviors?.[0])
    ? meta.files.behaviors[0]
    : meta.entry;
  const open = () => {
    clearTimeout(timer);
    files = next;
    file = null;
    workspace = {
      savedData: data,
      undo: [],
      redo: [],
      id: crypto.randomUUID(),
      data,
      meta,
      handle,
      disk,
      dirty,
      name: handle?.name || safeName(meta.title) + ".zip",
    };
    document.body.classList.add("inProject");
    document.title = meta.title + " · Project";
    dialog.close();
    choose(first);
    switchView(ed.doc?.classes.length ? "split" : "code");
    status(
      "Opened " + meta.title + " · " + data.size + " files · No code has run",
    );
  };
  if (!changed()) return open();
  modal("Unsaved work");
  make(
    content,
    "p",
    "",
    "Save before switching, or discard the current edits. Closing this window cancels the switch.",
  );
  if (workspace)
    btn(
      content,
      "Save current project",
      async () => {
        let w = workspace;
        await saveProject(false);
        if (w === workspace && !changed() && !dialog.open) open();
      },
      "choice input",
    );
  else
    btn(
      content,
      "Save current JS module",
      () => {
        dialog.close();
        $("save").click();
      },
      "choice input",
    );
  btn(content, "Discard and open " + meta.title, open, "choice logic");
}
function reviewArchive(data, handle, disk, dirty = false) {
  const meta = inspect(data);
  modal(meta.title);
  make(
    content,
    "p",
    "",
    data.size +
      " files · Engine " +
      meta.engineVersion +
      " · Format " +
      meta.formatVersion,
  );
  make(
    content,
    "p",
    "",
    "Starts at " +
      meta.entry +
      ". Opening reads the source only. Use Play only for projects you trust.",
  );
  if (meta.formatVersion !== 1) {
    make(
      content,
      "p",
      "warn",
      "Unknown format. Read-only file listing. Your original ZIP is unchanged.",
    );
    make(content, "pre", "", [...data.keys()].join("\n"));
    return;
  }
  try {
    player(data, false);
  } catch (e) {
    make(content, "p", "warn", "Needs repair · " + e.message);
  }
  confirmBtn("Open for editing", () =>
    install(data, meta, handle, disk, dirty),
  );
}
async function loadZip(file, handle = null) {
  const bytes = await getBytes(file);
  const data = locateArchive(await processZip("unpack", bytes));
  if (data.has("project.json")) return reviewArchive(data, handle, bytes);
  const js = [...data.keys()].filter((k) => /\.m?js$/i.test(k));
  if (!js.length) throw Error("No project.json or JavaScript entry found.");
  modal("Set up this ZIP");
  const title = field("Title", file.name.replace(/\.zip$/i, ""));
  const entry = select(
    "Startup module",
    js.map((k) => [k, k]),
    js.find((k) => /(^|\/)main\.js$/.test(k)) || js[0],
  );
  make(
    content,
    "p",
    "",
    "A new project.json will be added to a copy. The original stays untouched.",
  );
  confirmBtn("Review copy", () => {
    data.set("project.json", metadata(title.value, entry.value));
    reviewArchive(data, null, null, true);
  });
}
async function exclusive(fn) {
  if (busy) throw Error("A file operation is already running.");
  busy = true;
  try {
    await fn();
  } catch (e) {
    if (e.name !== "AbortError") throw e;
  } finally {
    busy = false;
  }
}
async function saveProject(as, download = false, draft = false) {
  if (!workspace) return menu();
  let w = workspace;
  const invalid = [...files].find(([, f]) =>
    checks(f.ed).some((d) => !d.severity),
  );
  if (invalid && !draft) {
    modal("Save a repair copy?");
    make(
      content,
      "p",
      "",
      "Error in " +
        invalid[0] +
        ". Save all drafts separately without replacing the working ZIP.",
    );
    confirmBtn("Save Draft As…", () => saveProject(true, true, true));
    return;
  }
  return exclusive(async () => {
    const sourceData = w.data,
      snap = snapshot();
    const name = draft ? safeName(w.meta.title) + "-draft.zip" : w.name;
    let handle = download ? null : as ? null : w.handle;
    if (!download && !handle && window.showSaveFilePicker)
      handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [
          {
            description: "Editable project",
            accept: { "application/zip": [".zip"] },
          },
        ],
      });
    if (as && handle && w.handle && (await handle.isSameEntry(w.handle)))
      throw Error("Choose a new file for Save As.");
    if (handle && !handle.name.toLowerCase().endsWith(".zip"))
      throw Error("Choose a ZIP destination.");
    const original = handle
      ? handle === w.handle
        ? w.disk
        : await getBytes(await handle.getFile())
      : null;
    status("Verifying " + name + "…");
    const bytes = await processZip("pack", snap);
    if (workspace !== w) throw Error("Active project changed.");
    if (handle) {
      if (!same(original, await getBytes(await handle.getFile()))) {
        modal("File changed on disk");
        make(
          content,
          "p",
          "",
          "The external ZIP differs from the version you opened. Your draft and the external ZIP are intact.",
        );
        btn(content, "Save As…", () => saveProject(true), "choice input");
        btn(
          content,
          "Review disk copy",
          async () => loadZip(await handle.getFile(), handle),
          "choice logic",
        );
        return;
      }
      const writer = await handle.createWritable();
      try {
        await writer.write(bytes);
        if (!same(original, await getBytes(await handle.getFile())))
          throw Error("File changed during save. Use Save As.");
        await writer.close();
      } catch (e) {
        await writer.abort().catch(() => {});
        throw e;
      }
      if (!same(bytes, await getBytes(await handle.getFile())))
        throw Error("Disk verification failed. Keep the recovery copy.");
      w.handle = handle;
      w.disk = bytes;
      w.name = handle.name;
    } else downloadFile(name, bytes);
    if (!draft && !(download && w.handle)) {
      for (let [path, f] of files)
        if (snap.has(path)) f.baseline = decode(snap.get(path));
      w.savedData = sourceData;
      w.dirty = false;
      if (!handle)
        storeDraft("save", {
          id: w.id,
          title: w.meta.title,
          time: Date.now(),
          data: snap,
        }).catch(() =>
          status("Download requested. Recovery unavailable.", true),
        );
      else if (!changed()) storeDraft("delete", w.id).catch(() => {});
    }
    dialog.close();
    sync(true);
    status(
      (handle ? "Saved and verified · " : "Download requested · ") +
        (handle?.name || name) +
        (changed() ? " · Newer edits remain" : ""),
    );
  });
}
async function openStudio() {
  verifyScripts();
  const w = workspace;
  const html = await studioPreview(snapshot(), w.meta);
  if (w !== workspace) throw Error("The project changed.");
  modal("Studio · " + w.meta.title);
  const info = make(
    content,
    "p",
    "",
    "Run with the current project. Edit a setting in the inspector to review its source change.",
  );
  const frame = make(content, "iframe", "gamepreview studioPreview");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.title = "Runtime inspector";
  const accept = btn(content, "Apply reviewed value", () => {}, "primary");
  accept.hidden = true;
  const onEdit = (e) => {
    if (
      !frame.isConnected ||
      e.source !== frame.contentWindow ||
      e.data?.type !== "inspector-change"
    )
      return;
    accept.hidden = true;
    const data = e.data;
    const p = files.get(named("project.js")),
      s = files.get(named("scripts.js"));
    try {
      if ([p, s].some((f) => f?.ed.error))
        throw Error("Repair the draft in Code first.");
      const edit = authoredEdit(p?.ed.doc, s?.ed.doc, data);
      const target = edit.module === p?.ed.doc ? p : s;
      info.textContent =
        edit.scope +
        " · " +
        (data.script || data.id) +
        " · " +
        data.key +
        " · " +
        JSON.stringify(edit.previous) +
        " → " +
        JSON.stringify(data.value);
      accept.hidden = false;
      accept.onclick = () =>
        safe(() => {
          if (workspace !== w || target.ed.doc !== edit.module)
            throw Error("Reopen Studio to review the latest revision.");
          validateEdit(target.ed.doc, edit.next);
          target.ed.set(edit.next);
          dialog.close();
          choose(target === p ? named("project.js") : named("scripts.js"));
          if (target === p) switchView("code");
          status("Applied " + data.key + " to the project draft");
        });
    } catch (err) {
      info.textContent = err.message;
    }
  };
  window.addEventListener("message", onEdit);
  dialog.addEventListener(
    "close",
    () => window.removeEventListener("message", onEdit),
    { once: true },
  );
  frame.srcdoc = html;
}

function verifyScripts() {
  const bad = [...files].find(([, f]) => checks(f.ed).some((d) => !d.severity));
  if (bad) throw Error("Repair " + bad[0] + " before running or exporting.");
}
function previewGame() {
  verifyScripts();
  const html = player(snapshot());
  modal("Play · " + workspace.meta.title);
  const frame = make(content, "iframe", "gamepreview");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.title = "Game preview";
  frame.srcdoc = sandbox(html);
  frame.focus();
}
dialog.addEventListener("close", () => {
  content.querySelector(".gamepreview")?.remove();
});
function exportGame() {
  verifyScripts();
  modal("Export Game");
  const name = safeName(workspace.meta.title);
  make(
    content,
    "p",
    "",
    "Export the current edits. Keep the editable project ZIP for future changes.",
  );
  btn(
    content,
    "Offline HTML · open directly",
    () => {
      downloadFile(name + "-play.html", player(snapshot()), "text/html");
      dialog.close();
      status("Download requested · Offline HTML");
    },
    "choice motion",
  );
  btn(
    content,
    "Web ZIP · extract and serve index.html",
    () =>
      exclusive(async () => {
        const bytes = await processZip("pack", player(snapshot(), false));
        downloadFile(name + "-web.zip", bytes);
        dialog.close();
        status("Download requested · Web ZIP");
      }),
    "choice media",
  );
}
function assetDetails(path) {
  const owner = workspace;
  modal(path);
  const refs = [];
  let dynamic = false;
  for (const [name, f] of files) {
    if (f.ed.error) {
      dynamic = true;
      continue;
    }
    walk(f.ed.doc.ast, (n) => {
      if (
        n.type !== "CallExpression" ||
        n.callee.property?.name !== "load" ||
        !(
          n.callee.object?.property?.name === "assets" ||
          n.callee.object?.name === "assets"
        )
      )
        return;
      let arg = n.arguments[1];
      if (typeof arg?.value !== "string") {
        dynamic = true;
        return;
      }
      if (arg.value === path || arg.value === "./" + path)
        refs.push({ name, arg });
    });
  }
  make(
    content,
    "p",
    "",
    refs.length +
      " direct asset reference(s). Only literal assets.load paths are tracked. Check computed references before changing files.",
  );
  if (refs.length)
    make(
      content,
      "pre",
      "",
      refs.map((r) => r.name + " · line " + r.arg.loc.start.line).join("\n"),
    );
  const input = make(content, "input");
  input.type = "file";
  input.onchange = () =>
    safe(async () => {
      if (!input.files.length) return;
      const data = await getBytes(input.files[0]);
      if (owner !== workspace || !input.isConnected) return;
      workspace.data = new Map(workspace.data).set(path, data);
      sync();
      assets();
    });
  make(
    content,
    "p",
    "",
    "Choose a replacement above, or update the path below.",
  );
  if (!path.startsWith("assets/")) return;
  const dest = field("Asset path", path);
  btn(
    content,
    "Rename and update references",
    () => {
      if (dynamic)
        throw Error(
          "Resolve dynamic asset paths and syntax errors before renaming.",
        );
      if (
        !dest.value.startsWith("assets/") ||
        /\.m?js$/i.test(dest.value) ||
        collision(snapshot(), dest.value)
      )
        throw Error("Choose an unused asset path inside assets/.");
      const edits = [];
      for (let [name, f] of files) {
        const changes = refs
          .filter((r) => r.name === name)
          .map(({ arg }) => ({ ...arg, text: JSON.stringify(dest.value) }));
        if (!changes.length) continue;
        const source = patch(f.ed.source, changes);
        read(source);
        edits.push([f.ed, source]);
      }
      for (let [editor, value] of edits) editor.set(value);
      workspace.data = new Map(workspace.data).set(
        dest.value,
        workspace.data.get(path),
      );
      workspace.data.delete(path);
      sync();
      assets();
    },
    "choice input",
  );
  if (!dynamic && !refs.length)
    btn(
      content,
      "Remove unreferenced file",
      () => {
        if (
          !confirm("Remove " + path + "? Check any indirect references first.")
        )
          return;
        workspace.data = new Map(workspace.data);
        workspace.data.delete(path);
        sync();
        assets();
      },
      "choice logic",
    );
}

function assets() {
  const owner = workspace;
  modal("Project files");
  const input = make(content, "input");
  input.type = "file";
  input.multiple = true;
  make(
    content,
    "p",
    "",
    "Add resources under assets/. To replace a file, choose it in the list. Use JS controls for scripts.",
  );
  input.onchange = () =>
    safe(async () => {
      const copy = new Map(workspace.data);
      for (let f of input.files) {
        const name = "assets/" + f.name;
        if (collision(copy, name) || files.has(name) || /\.m?js$/i.test(name))
          throw Error("Already present or script · " + name);
        copy.set(name, await getBytes(f));
      }
      if (workspace !== owner || !input.isConnected) return;
      workspace.data = copy;
      sync();
      assets();
    });
  for (const path of [...snapshot().keys()].sort()) {
    if (files.has(path))
      btn(
        content,
        path,
        () => {
          dialog.close();
          choose(path);
          if (!ed.doc?.classes.length) switchView("code");
        },
        "choice motion",
      );
    else if (path === "project.json") make(content, "p", "", path);
    else btn(content, path, () => assetDetails(path), "choice data");
  }
}
function menu() {
  modal("File");
  if (workspace) {
    make(
      content,
      "p",
      "",
      workspace.meta.title +
        " · " +
        workspace.name +
        " · " +
        (changed() ? "Unsaved changes" : "Current revision"),
    );
    btn(content, "Save Project", () => saveProject(false), "choice input");
    btn(content, "Save Project As…", () => saveProject(true), "choice input");
    btn(
      content,
      "Download ZIP copy",
      () => saveProject(true, true),
      "choice input",
    );
    btn(content, "Project files & assets", assets, "choice data");
    btn(content, "Export Game…", exportGame, "choice media");
  }
  btn(
    content,
    "New Project…",
    () => {
      modal("New Project");
      const name = field("Project title", "My Game");
      const kind = select("Start from", [
        ["blank", "Blank scene"],
        ["demo", "Glass Harbor · platformer"],
        ["second", "Catch · single module"],
      ]);
      confirmBtn(
        "Create project",
        () =>
          exclusive(async () => {
            const data = await starter(kind.value, name.value.trim());
            install(data, inspect(data), null, null, true);
          }),
        name,
      );
    },
    "choice event",
  );
  btn(content, "Open Project…", () => $("zipfile").click(), "choice motion");
  if (window.showOpenFilePicker)
    btn(
      content,
      "Open ZIP for local editing…",
      () =>
        exclusive(async () => {
          const [handle] = await window.showOpenFilePicker({
            types: [
              {
                description: "Project ZIP",
                accept: { "application/zip": [".zip"] },
              },
            ],
          });
          await loadZip(await handle.getFile(), handle);
        }),
      "choice motion",
    );
  btn(
    content,
    "Recovery copies…",
    async () => {
      const list = await storeDraft("get");
      modal("Recovery copies");
      if (!list.length)
        make(content, "p", "", "No local drafts on this browser.");
      for (let item of list.sort((a, b) => b.time - a.time)) {
        btn(
          content,
          item.title + " · " + new Date(item.time).toLocaleString(),
          () => reviewArchive(item.data, null, null, true),
          "choice input",
        );
        btn(
          content,
          "Delete this recovery copy",
          async () => {
            if (confirm("Delete the recovery copy for " + item.title + "?")) {
              await storeDraft("delete", item.id);
              menu();
            }
          },
          "tiny",
        );
      }
    },
    "choice raw",
  );
}
$("zipfile").onchange = () =>
  safe(async () => {
    const input = $("zipfile"),
      f = input.files[0];
    input.value = "";
    if (f) await exclusive(() => loadZip(f));
  });
$("menu").onclick = () => safe(menu);
$("studio").onclick = () => safe(openStudio);
$("play").onclick = () => safe(previewGame);

safe(async () => {
  if (location.hash === "#project" || location.hash === "#file") {
    const data = await starter("demo", "Glass Harbor");
    install(data, inspect(data), null, null, false);
    if (location.hash === "#file") menu();
    return;
  }
  for (let name of ["scripts.js", "project.js"]) {
    let response = await fetch("../demo/" + name);
    if (!response.ok)
      throw Error("Start a local HTTP server in the Skiff root.");
    addFile(name, decode(await response.arrayBuffer()));
  }
  manifest = projectInfo();
  choose("scripts.js");
  if (innerWidth < 780) switchView("blocks");
});
