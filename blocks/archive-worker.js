import { pack, unpack } from "./archive.js";
self.onmessage = ({ data }) => {
  try {
    const result = data.task === "pack" ? pack(data.input) : unpack(data.input);
    self.postMessage({ result });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
