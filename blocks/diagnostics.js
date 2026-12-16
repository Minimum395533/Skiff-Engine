// Static checks only. Never execute user modules or consult live game objects.
import { read, walk, slice } from "./model.js";
import { hooks } from "./catalog.js";

export const engineNames = new Set(
  "this super arguments eval constructor prototype __proto__ entity game scene input physics enabled live active dead vars id type name call edit properties parent children script scope locks priority notify init on emit start stop reset tick walk getComponent addChild reparent destroy lock unlock world setPosition toWorld toLocal setVelocity addVelocity applyForce applyImpulse setPersistent attach validate schema root authored key x y sx sy rotation tags opacity isShape rootScene definition placement define clearContacts cast".split(
    " ",
  ),
);
const globals = new Set([
  "Math",
  "String",
  "Number",
  "Boolean",
  "Infinity",
  "NaN",
  "undefined",
]);
const key = (n) => (n?.computed ? n.property?.value : n?.property?.name);
const inRange = (a, b) => b && a.start >= b.start && a.end <= b.end;
const functions = /Function/;
const levels = ["Error", "Warning", "Suggestion"];
export function diagnose(doc) {
  const issues = [];
  const report = (n, rule, message, severity = 0) =>
    issues.push({
      rule,
      message,
      severity,
      level: levels[severity],
      start: n.start,
      line: n.loc.start.line,
    });
  const source = (n) => (n ? slice(doc.source, n) : "");
  const bindings = new Map();
  for (const s of doc.scopes?.scopes || [])
    for (const v of s.variables) {
      for (const id of v.identifiers) bindings.set(id, v);
      for (const r of v.references) bindings.set(r.identifier, v);
    }
  const calc = {
    "+": (a, b) => a + b,
    "-": (a, b) => a - b,
    "*": (a, b) => a * b,
    "/": (a, b) => a / b,
    "%": (a, b) => a % b,
    "**": (a, b) => a ** b,
  };
  for (const cls of doc.classes) {
    const members = cls.body.body;
    const methods = new Set(
      members
        .filter((m) => m.type === "MethodDefinition")
        .map((m) => m.key.name),
    );
    const settings = new Map();
    const properties = members.find(
      (m) => m.static && m.key.name === "properties",
    );
    for (const p of properties?.value?.properties || []) {
      const name = p.key?.name ?? p.key?.value;
      if (!name) continue;
      const value = p.value;
      const type = value.properties?.find((t) => t.key?.name === "type")?.value
        ?.value;
      settings.set(
        name,
        type === "integer"
          ? "number"
          : type || { num: "number", str: "string" }[value.callee?.name],
      );
      if (
        engineNames.has(name) ||
        name in hooks ||
        methods.has(name) ||
        name in Object.prototype
      )
        report(
          p,
          "reserved-setting",
          name +
            " is already used by the engine or a method. Rename this setting.",
        );
    }
    function known(n, depth = 0) {
      if (!n || depth > 12) return {};
      const sub = (x) => known(x, depth + 1);
      if (n.type === "Literal") return { type: typeof n.value, value: n.value };
      if (n.type === "ArrayExpression") return { type: "array" };
      if (n.type === "ObjectExpression") return { type: "object" };
      if (n.type === "Identifier") {
        if (["NaN", "Infinity"].includes(n.name))
          return { type: "number", value: Number(n.name) };
        const v = bindings.get(n),
          d = v?.defs[0]?.node;
        if (
          d?.type === "VariableDeclarator" &&
          d.id.type === "Identifier" &&
          d.init &&
          d.end <= n.start &&
          !v.references.some((r) => r.isWrite() && !r.init)
        )
          return sub(d.init);
      }
      if (n.type === "MemberExpression") {
        const k = key(n);
        if (n.object.type === "ThisExpression")
          return { type: settings.get(k) };
        if (
          ["pressed", "released", "held"].includes(k) &&
          source(n).startsWith("this.input")
        )
          return { type: "boolean" };
        if (source(n.object) === "this.entity") {
          if (
            [
              "grounded",
              "touchingWallLeft",
              "touchingWallRight",
              "touchingCeiling",
              "enabled",
              "active",
              "dead",
              "physicsEnabled",
            ].includes(k)
          )
            return { type: "boolean" };
          if (
            [
              "vx",
              "vy",
              "ax",
              "ay",
              "x",
              "y",
              "rotation",
              "mass",
              "gravityScale",
            ].includes(k)
          )
            return { type: "number" };
          if (["tags", "children"].includes(k)) return { type: "array" };
        }
      }
      if (n.type === "ConditionalExpression" && sub(n.test).value !== undefined)
        return sub(sub(n.test).value ? n.consequent : n.alternate);
      if (n.type === "UnaryExpression") {
        const a = sub(n.argument);
        if (n.operator === "!")
          return {
            type: "boolean",
            value: a.value !== undefined ? !a.value : undefined,
          };
        if (["+", "-"].includes(n.operator) && typeof a.value === "number")
          return {
            type: "number",
            value: n.operator === "-" ? -a.value : a.value,
          };
      }
      if (n.type === "BinaryExpression") {
        const a = sub(n.left),
          b = sub(n.right);
        if (
          [
            "===",
            "!==",
            "==",
            "!=",
            ">",
            ">=",
            "<",
            "<=",
            "instanceof",
            "in",
          ].includes(n.operator)
        )
          return { type: "boolean" };
        if (n.operator === "+" && (a.type === "string" || b.type === "string"))
          return {
            type: "string",
            value:
              typeof a.value === "string" &&
              typeof b.value === "string" &&
              a.value.length + b.value.length < 512
                ? a.value + b.value
                : undefined,
          };
        if (
          Object.hasOwn(calc, n.operator) &&
          a.type === "number" &&
          b.type === "number" &&
          a.value !== undefined &&
          b.value !== undefined
        )
          return { type: "number", value: calc[n.operator](a.value, b.value) };
      }
      if (n.type === "CallExpression" && source(n.callee) === "Boolean")
        return { type: "boolean" };
      if (n.type === "CallExpression" && source(n.callee) === "String")
        return { type: "string" };
      return {};
    }
    function invalidNumber(n, depth = 0) {
      if (depth > 10) return false;
      if (n?.type === "Identifier") {
        const v = bindings.get(n),
          d = v?.defs[0]?.node;
        if (
          d?.type === "VariableDeclarator" &&
          d.init &&
          d.end <= n.start &&
          !v.references.some((r) => r.isWrite() && !r.init)
        )
          return invalidNumber(d.init, depth + 1);
      }

      if (n?.type === "ConditionalExpression")
        return invalidNumber(n.consequent) || invalidNumber(n.alternate);
      if (n?.type === "LogicalExpression")
        return invalidNumber(n.left) || invalidNumber(n.right);
      const a = known(n);
      return (
        (a.type && a.type !== "number") ||
        (a.type === "number" &&
          a.value !== undefined &&
          !Number.isFinite(a.value))
      );
    }
    for (const scope of doc.scopes?.scopes || []) {
      if (!inRange(scope.block, cls)) continue;
      for (const v of scope.variables) {
        const d = v.defs[0];
        if (!d || !["Variable", "Parameter"].includes(d.type)) continue;
        if (globals.has(v.name))
          report(
            d.name,
            "builtin",
            v.name +
              " is used by generated blocks. Choose a different local name.",
          );
        for (
          let parent = scope.upper;
          parent && inRange(parent.block, cls);
          parent = parent.upper
        ) {
          if (parent.set.has(v.name)) {
            report(
              d.name,
              "shadow",
              v.name +
                " already exists in an outer scope. Choose a distinct name to keep both values accessible.",
            );
            break;
          }
        }
        if (
          d.type === "Variable" &&
          d.kind !== "var" &&
          v.references.some(
            (r) => r.isRead() && r.identifier.start < d.node.end,
          )
        )
          report(
            d.name,
            "early-read",
            v.name +
              " is read before initialization. Move the declaration or use a different name.",
          );
      }
    }
    for (const method of members) {
      if (method.type !== "MethodDefinition") continue;
      const hook = method.key.name,
        body = method.value.body;
      if (method.kind === "method" && !method.static && engineNames.has(hook))
        report(
          method,
          "reserved-method",
          hook + " belongs to the engine. Rename this helper.",
        );
      const contact = [
        "onCollisionEnter",
        "onCollisionStay",
        "onCollisionExit",
        "onLand",
      ].includes(hook);
      const parent = new Map();
      walk(body, (n) => {
        for (const value of Object.values(n))
          for (const child of Array.isArray(value) ? value : [value])
            if (child?.type && typeof child.type === "string")
              parent.set(child, n);
      });
      function nested(n) {
        for (let p = parent.get(n); p; p = parent.get(p))
          if (functions.test(p.type)) return true;
        return false;
      }
      walk(body, (n) => {
        if (n.type === "BlockStatement") {
          const i = n.body.findIndex((x) =>
            [
              "ReturnStatement",
              "ContinueStatement",
              "BreakStatement",
              "ThrowStatement",
            ].includes(x.type),
          );
          if (i >= 0 && i + 1 < n.body.length)
            report(
              n.body[i + 1],
              "unreachable",
              "This stack exits before this block. Move it above the exit.",
              1,
            );
        }
        if (
          n.type === "MemberExpression" &&
          n.object.name === "hit" &&
          ["entity", "other", "self", "normal", "type"].includes(key(n)) &&
          (!contact ||
            bindings.get(n.object)?.identifiers[0] !== method.value.params[0])
        )
          report(
            n,
            "contact",
            "Use contact details inside a landing or collision event with its event input.",
          );
        if (
          n.type === "AssignmentExpression" ||
          n.type === "UpdateExpression"
        ) {
          const dest = n.left || n.argument;
          const k = key(dest) ?? known(dest.property).value;
          if (dest.object?.type === "ThisExpression") {
            if (typeof k === "string" && (nameReserved(k) || methods.has(k)))
              report(
                n,
                "protected",
                "Writing " +
                  k +
                  " would overwrite an engine member or helper. Use a new behavior variable.",
              );
            else if (dest.computed && k === undefined)
              report(
                n,
                "dynamic-field",
                "Choose a fixed behavior field or store dynamic keys in actor variables.",
              );
          }
          if (
            source(dest.object) === "this.entity" &&
            ["vx", "vy", "ax", "ay", "x", "y", "gravityScale"].includes(k) &&
            invalidNumber(n.right)
          )
            report(
              n,
              "numeric-field",
              k + " needs a finite number. Check both branches and divisors.",
            );
        }
        if (
          n.type === "BinaryExpression" &&
          ["/", "%"].includes(n.operator) &&
          known(n.right).value === 0
        )
          report(
            n,
            "zero",
            "The divisor is zero. Use a nonzero value or check it first.",
          );
        if (n.type === "CallExpression") {
          const call = n.callee,
            receiver = call.object,
            k = key(call),
            owner = source(receiver);
          if (
            [
              "setVelocity",
              "addVelocity",
              "applyImpulse",
              "applyForce",
              "setPosition",
            ].includes(k) &&
            owner === "this.entity" &&
            (n.arguments.length !== 2 || n.arguments.some(invalidNumber))
          )
            report(
              n,
              "motion",
              "Use two finite numbers for " +
                k +
                ". Check variables, nested choices and math.",
            );
          if (
            ["push", "splice"].includes(k) &&
            known(receiver).type &&
            known(receiver).type !== "array"
          )
            report(
              n,
              "list",
              "This block needs a list. Choose an array or create an empty list first.",
            );
          if (
            k === "on" &&
            ["onUpdate", "onFixedUpdate", "onCollisionStay"].includes(hook) &&
            !nested(n)
          )
            report(
              n,
              "subscription",
              "This adds a listener on every update. Register once in When created and keep the owner.",
            );
          if (k === "switchScene" && hook === "onLand")
            report(
              n,
              "reentry",
              "A room change can trigger another landing. Check the destination before switching.",
              1,
            );
          if (
            receiver?.type === "CallExpression" &&
            ["getComponent", "get"].includes(key(receiver.callee)) &&
            ["AudioPlayer", "map"].includes(receiver.arguments[0]?.value)
          ) {
            const id = receiver.arguments[0].value;
            let guarded = n.optional || call.optional;
            for (let a = n; parent.has(a); a = parent.get(a)) {
              const p = parent.get(a);
              if (
                p.type === "IfStatement" &&
                p.consequent === a &&
                source(p.test) === owner
              )
                guarded = true;
            }
            if (!guarded)
              report(
                n,
                "dependency",
                "Check that " +
                  id +
                  " exists before using it. Use the guarded palette block or put the call inside an If check.",
              );
            else
              report(
                n,
                "guarded",
                "Verify " +
                  id +
                  " is present. This action skips missing resources.",
                2,
              );
          }
        }
        if (n.type === "ForOfStatement") {
          const t = known(n.right).type;
          if (t && !["array", "string"].includes(t))
            report(
              n,
              "iterable",
              "For each needs a list or text. Choose a collection.",
            );
        }
        if (n.type === "ForStatement") {
          const id = n.init?.declarations?.[0]?.id;
          if (
            id?.type === "Identifier" &&
            n.test?.type === "BinaryExpression"
          ) {
            const limit = n.test.right;
            if (
              invalidNumber(limit) ||
              invalidNumber(n.init.declarations[0].init) ||
              [limit, n.init.declarations[0].init].some(
                (x) => Math.abs(known(x).value) > Number.MAX_SAFE_INTEGER,
              )
            )
              report(n, "limit", "Loop limits must be finite numbers.");
            const tracked = new Set();
            walk(n.test, (x) => {
              if (x.type === "Identifier" && bindings.has(x))
                tracked.add(bindings.get(x));
            });
            for (const variable of tracked)
              if (
                variable.references.some(
                  (r) => r.isWrite() && inRange(r.identifier, n.body),
                )
              )
                report(
                  n,
                  "loop-write",
                  "Changing " +
                    variable.name +
                    " inside this loop may prevent it from ending. Use a separate variable or a fixed bound.",
                );
            if (
              source(n.test.left) === source(limit) &&
              ["<", ">"].includes(n.test.operator)
            )
              report(
                n,
                "same-bound",
                "The counter and bound are the same. Rename the counter.",
              );
            if (
              n.update?.type === "UpdateExpression" &&
              n.update.argument.name === id.name &&
              n.test.left.name === id.name &&
              ((n.update.operator === "++" &&
                [">", ">="].includes(n.test.operator)) ||
                (n.update.operator === "--" &&
                  ["<", "<="].includes(n.test.operator)))
            )
              report(
                n,
                "direction",
                "The counter moves away from its stopping point. Reverse its direction.",
              );
          }
        }
        if (
          ["WhileStatement", "DoWhileStatement", "ForStatement"].includes(
            n.type,
          )
        ) {
          let escape = false;
          walk(n.body, (x) => {
            if (functions.test(x.type)) return false;
            if (["ReturnStatement", "ThrowStatement"].includes(x.type))
              escape = true;
            if (x.type === "BreakStatement") {
              let a = parent.get(x);
              while (a && !/^(For|While|DoWhile|Switch)/.test(a.type))
                a = parent.get(a);
              if (a === n) escape = true;
            }
          });
          if (!escape && (!n.test || known(n.test).value))
            report(
              n,
              "never-stops",
              "This loop has no stopping point. Keep a break or use a condition that can become false.",
            );
          else if (!escape && n.type !== "ForStatement")
            report(
              n,
              "loop-review",
              "Check that this loop changes its condition before the next pass.",
              1,
            );
        }
        if (
          n.type === "VariableDeclarator" &&
          n.id.type === "Identifier" &&
          bindings.get(n.id)?.references.every((r) => !r.isRead())
        )
          report(
            n,
            "unused",
            "This local is never read. Check whether the next block should use it.",
            2,
          );
        if (n.type === "EmptyStatement")
          report(n, "empty", "Remove the unused empty statement.", 2);
      });
    }
  }
  return issues.sort((a, b) => a.severity - b.severity || a.start - b.start);
}
function nameReserved(name) {
  return engineNames.has(name) || name in hooks || name in Object.prototype;
}
export function validateEdit(doc, next) {
  const after = read(next),
    prior = diagnose(doc).filter((d) => !d.severity);
  // Reject edits that leave a formerly bound name unresolved, even in a closure.
  const unresolved = (doc) =>
    doc.scopes?.globalScope?.through.map((r) => r.identifier.name) || [];
  const beforeMissing = unresolved(doc);
  for (const name of unresolved(after)) {
    const i = beforeMissing.indexOf(name);
    if (i !== -1) beforeMissing.splice(i, 1);
    else if (
      doc.scopes?.scopes.some((s) =>
        s.variables.some((v) => v.name === name),
      ) ||
      name === "hit"
    )
      throw Error(
        "Error · " +
          name +
          " is outside its scope. Keep its definition or move the dependent block.",
      );
  }
  for (const d of diagnose(after)) {
    if (d.severity) continue;
    const i = prior.findIndex(
      (p) => p.rule === d.rule && p.message === d.message,
    );
    if (i < 0) throw Error("Error · Line " + d.line + " · " + d.message);
    prior.splice(i, 1);
  }
  return after;
}
export function removeStatement(doc, body, n) {
  const source = doc.source;
  if (!doc.scopes)
    throw Error("Cannot verify variable uses. Review this deletion in Code.");
  for (const s of doc.scopes.scopes)
    for (const v of s.variables) {
      if (
        v.identifiers.some((id) => inRange(id, n)) &&
        v.references.some((r) => !inRange(r.identifier, n))
      )
        throw Error(
          "Error · " + v.name + " is still used. Replace its references first.",
        );
    }
  const next = source.slice(0, n.start) + source.slice(n.end);
  const after = read(next);
  let found = false;
  const rest = body.body.filter((x) => x !== n);
  walk(after.ast, (b) => {
    if (
      b.type === "BlockStatement" &&
      b.start === body.start &&
      b.body.length === rest.length &&
      rest.every((x, i) => slice(source, x) === slice(next, b.body[i]))
    )
      found = true;
  });
  if (!found)
    throw Error(
      "Error · Deleting this block would join neighboring statements. Add a semicolon in Code first.",
    );
  return next;
}
