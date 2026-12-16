import { mount } from "./view.js";
const $ = (id) => document.getElementById(id);
function el(p, t, text) {
  let n = document.createElement(t);
  if (text != null) n.textContent = text;
  p.append(n);
  return n;
}
const fields = {
  PhysicsBody2D:
    "mode vx vy ax ay gravityScale mass groundFriction airFriction restitution physicsEnabled grounded touchingWallLeft touchingWallRight touchingCeiling vars",
  Collider2D: "kind w h layer mask",
  Trigger2D: "kind w h layer mask",
  Timer: "duration repeat running remaining",
  AnimatedSprite2D: "state clip frame running speed loop opacity z",
  Sprite2D: "w h z opacity flipX flipY",
  Camera2D: "zoom smoothing",
  PathFollower2D: "speed running mode distance progress index wait",
  InputController: "context",
  Path2D: "points",
  AudioPlayer: "volume loop playing",
};
const read =
  "grounded touchingWallLeft touchingWallRight touchingCeiling remaining clip frame state distance progress index wait playing points".split(
    " ",
  );
const pretty = (v) =>
  typeof v === "number"
    ? String(+v.toFixed(3))
    : typeof v === "object"
      ? JSON.stringify(v)
      : String(v ?? "");
export function studio(g) {
  let canvas = document.querySelector("canvas"),
    selected,
    rows = [],
    tree = "",
    last = -1e3,
    debug = {},
    main = g.inputs.main;
  function guard(fn) {
    try {
      fn();
    } catch (e) {
      g.error(selected, e);
      $("logs").textContent = g.logs.join("\n");
    }
  }
  function inspect(n) {
    if (!n) return;
    selected = n;
    rows = [];
    tree = "";
    let a = $("inspect");
    a.replaceChildren();
    a.scrollTop = 0;
    el(a, "h3", n.name);
    el(a, "small", n.type + " · ID " + n.id);
    let owner = n;
    while (owner.parent && !owner.definition) owner = owner.parent;
    el(
      a,
      "p",
      [n.scene?.id, owner.definition, owner.key && "key " + owner.key]
        .filter(Boolean)
        .join(" / "),
    );
    let keys = ["enabled"];
    if (
      !["ScriptNode", "Timer", "PathFollower2D", "InputController"].includes(
        n.type,
      )
    )
      keys.push("x", "y");
    keys.push(...(fields[n.type] || "").split(" ").filter(Boolean));
    if (n.type === "Node" || n.type === "Node2D") keys.push("vars");
    if (n.type === "Node" && !n.parent) keys.push("session");
    if (n.type === "ScriptNode")
      keys.push(
        "priority",
        ...Object.keys(n.constructor.properties || {}),
        ...Object.keys(n).filter(
          (k) =>
            !n.schema[k] &&
            ["boolean", "number", "string"].includes(typeof n[k]) &&
            ![
              "dead",
              "created",
              "live",
              "isShape",
              "grounded",
              "touchingWallLeft",
              "touchingWallRight",
              "touchingCeiling",
              "id",
              "name",
              "type",
              "script",
              "authored",
              "definition",
            ].includes(k),
        ),
      );
    for (let k of keys) {
      let d =
          k === "session"
            ? { type: "object", label: "game.vars" }
            : n.schema[k],
        label = el(a, "label", d?.label || k);
      label.title = d?.description || k;
      let ro = (read.includes(k) && n.type !== "ScriptNode") || !d;
      let input = el(label, d?.choices ? "select" : "input");
      if (d?.choices)
        for (let v of d.choices)
          if (
            k !== "mode" ||
            (n.type === "PathFollower2D") ===
              ["once", "loop", "pingpong"].includes(v)
          )
            el(input, "option", v);
      if (typeof n[k] === "boolean") input.type = "checkbox";
      if (ro) {
        input.readOnly = true;
        input.disabled = true;
        label.title += " (read only)";
      } else if (["number", "integer"].includes(d.type)) {
        input.type = "number";
        input.step = d.step ?? (d.type === "integer" ? 1 : "any");
        if (d.min != null) input.min = d.min;
        if (d.max != null) input.max = d.max;
      }
      input.dataset.key = k;
      input.title = d?.description || k;
      function refresh() {
        if (document.activeElement === input) return;
        if (input.type === "checkbox") input.checked = n[k];
        else
          input.value = pretty(
            k === "session"
              ? g.vars
              : d?.type === "node"
                ? n[k]?.authored
                : n[k],
          );
      }
      refresh();
      rows.push({ k, ro, refresh });
      input.onchange = () =>
        guard(() => {
          let v =
            input.type === "checkbox"
              ? input.checked
              : input.type === "number"
                ? input.valueAsNumber
                : ["vector2", "object"].includes(d.type)
                  ? JSON.parse(input.value)
                  : input.value;
          if (k === "session") {
            if (!v || Array.isArray(v) || typeof v !== "object")
              throw Error("Expected keyed variables");
            g.vars = v;
          } else n.edit(k, v);
          if (
            location.href === "about:srcdoc" &&
            window.parent !== window &&
            k !== "session" &&
            typeof v !== "object"
          )
            window.parent.postMessage(
              {
                type: "inspector-change",
                id: n.authored,
                key: k,
                value: v,
                script: n.script,
                scene: g.scene?.id,
              },
              "*",
            );
          input.setCustomValidity("");
        });
      input.onkeydown = (e) => {
        if (e.key === "Enter") canvas.focus();
        if (e.key === "Escape") {
          input.value = pretty(n[k]);
          if (
            location.href !== "about:srcdoc" ||
            navigator.userActivation?.isActive
          )
            canvas.focus();
        }
      };
    }
  }
  $("save").onclick = () => {
    let props = {};
    for (let { k, ro } of rows)
      if (!ro && k !== "session")
        props[k] =
          selected.schema[k].type === "node"
            ? { ref: selected[k].authored }
            : selected[k];
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              id: selected.authored,
              type: selected.type,
              definition: selected.definition,
              persistenceKey: selected.key,
              script: selected.script,
              props,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.download = selected.name + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $("pause").onclick = () => {
    g.paused ? g.resume() : g.pause();
    if (location.href !== "about:srcdoc" || navigator.userActivation?.isActive)
      canvas.focus();
  };
  $("step").onclick = () => {
    g.pause();
    guard(() => g.step());
    if (location.href !== "about:srcdoc" || navigator.userActivation?.isActive)
      canvas.focus();
  };
  $("scale").onchange = (e) => {
    g.scale = +e.target.value;
    if (location.href !== "about:srcdoc" || navigator.userActivation?.isActive)
      canvas.focus();
  };
  for (let k of ["paths", "physics"])
    $(k).onchange = (e) => {
      debug[k] = e.target.checked;
      if (
        location.href !== "about:srcdoc" ||
        navigator.userActivation?.isActive
      )
        canvas.focus();
    };
  debug.pick = (p) => {
    let hit = g.physics.overlapPoint(p, { triggers: true }).at(-1);
    if (hit) inspect(hit.entity);
  };
  let dialog = document.querySelector("dialog"),
    capture,
    previous;
  function profile() {
    let p = $("profiles");
    p.replaceChildren();
    for (let [k, v] of Object.entries(main.actions)) {
      let row = el(p, "div", k + "  ");
      if (v.type === "button")
        el(row, "button", "Listen").onclick = (e) => {
          e.preventDefault();
          capture = k;
          $("feedback").textContent = "Waiting for " + k + "…";
        };
      let input = el(row, "textarea");
      input.value = JSON.stringify(v.bindings);
      input.onchange = () => {
        try {
          main.bind(k, JSON.parse(input.value));
          save();
        } catch (e) {
          $("feedback").textContent = e.message;
          profile();
        }
      };
    }
  }
  let storage = "skiff:" + location.pathname;
  function save() {
    guard(() => localStorage.setItem(storage, main.save()));
    $("feedback").textContent = "Saved on this browser.";
  }
  guard(() => {
    if (window.parent !== window) return;
    let s = localStorage.getItem(storage);
    if (s) main.load(s);
  });
  function bind(code) {
    let other = !code.startsWith("Pad");
    main.bind(capture, [
      { control: code },
      ...main.actions[capture].bindings.filter(
        (b) => b.control?.startsWith("Pad") === other,
      ),
    ]);
    capture = null;
    profile();
    save();
  }
  window.addEventListener(
    "keydown",
    (e) => {
      if (capture && e.code !== "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        bind(e.code);
      }
    },
    true,
  );
  $("bind").onclick = () => {
    previous = g.paused;
    g.pause();
    profile();
    dialog.showModal();
  };
  dialog.onclose = () => {
    capture = null;
    g.paused = previous;
    if (location.href !== "about:srcdoc" || navigator.userActivation?.isActive)
      canvas.focus();
  };
  $("reset").onclick = () => {
    capture = null;
    main.reset();
    profile();
    save();
  };
  debug.update = (now) => {
    if (capture) {
      let i = navigator.getGamepads?.()[0]?.buttons.findIndex((b) => b.pressed);
      if (i >= 0) bind("Pad" + i);
    }
    if (now - last < 100) return;
    last = now;
    let nodes = g.nodes,
      active = nodes.filter((n) => n.active);
    if (!selected || selected.dead) inspect(g.findByTag("player")[0] || g.root);
    let key = nodes.map((n) => n.id + ":" + n.active).join();
    if (key !== tree) {
      tree = key;
      let nav = $("tree");
      nav.replaceChildren();
      for (let n of nodes) {
        let depth = 0;
        for (let p = n.parent; p; p = p.parent) depth++;
        let button = el(nav, "button");
        button.style.paddingLeft = 6 + depth * 13 + "px";
        el(
          button,
          "i",
          {
            ScriptNode: "ƒ",
            PhysicsBody2D: "◇",
            Collider2D: "□",
            Trigger2D: "▧",
            AnimatedSprite2D: "▣",
            Sprite2D: "▧",
            Timer: "◷",
            Path2D: "⌁",
          }[n.type] || "·",
        );
        button.append(n.name);
        button.title = n.type + " · " + n.id;
        button.className = n.active ? "" : "off";
        button.setAttribute("aria-current", n === selected);
        button.onclick = () => {
          inspect(n);
          if (
            location.href !== "about:srcdoc" ||
            navigator.userActivation?.isActive
          )
            canvas.focus();
        };
      }
      let chosen = nav.querySelector("[aria-current=true]");
      if (
        chosen &&
        (chosen.offsetTop < nav.offsetTop + nav.scrollTop ||
          chosen.offsetTop + chosen.offsetHeight + 100 >
            nav.offsetTop + nav.scrollTop + nav.clientHeight)
      )
        nav.scrollTop =
          chosen.offsetTop - nav.offsetTop - nav.clientHeight * 0.35;
    }
    for (let r of rows) r.refresh();
    $("status").textContent =
      (g.paused ? "◌ Paused" : "● Live") + "   ·   " + (g.fps || 0) + " fps";
    $("pause").textContent = g.paused ? "▶ Resume" : "Ⅱ　Pause";
    $("level").textContent = "Scene  /  " + g.scene.id;
    $("count").textContent = active.length + " active";
    $("stats").textContent =
      (g.ms || 0).toFixed(2) +
      " ms · " +
      active.filter((n) => n.type === "PhysicsBody2D").length +
      " bodies · " +
      g.physics.shapes.length +
      " shapes · " +
      g.dropped +
      " dropped";
    $("logs").textContent = g.logs.join("\n");
    $("jumpKeys").textContent =
      main.actions.jump?.bindings[0]?.control?.replace(/^Key/, "") || "—";
    $("dashKeys").textContent =
      main.actions.dash?.bindings[0]?.control
        ?.replace("ShiftLeft", "Shift")
        .replace(/^Key/, "") || "—";
    let a = $("actions");
    a.replaceChildren();
    for (let [k, v] of Object.entries(main.values)) {
      let row = el(a, "div", k);
      let edge = main.recent[k];
      if (edge && now - edge.at < 220) row.title = "Most recent edge";
      else edge = null;
      el(
        row,
        "code",
        v?.held !== undefined
          ? [
              v.pressed ? "pressed" : edge?.pressed ? "press ·" : "",
              v.held ? "held " + v.duration.toFixed(2) + "s" : "",
              v.released ? "released" : edge?.released ? "release" : "",
            ]
              .filter(Boolean)
              .join(" ") || "idle"
          : typeof v === "number"
            ? pretty(v)
            : pretty(v.x) + " , " + pretty(v.y),
      );
    }
  };
  if (location.href !== "about:srcdoc" || navigator.userActivation?.isActive)
    canvas.focus();
  return mount(g, canvas, debug);
}
