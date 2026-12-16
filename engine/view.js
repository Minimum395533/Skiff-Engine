import { rect } from "./physics.js";
export function render(g, canvas, debug = {}) {
  let ctx = canvas.getContext("2d"),
    nodes = g.nodes.filter((n) => n.active);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  let cam = g.camera?.active
    ? g.camera
    : nodes.find((n) => n.type === "Camera2D");
  g.view = cam;
  if (cam) {
    ctx.translate(g.width / 2, g.height / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.world.x, -cam.world.y);
  }
  function draw(id, s, x, y, w, h) {
    let img = g.assets.get(id);
    ctx.drawImage(img, ...(s || [0, 0, img.width, img.height]), x, y, w, h);
  }
  for (let n of nodes
    .filter(
      (n) =>
        n.visible &&
        ["Sprite2D", "AnimatedSprite2D", "Tilemap2D"].includes(n.type),
    )
    .sort((a, b) => a.z - b.z)) {
    ctx.save();
    let chain = [];
    for (let p = n; p; p = p.parent) chain.unshift(p);
    for (let p of chain) {
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.scale(p.sx, p.sy);
      ctx.globalAlpha *= p.opacity;
    }
    if (n.type === "Tilemap2D")
      n.cells.forEach((r, y) =>
        r.forEach((id, x) => {
          let t = n.tiles[id];
          if (t?.asset)
            draw(t.asset, t.sheet, x * n.cellW, y * n.cellH, n.cellW, n.cellH);
        }),
      );
    else {
      let f = n.current || {};
      if (!f.asset && !n.asset) {
        ctx.restore();
        continue;
      }
      ctx.translate(n.flipX ? n.w : 0, n.flipY ? n.h : 0);
      ctx.scale(n.flipX ? -1 : 1, n.flipY ? -1 : 1);
      draw(
        f.asset || n.asset,
        f.sheet || n.sheet,
        0,
        0,
        f.w || n.w,
        f.h || n.h,
      );
    }
    ctx.restore();
  }
  function line(a, b, color) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.lineWidth = 2;
  for (let n of nodes) {
    if (debug.physics && n.isShape) {
      let { x, y, w, h } = rect(n);
      ctx.strokeStyle = {
        trigger: "#ffe265",
        solid: "#45ffdf",
        oneWay: "#ff749f",
      }[n.kind];
      ctx.strokeRect(x, y, w, h);
    }
    if (debug.physics && n.type === "PhysicsBody2D") {
      let p = n.world;
      line(p, { x: p.x + n.vx * 0.13, y: p.y + n.vy * 0.13 }, "#fafafa");
    }
    if (debug.paths && n.type === "Path2D") {
      let prev;
      ctx.fillStyle = "#ffefaf";
      for (let q of n.points) {
        let p = n.absolute ? q : n.toWorld(q);
        if (prev) line(prev, p, "#ffefaf");
        ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
        prev = p;
      }
    }
  }
  if (debug.physics)
    for (let pair of g.physics.contacts.values())
      for (let h of pair) {
        let { x, y, w, h: height } = rect(h.self);
        let p = { x: x + w / 2, y: y + height / 2 };
        line(
          p,
          { x: p.x + h.normal.x * 26, y: p.y + h.normal.y * 26 },
          "#ff6a85",
        );
      }
  ctx.restore();
}
export function mount(g, canvas, debug = {}) {
  canvas.width = g.width;
  canvas.height = g.height;
  let last = performance.now(),
    count = 0,
    start = last,
    raf,
    controller = new AbortController();
  const listen = (obj, type, fn) =>
    obj.addEventListener(type, fn, { signal: controller.signal });
  let inputs = Object.values(g.inputs),
    clear = () => inputs.forEach((i) => i.clear());
  listen(window, "blur", clear);
  listen(window, "pointerup", (e) =>
    inputs.forEach((i) => i.key("Mouse" + e.button, false)),
  );
  listen(window, "gamepaddisconnected", clear);
  listen(document, "focusin", (e) => {
    if (e.target !== canvas) clear();
  });
  let focused = () =>
    document.activeElement === canvas ||
    document.activeElement === document.body;
  for (let t of ["keydown", "keyup"])
    listen(window, t, (e) => {
      if (
        !focused() ||
        e.repeat ||
        (t === "keydown" && (e.metaKey || e.ctrlKey || e.altKey))
      )
        return;
      if (
        ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
          e.code,
        )
      )
        e.preventDefault();
      for (let i of inputs) i.key(e.code, t === "keydown");
    });
  for (let t of ["pointermove", "pointerdown", "pointerup"])
    listen(canvas, t, (e) => {
      let r = canvas.getBoundingClientRect(),
        p = {
          x: ((e.clientX - r.left) * g.width) / r.width,
          y: ((e.clientY - r.top) * g.height) / r.height,
        };
      for (let i of inputs) {
        i.pointer = p;
        if (t !== "pointermove") i.key("Mouse" + e.button, t === "pointerdown");
      }
      if (t === "pointerdown") {
        canvas.focus();
        debug.pick?.(g.view ? g.view.fromScreen(p) : p);
      }
    });
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (now - start >= 500) {
      g.fps = Math.round((count * 1000) / (now - start));
      count = 0;
      start = now;
    }
    count++;
    try {
      if (focused() && document.hasFocus()) {
        let pads = navigator.getGamepads?.() || [];
        for (let i of inputs) i.poll(pads[i.pad]);
      }
      g.frame(dt);
      for (let n of g.nodes) if (n.type === "AudioPlayer" && n.active) n.sync();
      render(g, canvas, debug);
    } catch (e) {
      g.pause();
      if (!g.logs[0]?.includes(e.message)) g.error(null, e);
    }
    debug.update?.(now);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return () => {
    controller.abort();
    cancelAnimationFrame(raf);
    g.end();
  };
}
