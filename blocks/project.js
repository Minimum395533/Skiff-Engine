import { encode, inspect, pathName, MAX } from "./archive.js";
export function processZip(task, input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./archive-worker.js", import.meta.url), {
      type: "module",
    });
    const timer = setTimeout(() => finish("ZIP operation timed out."), 45000);
    function finish(error, result) {
      clearTimeout(timer);
      worker.terminate();
      error ? reject(Error(error)) : resolve(result);
    }
    worker.onmessage = ({ data }) => finish(data.error, data.result);
    worker.onerror = (e) => finish(e.message || "Failed to start ZIP worker");
    worker.postMessage({ task, input });
  });
}
export async function getBytes(file) {
  if (file.size > MAX) throw Error("Maximum project size is 128 MiB.");
  return new Uint8Array(await file.arrayBuffer());
}
export function downloadFile(name, data, type = "application/zip") {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function metadata(title, entry, files = {}) {
  return encode(
    JSON.stringify(
      { formatVersion: 1, title, engineVersion: "0.2.0", entry, files },
      null,
      2,
    ) + "\n",
  );
}
export async function starter(kind, title) {
  const data = new Map();
  const runtime = "game input view node physics media"
    .split(" ")
    .map((x) => "engine/" + x + ".js");
  const game =
    kind === "demo"
      ? ["demo/project.js", "demo/scripts.js", "demo/art.js"]
      : [kind + "/main.js"];
  await Promise.all(
    [...runtime, ...game].map(async (path) => {
      const r = await fetch("../" + path);
      if (!r.ok) throw Error("Cannot load " + path);
      data.set(path, new Uint8Array(await r.arrayBuffer()));
    }),
  );
  if (kind === "demo")
    data.set(
      "demo/main.js",
      encode(`import {project} from "./project.js";
import {art} from "./art.js";
import {mount} from "../engine/view.js";
const game = project();
art(game.assets);
game.switchScene("bay");
mount(game, document.querySelector("canvas"));
`),
    );
  if (kind === "blank")
    data.set(
      "blank/scripts.js",
      encode('import {ScriptNode} from "../engine/game.js";\n'),
    );
  const roles =
    kind === "demo"
      ? { behaviors: ["demo/scripts.js"], project: "demo/project.js" }
      : kind === "blank"
        ? { behaviors: ["blank/scripts.js"] }
        : {};
  data.set("project.json", metadata(title, kind + "/main.js", roles));
  inspect(data);
  return data;
}
export function storeDraft(mode, value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("project-recovery", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("copies", { keyPath: "id" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result,
        t = db.transaction("copies", mode === "get" ? "readonly" : "readwrite"),
        store = t.objectStore("copies");
      const op =
        mode === "get"
          ? store.getAll()
          : mode === "delete"
            ? store.delete(value)
            : store.put(value);
      t.oncomplete = () => {
        db.close();
        resolve(op.result);
      };
      t.onabort = () => {
        db.close();
        reject(t.error);
      };
    };
  });
}
export function safeName(title) {
  return (
    title
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
      .trim()
      .slice(0, 100) || "Game"
  );
}
export function collision(files, path) {
  pathName(path);
  return [...files.keys()].find(
    (p) =>
      p.normalize("NFC").toLowerCase() === path.normalize("NFC").toLowerCase(),
  );
}
