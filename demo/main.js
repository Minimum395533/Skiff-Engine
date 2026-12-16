import { project } from "./project.js";
import { art } from "./art.js";
import { studio } from "../engine/studio.js";
const g = project();
art(g.assets);
g.switchScene("bay");
g.log(
  "Glass Harbor ready. Collect the gold shards and reach the gate to the right.",
);
studio(g);
