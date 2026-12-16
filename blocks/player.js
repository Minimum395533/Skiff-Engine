import { read, walk, patch } from "./model.js";
import { inspect, pathName, encode, decodeText } from "./archive.js";

const mime = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  json: "application/json",
  svg: "image/svg+xml",
  m4a: "audio/mp4",
  js: "text/javascript",
  mjs: "text/javascript",
};
function uri(path, bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return (
    "data:" +
    (mime[path.split(".").at(-1).toLowerCase()] || "application/octet-stream") +
    ";base64," +
    btoa(s)
  );
}
function relative(from, spec) {
  const pieces = from.split("/");
  pieces.pop();
  if (!spec || spec.startsWith("/") || /[\\?#:]/.test(spec))
    throw Error("Use a local relative path · " + spec);
  for (let s of spec.split("/")) {
    if (s === ".") continue;
    if (s === "..") {
      if (!pieces.length) throw Error("Outside project · " + spec);
      pieces.pop();
    } else pieces.push(decodeURIComponent(s));
  }
  return pathName(pieces.join("/"));
}
const json = (x) => JSON.stringify(x).replaceAll("<", "\\u003c");
const url = (path) => "./" + path.split("/").map(encodeURIComponent).join("/");
// The export graph comes from syntax only. No project module runs in the editor.
export function player(files, inline = true) {
  const m = inspect(files);
  if (m.formatVersion !== 1) throw Error("Unsupported format version.");
  const out = new Map(),
    imports = Object.create(null),
    seen = new Set();
  function visit(path) {
    if (seen.has(path)) return;
    seen.add(path);
    let bytes = files.get(path);
    if (!bytes) throw Error("Missing module · " + path);
    if (!/\.m?js$/i.test(path)) throw Error("Expected a JS module · " + path);
    let source = decodeText(bytes),
      doc;
    try {
      doc = read(source);
    } catch (e) {
      throw Error(path + " · " + e.message);
    }
    const changes = [];
    walk(doc.ast, (n) => {
      if (
        n.type === "ImportExpression" &&
        n.source.type !== "Literal" &&
        path !== "engine/media.js"
      )
        throw Error(path + " · Dynamic imports need a literal path.");
      if (n.type === "MetaProperty" && inline)
        throw Error(path + " · import.meta requires a web build.");
      if (
        [
          "ImportDeclaration",
          "ExportNamedDeclaration",
          "ExportAllDeclaration",
          "ImportExpression",
        ].includes(n.type) &&
        n.source?.type === "Literal"
      ) {
        const spec = n.source.value;
        if (typeof spec !== "string" || !spec.startsWith("."))
          throw Error("Unresolved import · " + spec);
        const child = relative(path, spec);
        visit(child);
        changes.push({ ...n.source, text: json("project/" + child) });
      }
      if (
        n.type === "CallExpression" &&
        n.callee.property?.name === "load" &&
        (n.callee.object?.property?.name === "assets" ||
          n.callee.object?.name === "assets")
      ) {
        const arg = n.arguments[1];
        if (
          typeof arg?.value !== "string" ||
          n.arguments[2]?.value === "script"
        )
          throw Error(
            path + " · Use a literal local image, audio or JSON asset path.",
          );
        const asset = relative("", arg.value),
          data = files.get(asset);
        if (!data) throw Error("Missing asset · " + asset);
        if (!inline) out.set(asset, data);
        changes.push({
          ...arg,
          text: json(inline ? uri(asset, data) : url(asset)),
        });
      }
    });
    const data = encode(patch(source, changes));
    if (!inline) out.set(path, data);
    imports["project/" + path] = inline ? uri(path, data) : url(path);
  }
  visit(m.entry);
  const title = m.title
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="game-build" content="1"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
 <style>body{margin:0;background:#111725;display:grid;place-items:center;min-height:100dvh;color:#eee;font:16px system-ui}canvas{max-width:100%;max-height:94vh;outline:0}pre{white-space:pre-wrap;overflow-wrap:anywhere;color:#ffbc94;max-width:90vw}pre:empty,output:empty{display:none}</style>
 <script type="importmap">${json({ imports })}</script></head><body><canvas tabindex="0" autofocus></canvas><output></output><pre></pre>
 <script type="module">const show=e=>document.querySelector("pre").textContent=String(e);window.addEventListener("error",e=>show(e.message));window.addEventListener("unhandledrejection",e=>show(e.reason));import(${json("project/" + m.entry)}).catch(show)</script></body></html>`;
  if (inline) return html;
  if (out.has("index.html")) throw Error("Asset conflicts with index.html");
  out.set("index.html", encode(html));
  return out;
}
export function sandbox(html) {
  return html
    .replace(" autofocus", "")
    .replace(
      "<head>",
      `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src data:; base-uri 'none'; form-action 'none'">`,
    );
}
