import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  encode,
  decodeText,
  pack,
  unpack,
  locate,
  inspect,
  same,
  pathName,
} from "../blocks/archive.js";
import { metadata, starter } from "../blocks/project.js";
import { player } from "../blocks/player.js";
import { zipSync } from "../blocks/vendor/zip.mjs";

globalThis.fetch = async (path) => new Response(readFileSync(path.slice(3)));
for (let kind of ["blank", "demo", "second"]) {
  const files = await starter(kind, "Café 🌙");
  files.set("icons/empty.png", new Uint8Array());
  files.set(
    "extras/scripts.js",
    encode('\ufeff// 保留\r\nthrow Error("never on open");\r\n'),
  );
  files.set(
    "extras/binary",
    Uint8Array.from({ length: 6000 }, (_, i) => i % 256),
  );
  let restored = locate(
    unpack(
      pack(new Map([...files].map(([k, v]) => ["Renamed folder/" + k, v]))),
    ),
  );
  assert.equal(inspect(restored).title, "Café 🌙");
  for (let [k, v] of files) assert(same(v, restored.get(k)));
  const html = player(restored),
    web = player(restored, false);
  assert(html.includes("data:text/javascript;base64,"));
  assert(!html.includes("never on open"));
  assert(
    web.has("index.html") &&
      !web.has("extras/binary") &&
      !web.has("project.json"),
  );
  assert.throws(() => locate(web), /playable/);
  console.log(
    "PASS " +
      kind +
      " · ZIP byte round trip, outer folder, source graph, both exports",
  );
}
for (let name of [
  "../x",
  "x/../../a",
  "/root.js",
  "d:/dir",
  "a\\b",
  "a//b",
  "x./f",
  "a\0b",
  "AUX",
  "__proto__/a",
])
  assert.throws(() => pathName(name));
assert.throws(() => unpack(zipSync({ "../oops": encode("x") })));
assert.throws(
  () => unpack(zipSync({ "A.txt": encode("x"), "a.txt": encode("x") })),
  /Duplicate/,
);
assert.throws(
  () => unpack(zipSync({ assets: encode("x"), "assets/x": encode("x") })),
  /conflict/,
);
assert.throws(() =>
  locate(
    new Map([
      ["a/project.json", 1],
      ["b/project.json", 2],
    ]),
  ),
);
const raw = zipSync({ x: encode("payload") }, { level: 0 });
assert.throws(() => unpack(raw.slice(0, -1)));
raw[31] ^= 1;
assert.throws(() => unpack(raw), /Corrupt/);
const altered = zipSync({ x: encode("x") });
const v = new DataView(altered.buffer);
const offset = v.getUint32(altered.length - 6, true);
v.setUint32(offset + 38, 0xa0000000, true);
assert.throws(() => unpack(altered), /link/);
v.setUint32(offset + 38, 0, true);
v.setUint32(offset + 24, 0x7fffffff, true);
assert.throws(() => unpack(altered), /limit/);
console.log(
  "PASS unsafe names, directory collisions, multiple roots, truncation, corruption, symlinks and expansion limits",
);
const data = new Map([
  ["project.json", metadata("</title><script>bad", "main.js")],
  [
    "main.js",
    encode(
      'throw Error("never"); game.assets.load("sprite","assets/pilot.png")',
    ),
  ],
]);
assert.throws(() => player(data), /Missing asset/);
data.set("assets/pilot.png", new Uint8Array([0, 1, 255]));
assert(!player(data).includes("</title><script>bad"));
assert(
  same(
    player(data, false).get("assets/pilot.png"),
    data.get("assets/pilot.png"),
  ),
);
data.set("main.js", encode("import './missing.js'"));
assert.throws(() => player(data), /Missing module/);
data.set("main.js", encode("import 'https://example.invalid/e.js'"));
assert.throws(() => player(data), /Unresolved/);
data.set("main.js", encode("if ("));
assert.throws(() => player(data), /main.js/);
assert.equal(decodeText(unpack(pack(data)).get("main.js")), "if (");
console.log(
  "PASS unresolved imports, asset dependency, title escaping, draft fidelity",
);
