// These probes never run a potentially nonterminating loop.
import assert from "node:assert/strict";
import { read, walk } from "../blocks/model.js";
import {
  diagnose,
  validateEdit,
  removeStatement,
} from "../blocks/diagnostics.js";
import { vocabulary, compile } from "../blocks/builder.js";
import { readFileSync } from "node:fs";
const wrap = (s, extra = "") =>
  'import {ScriptNode} from "../engine/game.js";export class Probe extends ScriptNode {' +
  extra +
  " onFixedUpdate(dt){" +
  s +
  "}}";
const before = read(wrap(""));
const cases = [
  ["protected", 'this["onFixedUpdate"]=true;'],
  ["protected", 'this["on"+"FixedUpdate"]=true;'],
  ["dynamic-field", "this[dt]=0;"],
  [
    "reserved-setting",
    "",
    'static properties={tags:{type:"number",default:10}};',
  ],
  ["reserved-method", "", "x(){}"],
  ["protected", "this.canDash=true;", "canDash(){}"],
  ["builtin", "String(9);let String=1;"],
  ["builtin", "let Math=1;Math.abs(-5);"],
  ["shadow", "let price=3;if(true){let price=price;}"],
  ["same-bound", "let count=3;for(let count=0;count<count;count++){}"],
  ["shadow", "let n=3;for(let n=n;n>=0;n--){}"],
  ["shadow", "let item=[1];for(const item of item){}"],
  ["motion", "this.entity.setVelocity(this.entity.grounded,100);"],
  ["motion", 'this.entity.setVelocity(true?"fast":1,10);'],
  ["motion", 'let x=dt?"fast":1;this.entity.setVelocity(x,10);'],
  ["zero", "this.entity.setVelocity(1/(3-3),100);"],
  ["list", '"name".push(4);'],
  ["iterable", "for(const item of 42){}"],
  ["contact", "let hit=7;this.game.log(hit.entity);"],
  ["loop-write", "for(let i=0;i<3;i++){i=0;}"],
  ["loop-write", "let rounds=3;for(let i=0;i<rounds;i++){rounds+=1;}"],
  ["never-stops", "while(true){}"],
  ["never-stops", "while(true){while(true){break;}}"],
  ["limit", "for(let i=0;i<1/0;i++){}"],
  ["direction", "for(let i=0;i<3;i--){}"],
  [
    "subscription",
    'this.entity.getComponent("clock").on("timeout",()=>{},this);',
  ],
  ["dependency", 'this.entity.getComponent("AudioPlayer").play();'],
  ["dependency", 'this.scene.get("map").set(0,0,1);'],
];
for (const [id, body, extra] of cases) {
  const value = wrap(body, extra);
  assert(
    diagnose(read(value)).some((x) => x.rule === id && x.severity === 0),
    id + " " + body,
  );
  assert.throws(() => validateEdit(before, value), /Error/);
}
for (const [s, kind] of [
  ["let x=1;this.game.log(x)", "VariableDeclaration"],
  ["let x=2;if(true){let x=8;this.game.log(x)}", "VariableDeclaration"],
  [
    'let x=2;this.entity.on("ready",()=>this.game.log(x),this)',
    "VariableDeclaration",
  ],
  [
    'this.game.log("A")\nthis.enabled=true;\n(this.game.log("B"))',
    "ExpressionStatement",
  ],
  ["while(true){break;}", "BreakStatement"],
]) {
  const doc = read(wrap(s));
  let parent, child;
  walk(doc.ast, (n) => {
    if (n.type === "BlockStatement")
      for (let item of n.body)
        if (
          item.type === kind &&
          (kind !== "ExpressionStatement" ||
            item.expression.type === "AssignmentExpression")
        ) {
          parent = n;
          child = item;
        }
  });
  assert.throws(
    () => validateEdit(doc, removeStatement(doc, parent, child)),
    /Error/,
    s,
  );
}
const ok = wrap(
  "for(let i=0;i<3;i++){this.game.log(String(i),this)} while(true){break;}",
);
assert.equal(diagnose(read(ok)).length, 0);
for (const name of ["demo/scripts.js", "second/main.js"])
  assert.deepEqual(diagnose(read(readFileSync(name, "utf8"))), []);
const info = diagnose(read(wrap("let unused=42;return;this.game.log(1);")));
assert.deepEqual(
  info.map((d) => d.level),
  ["Warning", "Suggestion"],
);
const fake = read(wrap("let hit=1;"));
assert(
  !vocabulary(fake, fake.classes[0], fake.source.length - 3).some(
    (a) => a.title === "Other actor",
  ),
);
const sound = vocabulary(
  before,
  before.classes[0],
  before.source.length - 3,
).find((a) => a.title === "AudioPlayer · play");
const guarded = compile(sound, []);
assert.doesNotThrow(() => validateEdit(before, wrap(guarded)));
const run = new Function("return function(){" + guarded + "}")();
let plays = 0;
run.call({ entity: { getComponent: () => undefined } });
run.call({
  entity: {
    getComponent: () => ({
      play() {
        plays++;
      },
    }),
  },
});
assert.equal(plays, 1);
console.log(
  "PASS",
  cases.length,
  "unsafe edits, 5 deletion cases, diagnostics levels, scope, guarded audio and valid controls",
);
