import { walk, patch, literal } from "./model.js";
import { encode } from "./archive.js";
import { player, sandbox } from "./player.js";

// The sandbox receives a disposable copy. Only the outer review button can
// commit a typed literal to the original document.
export async function studioPreview(data, meta) {
  const paths = ["index.html", "engine/studio.js", "engine/studio.css"];
  const [page, studio, css] = await Promise.all(
    paths.map(async (path) => {
      const r = await fetch("../" + path);
      if (!r.ok) throw Error("Missing Studio file · " + path);
      return r.text();
    }),
  );
  const copy = new Map(data);
  const view = "engine/view.js";
  if (!copy.has(view))
    throw Error("Studio needs engine/view.js and the standard mount entry.");
  copy.set("engine/player-view.js", copy.get(view));
  copy.set(
    "engine/studio.js",
    encode(studio.replace('"./view.js"', '"./player-view.js"')),
  );
  copy.set(
    view,
    encode(
      'export {studio as mount} from "./studio.js"; export {render} from "./player-view.js";',
    ),
  );
  const html = player(copy);
  const body = page
    .slice(page.indexOf("<body>") + 6, page.indexOf('<script type="module"'))
    .replace(/<a [^>]*class="block-link"[^>]*>.*?<\/a>/g, "")
    .replace("Glass Harbor", "Project preview")
    .replace("Edits apply to this session only.", "Temporary until reviewed.")
    .replace(
      /<button id="save">.*?<\/button>/,
      '<button id="save" hidden></button>',
    );
  return sandbox(
    html
      .replace(/<style>[\s\S]*?<\/style>/, () => "<style>" + css + "</style>")
      .replace(
        /<body>[\s\S]*?<script type="module">/,
        () => "<body>" + body + '<script type="module">',
      )
      .replace(
        'document.querySelector("pre")',
        'document.querySelector("#logs")',
      ),
  );
}
export function authoredEdit(
  project,
  behavior,
  { id, key, value, script, scene },
) {
  if (
    !["number", "boolean", "string"].includes(typeof value) ||
    (typeof value === "number" && !Number.isFinite(value))
  )
    throw Error("Only primitive authored values can be applied.");
  let found = [],
    scope = "Shared definition",
    module = project;
  if (script) {
    module = behavior;
    const cls = behavior?.classes.find((c) => c.id.name === script);
    const field = cls?.body.body
      .find((n) => n.static && n.key?.name === "properties")
      ?.value?.properties?.find((p) => p.key?.name === key)?.value;
    if (
      field?.type === "CallExpression" &&
      ["num", "str"].includes(field.callee.name)
    )
      found.push(field.arguments[0]);
    if (field?.type === "ObjectExpression")
      found.push(
        field.properties.find((p) => p.key?.name === "default")?.value,
      );
  } else if (project) {
    walk(project.ast, (n) => {
      if (n.type !== "CallExpression" || n.arguments[0]?.value !== id) return;
      if (n.callee.name === "actor" && ["x", "y"].includes(key)) {
        let v = n.arguments[key === "x" ? 2 : 3];
        if (
          v?.type === "ConditionalExpression" &&
          v.test.name === "second" &&
          ["bay", "dusk"].includes(scene)
        ) {
          // Only resolve this specific two-room helper if the registry agrees.
          let mapping = [];
          walk(project.ast, (p) => {
            if (
              p.type === "Property" &&
              p.key.name === scene &&
              p.value.callee?.name === "level"
            )
              mapping.push(p.value.arguments[0]?.value);
          });
          if (mapping.length !== 1 || typeof mapping[0] !== "boolean") return;
          v = mapping[0] ? v.consequent : v.alternate;
          scope = "Placement in " + scene;
        } else scope = "All uses of this placement";
        found.push(v);
      }
      if (n.callee.name === "node") {
        const obj = n.arguments[2];
        if (obj?.type === "ObjectExpression")
          for (let p of obj.properties)
            if (p.key?.name === key) found.push(p.value);
      }
    });
  }
  let token = found[0];
  if (
    found.length !== 1 ||
    token?.type !== "Literal" ||
    typeof token.value !== typeof value ||
    module.comments.some((c) => c.start >= token.start && c.end <= token.end)
  )
    throw Error(
      "Runtime only. No unique matching authored literal. Edit the definition in Code.",
    );
  return {
    module,
    scope,
    previous: token.value,
    next: patch(module.source, [
      { ...token, text: literal(module.source, token, String(value)) },
    ]),
  };
}
