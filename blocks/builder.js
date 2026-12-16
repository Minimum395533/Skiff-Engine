// Expressions compile to ordinary JS. A slot contains one complete child tree.
// Templates here are editor-owned. Names and literal values are never evaluated.
import { read, walk, slice, patch } from "./model.js";
import { hooks } from "./catalog.js";
import { engineNames as internal } from "./diagnostics.js";
export function checkName(name, field = false, cls) {
  if (
    !/^[a-zA-Z_$][\w$]*$/.test(name) ||
    ["__proto__", "constructor", "prototype"].includes(name)
  )
    throw Error("Use a name beginning with a letter, without spaces.");
  try {
    read("let " + name + ";");
  } catch {
    throw Error("Choose a different name. This one is reserved by JavaScript.");
  }
  if (
    !field &&
    [
      "String",
      "Math",
      "Boolean",
      "Number",
      "Infinity",
      "NaN",
      "undefined",
    ].includes(name)
  )
    throw Error(
      "Error · Choose a different name. " +
        name +
        " is used by generated blocks.",
    );
  if (
    field &&
    (internal.has(name) ||
      name in hooks ||
      name in Object.prototype ||
      cls?.body.body.some(
        (n) =>
          n.key?.name === name ||
          (n.key?.name === "properties" &&
            n.value?.properties?.some((p) => p.key?.name === name)),
      ))
  )
    throw Error(
      name +
        " is already a setting, method or engine member. Choose a different name.",
    );
  return name;
}
export function freshTemplate(source, doc) {
  if (!source || !/^\s*(let|const) /.test(source)) return source;
  const refs = new Set();
  walk(doc.ast, (n) => {
    if (n.type === "Identifier") refs.add(n.name);
  });
  const parsed = read(source),
    changes = [];
  for (let variable of parsed.scopes?.scopes.find((s) => s.type === "module")
    ?.variables || []) {
    let key = variable.name,
      i = 2,
      next = key;
    while (refs.has(next)) next = key + i++;
    if (next === key) continue;
    for (let n of new Set([
      ...variable.identifiers,
      ...variable.references.map((r) => r.identifier),
    ]))
      changes.push({ start: n.start, end: n.end, text: next });
  }
  return patch(source, changes);
}
export function symbols(doc, cls, pos) {
  let vars = new Map(),
    methods = [],
    settings = [],
    loop = false;
  const scopes = (doc.scopes?.scopes || [])
    .filter((s) => s.block.start <= pos && s.block.end > pos)
    .reverse();
  const seen = new Set();
  for (let scope of scopes) {
    if (
      scope.type === "module" ||
      scope.type === "global" ||
      scope.type === "class"
    )
      continue;
    for (let v of scope.variables) {
      if (seen.has(v.name)) continue;
      seen.add(v.name);
      let d = v.defs[0];
      if (
        !d ||
        d.name.start >= pos ||
        (d.node.type === "VariableDeclarator" && d.node.end > pos)
      )
        continue;
      vars.set(v.name, {
        title: "Local · " + v.name,
        writable: d.kind !== "const" && scope.type !== "for",
      });
    }
  }
  for (let n of cls.body.body) {
    if (
      n.type === "MethodDefinition" &&
      !n.static &&
      n.kind === "method" &&
      n.key.name &&
      !(n.key.name in hooks)
    )
      methods.push(n);
    if (n.key?.name === "properties")
      for (let a of n.value?.properties || [])
        if (a.key?.name) settings.push(a.key.name);
  }
  let boundary = 0;
  walk(cls, (n) => {
    if (n.start <= pos && n.end > pos) {
      if (/Function/.test(n.type)) {
        loop = false;
        boundary = n.start;
      }
      if (n.start >= boundary && /^(For|While|DoWhile)/.test(n.type))
        loop = true;
    }
    if (n.type !== "AssignmentExpression" && n.type !== "UpdateExpression")
      return;
    let s = slice(doc.source, n.left || n.argument);
    let m = s.match(/^this\.(?:(entity|scene|game)\.vars\.)?([\w$]+)$/);
    if (m && (m[1] || (!internal.has(m[2]) && !settings.includes(m[2]))))
      vars.set(s, {
        title:
          ({ game: "Session", scene: "Scene", entity: "Actor" }[m[1]] ||
            "Behavior") +
          " · " +
          m[2],
        writable: true,
      });
  });
  return { vars, methods, settings, loop };
}
// Receiver, method, parameter labels and whether it returns a usable value.
const api = {
  "this.entity":
    "setVelocity(x,y) addVelocity(x,y) applyImpulse(x,y) applyForce(x,y) setPosition(x,y) toLocal(point)* toWorld(point)* getComponent(name)* setPersistent(key) addChild(child)* destroy() reparent(parent) emit(event,payload) walk()* edit(name,value)",
  "this.game":
    "findById(id)* findByTag(tag)* instantiate(prefab,overrides)* create(type,name,props)* switchScene(scene) load(scene)* unload(scene) pause() resume() log(message)",
  "this.scene": "get(id)*",
  "this.physics":
    "overlapPoint(point,filter)* overlapRect(rect,filter)* raycast(origin,direction,distance,filter)* raycastAll(origin,direction,distance,filter)* sweepRect(rect,delta,filter)*",
  "this.game.assets": "get(asset)* status(asset)* release(asset)",
  "this.game.inputs.main":
    "bind(action,bindings) reset() save()* load(profile)",
  this: "lock(name)* unlock(name)*",
  Timer: "start(seconds) stop() reset()",
  AnimatedSprite2D:
    "setState(state) play(clip) pause() resume() stop() seek(seconds) seekFrame(index)",
  Camera2D: "toScreen(point)* fromScreen(point)*",
  PathFollower2D:
    "follow(path) start(index) pause() resume() stop() reverse() seek(distance) seekProgress(fraction)",
  AudioPlayer: "play() pause() resume() stop()",
  Tilemap2D:
    "cell(point)* point(column,row)* get(column,row)* set(column,row,id)",
  Raycast2D: "cast()*",
};
export function vocabulary(doc, cls, pos, manifest = {}) {
  const { vars, methods, settings, loop } = symbols(doc, cls, pos);
  const all = [];
  function add(
    group,
    title,
    pattern,
    slots = [],
    kind = "value",
    write = false,
  ) {
    all.push({ group, title, pattern, slots, kind, write });
  }
  const action = (title, s, ...inputs) =>
    add("Control", title, s, inputs, "statement");
  action("Log value", "this.game.log(String(@), this);", "message");
  action("Set variable", "@ = @;", "target", "value");
  action("Change by", "@ += @;", "target", "amount");
  action("Create local", "let @ = @;", "name", "value");
  action("If", "if (@) {\n}", "condition");
  action("If / else", "if (@) {\n} else {\n}", "condition");
  action("Return", "return;");
  action("Return value", "return @;", "result");
  action(
    "Count down",
    "for (let @ = @; $index >= @; $index--) {\n}",
    "index",
    "first",
    "last",
  );
  action(
    "Repeat",
    "for (let @ = 0; $index < @; $index++) {\n}",
    "index",
    "count",
  );
  action("For each", "for (const @ of @) {\n}", "name", "list");
  action("While", "while (@) {\n  break;\n}", "condition");
  action("Do until", "do {\n  break;\n} while (!(@));", "condition");
  if (loop) {
    action("Break", "break;");
    action("Continue", "continue;");
  }
  action("Listen", "@.on(@, (data, sender) => {\n}, this);", "source", "event");
  action(
    "Listen with handle",
    "this.@ = @.on(@, (data, sender) => {\n}, this);",
    "handle",
    "source",
    "event",
  );
  action("Unsubscribe", "this.@();", "handle");
  action("Defer changes", "this.game.defer(() => {\n});");
  action("Append to list", "@.push(@);", "list", "value");
  action("Remove list item", "@.splice(@, 1);", "list", "position");
  for (let [s, v] of vars)
    add("Variables", v.title, s, [], "value", v.writable);
  for (let name of settings)
    add("Settings", "Setting · " + name, "this." + name);
  for (let [label, path] of Object.entries({
    Behavior: "this",
    Actor: "this.entity",
    Scene: "this.scene",
    Session: "this.game",
    "Actor variables": "this.entity.vars",
    "Scene variables": "this.scene.vars",
    "Session variables": "this.game.vars",
    Time: "this.game.time",
    "Fixed delta": "this.game.dt",
    Pointer: "this.game.inputs.main.pointer",
    "Movement locked": 'this.entity.locks.has("movement")',
    Facing: "this.entity.vars.facing",
    "Other actor": "hit.entity",
    "Other collider": "hit.other",
    "Contact kind": "hit.type",
    "Contact normal": "hit.normal",
    "Own collider": "hit.self",
  })) {
    if (path.startsWith("hit.")) {
      const method = cls.body.body.find((n) => n.start <= pos && n.end > pos);
      const param = method?.value?.params?.[0];
      if (
        ![
          "onLand",
          "onCollisionEnter",
          "onCollisionStay",
          "onCollisionExit",
        ].includes(method?.key?.name) ||
        param?.name !== "hit" ||
        doc.scopes?.scopes
          .filter((s) => s.block.start <= pos && s.block.end > pos)
          .reverse()
          .find((s) => s.set.has("hit"))
          ?.set.get("hit")?.identifiers[0] !== param
      )
        continue;
    }
    add("Game", label, path, [], "value", label === "Facing");
  }
  for (let key of "vx vy ax ay x y rotation gravityScale physicsEnabled grounded touchingCeiling touchingWallLeft touchingWallRight world children id tags dead active".split(
    " ",
  ))
    add(
      "Actor",
      "Actor · " + key,
      "this.entity." + key,
      [],
      "value",
      "vx vy ax ay x y rotation gravityScale physicsEnabled"
        .split(" ")
        .includes(key),
    );
  for (let key of manifest.children || [])
    add(
      "Components",
      "Child · " + key,
      "this.entity.getComponent(" +
        JSON.stringify(key)
          .replaceAll("@", "\\u0040")
          .replaceAll("$", "\\u0024") +
        ")",
    );
  for (let key of [
    ...(manifest.buttons || []),
    ...(manifest.vectors || []),
    ...(manifest.axes || []),
  ])
    add(
      "Input",
      "Action · " + key,
      "this.input[" +
        JSON.stringify(key)
          .replaceAll("@", "\\u0040")
          .replaceAll("$", "\\u0024") +
        "]",
    );
  add("Input", "Read action", "this.input[@]", ["action"]);
  for (let k of "pressed held released duration normalized magnitude x y vx vy flipX state name entity vars type normal collider length dead grounded".split(
    " ",
  ))
    add(
      "Read",
      "Read · " + k,
      "(@)." + k,
      ["from"],
      "value",
      ["flipX", "vx", "vy", "x", "y"].includes(k),
    );
  for (let k of [
    "+",
    "-",
    "*",
    "/",
    "%",
    "===",
    "!==",
    "<",
    "<=",
    ">",
    ">=",
    "&&",
    "||",
    "??",
  ])
    add(
      "Operators",
      { "&&": "And", "||": "Or / fallback", "??": "If missing" }[k] || k,
      "(@ " + k + " @)",
      ["left", "right"],
    );
  for (let k of [
    "abs",
    "sign",
    "floor",
    "ceil",
    "round",
    "sqrt",
    "min",
    "max",
    "hypot",
  ])
    add(
      "Math",
      k,
      "Math." +
        k +
        "(" +
        (["min", "max", "hypot"].includes(k) ? "@, @" : "@") +
        ")",
      ["min", "max", "hypot"].includes(k) ? ["first", "second"] : ["number"],
    );
  for (let [title, s, ...slots] of [
    ["Not", "!(@)", "condition"],
    ["Negative", "-(@)", "number"],
    ["Choose", "(@ ? @ : @)", "condition", "yes", "no"],
    ["Vector", "({ x: @, y: @ })", "x", "y"],
    ["Has tag", "(@).tags.includes(@)", "actor", "tag"],
    ["Has component", "Boolean((@).getComponent(@))", "actor", "component"],
    ["Component", "(@).getComponent(@)", "actor", "component"],
    ["Field", "(@)[@]", "object", "key"],
    ["Include field", "({ ...@, [@]: @ })", "record", "key", "value"],
    ["Rectangle", "({ x: @, y: @, w: @, h: @ })", "x", "y", "width", "height"],
    ["Empty record", "({})"],
    ["Empty list", "[]"],
    ["List item", "[@]", "value"],
    ["Contains", "(@).includes(@)", "list", "value"],
    [
      "Filter",
      "({ exclude: @, triggers: @, oneWay: @, mask: @ })",
      "excluded IDs",
      "triggers",
      "one way",
      "mask",
    ],
  ])
    add("Values", title, s, slots, "value", title === "Field");
  for (let [receiver, entries] of Object.entries(api)) {
    const owner = receiver.startsWith("this")
      ? receiver
      : 'this.entity.getComponent("' + receiver + '")';
    for (let entry of entries.split(" ")) {
      let [, key, args, result] = entry.match(/^(\w+)\((.*?)\)(\*?)$/);
      let slots = args ? args.split(",") : [];
      const call =
        owner + "." + key + "(" + slots.map(() => "@").join(", ") + ")";
      const guard = !result && !receiver.startsWith("this");
      add(
        "API · " + receiver,
        receiver.replace(/^this\./, "") + " · " + key,
        guard ? "if (" + owner + ") {\n  " + call + ";\n}" : call,
        slots,
        result ? "both" : guard ? "statement" : "command",
      );
    }
  }
  for (let method of methods.filter(
    (m) =>
      m.value.params.every((p) => p.type === "Identifier") &&
      !m.computed &&
      !m.value.async &&
      !m.value.generator,
  ))
    add(
      "My blocks",
      "Call · " + method.key.name,
      "this." +
        method.key.name +
        "(" +
        method.value.params.map(() => "@").join(", ") +
        ")",
      method.value.params.map((p) => p.name || "argument"),
      "both",
    );
  return all;
}
export function compile(item, values) {
  if (!item || values.length !== item.slots.length || values.some((v) => !v))
    throw Error("Complete all inputs first.");
  let i = 0;
  return item.pattern.replace(/@|\$index/g, (s) =>
    s === "$index" ? values[0] : values[i++],
  );
}
