// Original pixel art, drawn once into project assets.
export function art(assets) {
  function paint(id, w, h, fn) {
    let a = document.createElement("canvas");
    a.width = w;
    a.height = h;
    let c = a.getContext("2d"),
      box = (x, y, w, h, color) => {
        c.fillStyle = color;
        c.fillRect(x | 0, y | 0, w, h);
      };
    function poly(color, ...pairs) {
      c.fillStyle = color;
      c.beginPath();
      for (let [x, y] of pairs) c.lineTo(x, y);
      c.closePath();
      c.fill();
    }
    fn(box, poly, c);
    assets.add(id, a);
  }
  for (let night of [false, true])
    paint(night ? "night" : "dawn", 560, 225, (r, p, c) => {
      let grad = c.createLinearGradient(0, 0, 0, 200);
      (night
        ? ["#202254", "#5c529a", "#f59786"]
        : ["#5753ac", "#e28cae", "#ffcc94"]
      ).forEach((v, i) => grad.addColorStop(i / 2, v));
      r(0, 0, 560, 225, grad);
      for (let i = 1; i < 110; i++) {
        let x = (i * 191) % 560,
          y = (i * i * 17) % 98;
        r(x, y, 1, 1, "#fff8cfaa");
        if (i % 11 === 0) {
          r(x - 1, y, 3, 1, "#ffedd8");
          r(x, y - 1, 1, 3, "#ffedd8");
        }
      }
      for (let y = -28; y <= 28; y++) {
        let w = Math.round(Math.sqrt(800 - y * y));
        r(292 - w, y + 76, w * 2, 1, night ? "#f1eaff" : "#ffe4ac");
      }
      for (let i = 0; i < 14; i++) {
        let x = ((i * 97) % 560) - 25,
          y = 47 + ((i * 23) % 72);
        r(x, y, 67, 2, "#ffe6cf55");
        r(x + 11, y - 3, 35, 3, "#ffe6cf44");
        r(x + 18, y - 6, 20, 3, "#ffe6cf44");
      }
      for (let j = 0; j < 3; j++) {
        let color = ["#9f71a0", "#655994", "#403e74"][j];
        for (let i = 0; i < 12; i++) {
          let x = i * 56 - j * 23,
            y = 76 + j * 35 + ((i * 37 + j * 13) % 45);
          p(color, [x - 76, 202], [x, y], [x + 11, y], [x + 88, 202]);
          p(
            ["#c17eaa", "#80659b", "#534c84"][j],
            [x, y],
            [x + 11, y],
            [x + 88, 202],
            [x + 45, 202],
            [x + 15, y + 29],
            [x + 17, y + 29],
          );
        }
      }
      for (let i = 0; i < 70; i++) {
        let x = (i * 89) % 560,
          h = 12 + ((i * 27) % 45);
        r(x, 195 - h, 2, h, "#363465");
        for (let j = 0; j < 3; j++)
          p(
            "#363465",
            [x + 1, 185 - h + j * 7],
            [x - 6 - j * 2, 201 - h + j * 8],
            [x + 8 + j * 2, 201 - h + j * 8],
          );
      }
    });
  for (let [id, w, h] of [
    ["ground", 560, 30],
    ["block", 75, 44],
    ["ledge", 76, 9],
    ["lift", 64, 10],
  ])
    paint(id, w, h, (r, p) => {
      let metal = id === "lift";
      r(0, 0, w, h, "#252540");
      r(0, 0, w, 2, metal ? "#ffdf8e" : "#9df7c9");
      r(0, 2, w, 3, metal ? "#f08b66" : "#3fb6a3");
      for (let x = 0; x < w; x += 8) {
        r(x, 4, 4, 2 + (x % 3), metal ? "#ae5666" : "#357984");
        r(x + 3, 8, 3, 1, "#565280");
      }
      for (let y = 12; y < h; y += 8)
        for (let x = 0; x < w; x += 16)
          r(x + (y % 3) * 4, y, 14, 6, (x + y) % 5 ? "#302d54" : "#383561");
    });
  paint("pilot", 96, 24, (r, p, c) => {
    for (let i = 0; i < 4; i++) {
      c.save();
      c.translate(i * 24, i === 1 ? 1 : 0);
      let ink = "#222044",
        snow = "#fff4da",
        orange = "#ff8356";
      r(4, 3, 16, 11, ink);
      r(6, 1, 12, 2, ink);
      r(5, 4, 14, 9, snow);
      r(7, 2, 10, 3, snow);
      r(9, 5, 12, 8, ink);
      r(10, 6, 10, 5, "#35426a");
      r(12, 7, 2, 3, "#97ffe3");
      r(17, 7, 2, 3, "#97ffe3");
      r(5, 13, 13, 8, ink);
      r(7, 15, 9, 5, snow);
      r(3, 15, 4, 5, ink);
      r(16, 15, 3, 4, ink);
      r(6, 13, 12, 3, orange);
      r(1, 13 - (i % 2), 6, 2, orange);
      r(0, 12 - (i % 2), 3, 2, "#ffc277");
      r(i === 2 ? 3 : 6, 20, 5, i === 3 ? 2 : 4, ink);
      r(i === 2 ? 15 : 13, 20, 5, i === 2 ? 2 : 4, ink);
      c.restore();
    }
  });
  paint("gem", 16, 20, (r, p) => {
    p("#fff3ae", [8, 0], [15, 9], [8, 19], [1, 9]);
    p("#ff995e", [8, 3], [13, 9], [8, 16], [3, 9]);
    p("#fffaca", [8, 3], [8, 10], [3, 9]);
    r(0, 1, 2, 2, "white");
    r(14, 15, 2, 2, "white");
  });
  paint("gate", 28, 44, (r, p) => {
    for (let [i, color] of [
      [0, "#29264c"],
      [2, "#94f9dc"],
      [3, "#48407a"],
      [6, "#232544"],
    ]) {
      r(i, 9, 28 - 2 * i, 35, color);
      r(4 + i, 4 + i, 20 - 2 * i, 12, color);
      r(9, 1 + i, 10, 10, color);
    }
    for (let i = 0; i < 5; i++) r(11 + i, 20 + i, 2, 10 - 2 * i, "#92ffda");
  });
}
