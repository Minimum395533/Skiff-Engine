// Imported modules are data. Neither parser nor scope analysis evaluates a script.
import { parse, analyze } from "./vendor/parser.mjs";
export const slice = (source, n) => source.slice(n.start, n.end);
export function walk(node, visit) {
  if (!node?.type || typeof node.type !== "string") return;
  if (visit(node) === false) return;
  for (let child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach((n) => walk(n, visit));
    else if (child?.type) walk(child, visit);
  }
}
export function read(source) {
  const tokens = [],
    comments = [];
  const ast = parse(source, {
    ecmaVersion: "latest",
    sourceType: "module",
    ranges: true,
    locations: true,
    onToken: tokens,
    onComment: comments,
  });
  const classes = [],
    other = [],
    imports = new Set();
  for (let n of ast.body)
    if (
      n.type === "ImportDeclaration" &&
      /(?:^|\/)engine\/(?:game|node)\.js$/.test(n.source.value)
    ) {
      for (let s of n.specifiers)
        if (s.imported?.name === "ScriptNode") imports.add(s.local.name);
    }
  for (let statement of ast.body) {
    let n = statement.declaration || statement;
    if (
      n.type === "ClassDeclaration" &&
      n.id &&
      imports.has(n.superClass?.name)
    )
      classes.push(n);
    else other.push(statement);
  }
  let scopes;
  try {
    scopes = analyze(ast, {
      ecmaVersion: 2024,
      sourceType: "module",
      fallback: "iteration",
      optimistic: false,
    });
  } catch {
    /* Unknown syntax is preserved. Disable unsafe scope edits. */
  }
  return { source, tokens, comments, ast, classes, other, scopes };
}
export function binding(doc, node) {
  return doc.scopes?.scopes
    .flatMap((s) => s.variables)
    .find((v) =>
      [...v.identifiers, ...v.references.map((r) => r.identifier)].some(
        (n) => n.start === node.start,
      ),
    );
}
export function patch(source, changes) {
  let limit = source.length;
  for (let { start, end, text } of [...changes].sort(
    (a, b) => b.start - a.start,
  )) {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > limit ||
      end < start
    )
      throw Error("Overlapping or outdated edit");
    source = source.slice(0, start) + text + source.slice(end);
    limit = start;
  }
  return source;
}
export function rename(doc, id, name) {
  let variable = binding(doc, id);
  if (
    !variable ||
    !variable.defs.every((d) => ["Variable", "Parameter"].includes(d.type))
  )
    throw Error("Only local variables and parameters can be renamed here.");
  if (!/^[a-zA-Z_$][\w$]*$/.test(name))
    throw Error("Choose a valid JavaScript variable name.");
  if (name === variable.name) return doc.source;
  // Conservative for closures, shorthand, eval, and names captured from outer scopes.
  let refs = [
    ...new Set([
      ...variable.identifiers,
      ...variable.references.map((r) => r.identifier),
    ]),
  ];
  walk(doc.ast, (n) => {
    if (n.type === "Identifier" && n.name === name)
      throw Error(
        "That name already occurs in this module. Choose an unused name.",
      );
    if (
      (n.type === "Property" &&
        n.shorthand &&
        refs.some((r) => r.start === n.key.start)) ||
      (n.type === "CallExpression" && n.callee.name === "eval")
    )
      throw Error("Rename this binding in Code to preserve its meaning.");
  });
  let source = patch(
    doc.source,
    refs.map((r) => ({ ...r, text: name })),
  );
  let after = read(source);
  if (
    !after.scopes?.scopes.some((s) =>
      s.variables.some(
        (v) =>
          v.name === name && v.references.length === variable.references.length,
      ),
    )
  )
    throw Error("Binding changed. Edit in Code instead.");
  return source;
}
export const newline = (s) => (s.includes("\r\n") ? "\r\n" : "\n");
export function indent(s, n) {
  return s
    .slice(s.lastIndexOf("\n", n.start - 1) + 1, n.start)
    .match(/^\s*/)[0];
}
export function insertIn(doc, body, code) {
  const s = doc.source,
    nl = newline(s),
    base = indent(s, body),
    unit = /^\t/m.test(s) ? "\t" : s.match(/^ +(?=\S)/m)?.[0] || "  ";
  const pad = body.body.length
    ? indent(s, body.body[0]) || base + unit
    : base + unit;
  const end = body.end - 1,
    last = s.lastIndexOf("\n", end - 1) + 1;
  const start = last > body.start && !s.slice(last, end).trim() ? last : end;
  const text =
    (start === end && last !== end ? nl : "") +
    code
      .split("\n")
      .map(
        (line) =>
          pad + line.replace(/^(?:  )+/, (m) => unit.repeat(m.length / 2)),
      )
      .join(nl) +
    nl +
    (start === end ? base : "");
  return patch(s, [{ start, end: start, text }]);
}
export function literal(s, n, value) {
  if (typeof n.value === "number") {
    if (value.trim() === "" || !Number.isFinite(Number(value)))
      throw Error("Enter a finite number.");
    return String(Number(value));
  }
  if (typeof n.value === "boolean") {
    if (!["true", "false"].includes(value))
      throw Error("Choose true or false.");
    return value;
  }
  let text = JSON.stringify(value);
  return s[n.start] === "'"
    ? "'" + text.slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'") + "'"
    : text;
}
export function decode(buf) {
  let s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    buf,
  );
  if (s.includes("\0")) throw Error("Open UTF-8 JavaScript files only.");
  return s;
}
export class Editor {
  constructor(source) {
    this.source = source;
    this.revision = 0;
    this.undoStack = [];
    this.redoStack = [];
    this.refresh();
  }
  refresh() {
    this.revision++;
    try {
      this.doc = read(this.source);
      this.error = null;
    } catch (e) {
      this.error = e;
    }
  }
  set(next, revision = this.revision, typed = false) {
    if (revision !== this.revision)
      throw Error("The file changed. Reopen this block.");
    if (!typed) read(next);
    if (next === this.source) return;
    this.undoStack.push(this.source);
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack = [];
    this.source = next;
    this.refresh();
  }
  edit(changes, rev) {
    if (this.error) throw Error("Correct the JavaScript draft first.");
    this.set(patch(this.source, changes), rev);
  }
  history(back = true) {
    let [a, b] = back
      ? [this.undoStack, this.redoStack]
      : [this.redoStack, this.undoStack];
    if (!a.length) return;
    b.push(this.source);
    this.source = a.pop();
    this.refresh();
  }
}
export function register(files, name) {
  const changes = {};
  const script = read(files["scripts.js"]),
    project = read(files["project.js"]);
  if (!script.classes.some((c) => c.id.name === name))
    throw Error("Select a behavior declared in scripts.js.");
  let player = project.ast.body.find(
    (n) => n.declaration?.declarations?.[0]?.id.name === "player",
  )?.declaration.declarations[0].init;
  if (
    player?.callee?.name !== "data" ||
    !project.ast.body.some(
      (n) =>
        n.source?.value === "./scripts.js" &&
        n.specifiers.some(
          (s) =>
            s.type === "ImportNamespaceSpecifier" && s.local.name === "scripts",
        ),
    )
  )
    throw Error(
      "Custom registry detected. Attach this behavior manually in Code.",
    );
  if (
    player.arguments.some(
      (a) => a.callee?.name === "behavior" && a.arguments[1]?.value === name,
    )
  )
    throw Error("Already attached to the shared player.");
  const anchor = player.arguments.findLast(
    (a) => a.callee?.name === "behavior" && a.arguments[0]?.value === "hero",
  );
  if (!anchor) throw Error("No hero behavior insertion point.");
  const line = 'behavior("hero", "' + name + '")';
  changes["project.js"] = patch(project.source, [
    {
      start: anchor.end,
      end: anchor.end,
      text:
        "," + newline(project.source) + indent(project.source, anchor) + line,
    },
  ]);
  if (
    !script.ast.body.some(
      (n) =>
        n.type === "ExportNamedDeclaration" &&
        (n.declaration?.id?.name === name ||
          n.specifiers?.some((s) => s.exported.name === name)),
    )
  )
    changes["scripts.js"] =
      script.source +
      newline(script.source) +
      "export { " +
      name +
      " };" +
      newline(script.source);
  for (let code of Object.values(changes)) read(code);
  return changes;
}
