import { inflateSync, zipSync } from "./vendor/zip.mjs";
export const encode = (s) => new TextEncoder().encode(s);
export const decodeText = (data) =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
export const MAX = 128 * 1024 * 1024;
export function pathName(name) {
  if (
    typeof name !== "string" ||
    !name ||
    name.length > 512 ||
    /[\\:\x00-\x1f?#*"<>|]/.test(name) ||
    name
      .split("/")
      .some(
        (k) =>
          !k ||
          /[. ]$/.test(k) ||
          /^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(k) ||
          Object.hasOwn(Object.prototype, k),
      )
  )
    throw Error("Unsafe or ambiguous archive path · " + name);
  return name;
}
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});
function crc(bytes) {
  let value = -1;
  for (let n of bytes) value = table[(value ^ n) & 255] ^ (value >>> 8);
  return ~value >>> 0;
}
export function same(a, b) {
  return a?.length === b?.length && a.every((n, i) => n === b[i]);
}
// Read the directory before allocating decompression buffers. Never write entries to disk.
export function unpack(bytes) {
  if (bytes.length > MAX) throw Error("ZIP exceeds 128 MiB.");
  let view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
    u = (i) => view.getUint16(i, true),
    v = (i) => view.getUint32(i, true);
  let end = bytes.length - 22;
  while (
    end >= 0 &&
    end >= bytes.length - 65557 &&
    (v(end) !== 0x06054b50 || end + 22 + u(end + 20) !== bytes.length)
  )
    end--;
  if (
    end < 0 ||
    end < bytes.length - 65557 ||
    u(end + 4) ||
    u(end + 6) ||
    u(end + 8) !== u(end + 10) ||
    u(end + 10) > 4096
  )
    throw Error("Invalid, multipart or oversized ZIP.");
  let at = v(end + 16),
    limit = at,
    total = 0;
  if (at + v(end + 12) !== end) throw Error("Truncated ZIP directory.");
  const seen = new Set(),
    entries = [],
    paths = new Set();
  for (let i = 0; i < u(end + 10); i++) {
    if (at + 46 > end || v(at) !== 0x02014b50) throw Error("Bad ZIP entry.");
    const size = v(at + 24),
      packed = v(at + 20),
      method = u(at + 10),
      start = v(at + 42),
      len = u(at + 28),
      checksum = v(at + 16);
    let raw = decodeText(bytes.subarray(at + 46, at + 46 + len)),
      dir = raw.endsWith("/"),
      name = pathName(dir ? raw.slice(0, -1) : raw);
    const key = name.normalize("NFC").toLowerCase();
    if (seen.has(key)) throw Error("Duplicate path · " + name);
    seen.add(key);
    if (!dir) paths.add(key);
    const type = (v(at + 38) >>> 16) & 0xf000;
    if (
      (type && type !== 0x8000 && type !== 0x4000) ||
      u(at + 8) & 1 ||
      ![0, 8].includes(method) ||
      start + 30 > limit ||
      v(start) !== 0x04034b50 ||
      u(start + 6) & 1 ||
      u(start + 8) !== method
    )
      throw Error("Unsupported link, encryption or encoding · " + name);
    const data = start + 30 + u(start + 26) + u(start + 28);
    if (
      data + packed > limit ||
      decodeText(bytes.subarray(start + 30, start + 30 + u(start + 26))) !== raw
    )
      throw Error("Conflicting ZIP headers · " + name);
    total += size;
    if (
      total > MAX ||
      size > 64 * 1024 * 1024 ||
      size > Math.max(1048576, packed * 1200) ||
      (dir && size)
    )
      throw Error("Expansion limit · " + name);
    if (!dir)
      entries.push({
        name,
        size,
        method,
        checksum,
        input: bytes.subarray(data, data + packed),
      });
    at += 46 + len + u(at + 30) + u(at + 32);
  }
  if (at !== end) throw Error("Invalid directory length.");
  for (let key of seen)
    for (let i = key.indexOf("/"); i >= 0; i = key.indexOf("/", i + 1))
      if (paths.has(key.slice(0, i)))
        throw Error("File and folder conflict · " + key);
  const files = new Map();
  for (const { name, size, method, checksum, input } of entries) {
    let data = method
      ? inflateSync(input, { out: new Uint8Array(size + 1) })
      : input.slice();
    if (data.length !== size || crc(data) !== checksum)
      throw Error("Corrupt ZIP entry · " + name);
    files.set(name, data);
  }
  return files;
}
export function pack(files) {
  const input = Object.create(null);
  let total = 0;
  for (const [name, data] of files) {
    if (
      (total += data.length) > MAX ||
      data.length > 64 * 1024 * 1024 ||
      files.size > 4096
    )
      throw Error("Project exceeds ZIP limits.");
    input[pathName(name)] = [
      data,
      { level: /\.(png|jpg|webp|mp3|ogg|zip)$/i.test(name) ? 0 : 6 },
    ];
  }
  const bytes = zipSync(input),
    check = unpack(bytes);
  for (let [k, v] of files)
    if (!same(v, check.get(k)))
      throw Error("Failed archive verification · " + k);
  return bytes;
}
export function locate(files) {
  if (files.has("project.json")) return files;
  const roots = [...files.keys()].filter((s) => s.endsWith("/project.json"));
  if (roots.length > 1)
    throw Error(
      "Multiple project roots. Select one folder and zip it separately.",
    );
  if (!roots.length) {
    if (
      files.has("index.html") &&
      decodeText(files.get("index.html")).includes('name="game-build"')
    )
      throw Error("This is a playable export. Open the editable project ZIP.");
    return files;
  }
  let prefix = roots[0].slice(0, -12);
  if ([...files.keys()].some((name) => !name.startsWith(prefix)))
    throw Error("Files outside project folder. Zip only the project folder.");
  return new Map([...files].map(([k, v]) => [k.slice(prefix.length), v]));
}
export function inspect(files) {
  const bytes = files.get("project.json");
  if (!bytes) throw Error("Missing project.json");
  const m = JSON.parse(decodeText(bytes).replace(/^\uFEFF/, ""));
  if (
    !Number.isInteger(m?.formatVersion) ||
    m.formatVersion < 1 ||
    typeof m.title !== "string" ||
    !m.title.trim() ||
    typeof m.engineVersion !== "string" ||
    !m.engineVersion
  )
    throw Error("Invalid project metadata.");
  if (!/\.m?js$/i.test(pathName(m.entry)) || !files.has(m.entry))
    throw Error("Missing startup module · " + m.entry);
  return m;
}
