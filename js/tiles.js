/* tiles.js — 牌の絵（SVG）。筒子=丸、索子=竹、萬子=漢数字＋萬、字牌=漢字。画像ファイル不要 */
(function () {
  const M = window.MJ;
  const C = { b: "#1d4f9c", r: "#c8372d", g: "#1b7a3d", k: "#222" };
  const FONT =
    "'Hiragino Mincho ProN','Yu Mincho','Noto Serif JP','Songti SC',serif";
  const cache = {};

  // ---- 筒子: 丸の並び [x, y, 色] ----
  const PIN = {
    2: {
      r: 12,
      d: [
        [30, 22, "g"],
        [30, 60, "b"],
      ],
    },
    3: {
      r: 10,
      d: [
        [14, 18, "b"],
        [30, 41, "r"],
        [46, 64, "g"],
      ],
    },
    4: {
      r: 11,
      d: [
        [17, 23, "b"],
        [43, 23, "g"],
        [17, 59, "g"],
        [43, 59, "b"],
      ],
    },
    5: {
      r: 10,
      d: [
        [17, 21, "b"],
        [43, 21, "g"],
        [30, 41, "r"],
        [17, 61, "g"],
        [43, 61, "b"],
      ],
    },
    6: {
      r: 10,
      d: [
        [18, 18, "g"],
        [42, 18, "g"],
        [18, 41, "r"],
        [42, 41, "r"],
        [18, 64, "r"],
        [42, 64, "r"],
      ],
    },
    7: {
      r: 8.5,
      d: [
        [13, 27, "g"],
        [29, 19, "g"],
        [45, 11, "g"],
        [18, 48, "r"],
        [42, 48, "r"],
        [18, 68, "r"],
        [42, 68, "r"],
      ],
    },
    8: {
      r: 8,
      d: [
        [18, 14, "b"],
        [42, 14, "b"],
        [18, 32, "b"],
        [42, 32, "b"],
        [18, 50, "b"],
        [42, 50, "b"],
        [18, 68, "b"],
        [42, 68, "b"],
      ],
    },
    9: {
      r: 8,
      d: [
        [14, 19, "g"],
        [30, 19, "g"],
        [46, 19, "g"],
        [14, 41, "r"],
        [30, 41, "r"],
        [46, 41, "r"],
        [14, 63, "b"],
        [30, 63, "b"],
        [46, 63, "b"],
      ],
    },
  };
  const dot = (x, y, r, c) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${C[c]}" stroke-width="${(r * 0.17).toFixed(1)}"/><circle cx="${x}" cy="${y}" r="${(r * 0.62).toFixed(1)}" fill="none" stroke="${C[c]}" stroke-width="${(r * 0.2).toFixed(1)}"/><circle cx="${x}" cy="${y}" r="${(r * 0.27).toFixed(1)}" fill="${C[c]}"/>`;
  function pinSvg(n) {
    if (n === 1) {
      let s = `<circle cx="30" cy="41" r="21" fill="#fff" stroke="${C.b}" stroke-width="3.4"/><circle cx="30" cy="41" r="15" fill="none" stroke="${C.r}" stroke-width="3"/>`;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        s += `<circle cx="${(30 + 9.5 * Math.cos(a)).toFixed(1)}" cy="${(41 + 9.5 * Math.sin(a)).toFixed(1)}" r="2.3" fill="${C.g}"/>`;
      }
      return s + `<circle cx="30" cy="41" r="4.6" fill="${C.r}"/>`;
    }
    const p = PIN[n];
    return p.d.map(([x, y, c]) => dot(x, y, p.r, c)).join("");
  }

  // ---- 索子: 竹 [x, y, 高さ, 色] ----
  const SOU = {
    2: [
      [30, 22, 28, "g"],
      [30, 60, 28, "g"],
    ],
    3: [
      [30, 22, 28, "g"],
      [19, 61, 26, "g"],
      [41, 61, 26, "g"],
    ],
    4: [
      [19, 22, 28, "g"],
      [41, 22, 28, "g"],
      [19, 60, 28, "g"],
      [41, 60, 28, "g"],
    ],
    5: [
      [17, 22, 28, "g"],
      [43, 22, 28, "g"],
      [30, 41, 26, "r"],
      [17, 60, 28, "g"],
      [43, 60, 28, "g"],
    ],
    6: [
      [14, 22, 28, "g"],
      [30, 22, 28, "g"],
      [46, 22, 28, "g"],
      [14, 60, 28, "g"],
      [30, 60, 28, "g"],
      [46, 60, 28, "g"],
    ],
    7: [
      [30, 14, 18, "r"],
      [14, 40, 22, "g"],
      [30, 40, 22, "g"],
      [46, 40, 22, "g"],
      [14, 66, 22, "g"],
      [30, 66, 22, "g"],
      [46, 66, 22, "g"],
    ],
    8: [
      [9, 22, 28, "g"],
      [23, 22, 28, "g"],
      [37, 22, 28, "g"],
      [51, 22, 28, "g"],
      [9, 60, 28, "g"],
      [23, 60, 28, "g"],
      [37, 60, 28, "g"],
      [51, 60, 28, "g"],
    ],
    9: [
      [14, 14, 22, "g"],
      [30, 14, 22, "r"],
      [46, 14, 22, "g"],
      [14, 41, 22, "g"],
      [30, 41, 22, "r"],
      [46, 41, 22, "g"],
      [14, 68, 22, "g"],
      [30, 68, 22, "r"],
      [46, 68, 22, "g"],
    ],
  };
  function stick(x, y, h, c, w = 8) {
    const t = y - h / 2,
      col = C[c];
    return (
      `<rect x="${x - w / 2}" y="${t}" width="${w}" height="${h}" rx="3" fill="${col}"/><rect x="${x - w / 2 + 1.2}" y="${t + 1.5}" width="1.8" height="${h - 3}" rx="1" fill="#fff" opacity=".35"/>` +
      `<rect x="${x - w / 2 - 0.6}" y="${y - 1}" width="${w + 1.2}" height="2" fill="#fff" opacity=".85"/>` +
      `<rect x="${x - w / 2 - 0.6}" y="${t + h * 0.22}" width="${w + 1.2}" height="1.4" fill="#fff" opacity=".6"/><rect x="${x - w / 2 - 0.6}" y="${t + h * 0.78}" width="${w + 1.2}" height="1.4" fill="#fff" opacity=".6"/>`
    );
  }
  function souSvg(n) {
    if (n === 1) {
      // 一索は鳥
      let s = `<path d="M30 62 L16 80 M30 62 L30 82 M30 62 L44 80" stroke="${C.r}" stroke-width="3.6" stroke-linecap="round" fill="none"/>`;
      s += `<ellipse cx="30" cy="46" rx="13" ry="17" fill="${C.g}"/><ellipse cx="25" cy="48" rx="7" ry="11" fill="${C.b}" opacity=".85"/><ellipse cx="22" cy="46" rx="3" ry="8" fill="#fff" opacity=".4"/>`;
      s += `<circle cx="32" cy="24" r="8.4" fill="${C.g}"/><path d="M38 21 L49 25 L38 29 Z" fill="#e0861a"/><circle cx="34" cy="22" r="2.3" fill="#fff"/><circle cx="34.4" cy="22" r="1.1" fill="#222"/>`;
      s += `<path d="M27 17 Q25 8 31 10 M31 15 Q33 6 37 11" stroke="${C.r}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
      return s;
    }
    return SOU[n]
      .map(([x, y, h, c]) => stick(x, y, h, c, n === 8 ? 7 : 8))
      .join("");
  }

  const txt = (s, y, size, fill, extra = "") =>
    `<text x="30" y="${y}" text-anchor="middle" font-family="${FONT}" font-weight="900" font-size="${size}" fill="${fill}" ${extra}>${s}</text>`;
  const KAN = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
  function manSvg(n) {
    return txt(KAN[n], 37, 33, C.k) + txt("萬", 74, 31, C.r);
  }
  function honorSvg(z) {
    if (z < 4) return txt("東南西北"[z], 60, 50, C.k);
    if (z === 4)
      return `<rect x="13" y="15" width="34" height="52" rx="3" fill="none" stroke="${C.b}" stroke-width="4"/>`;
    if (z === 5) return txt("發", 60, 50, C.g);
    return txt("中", 60, 52, C.r);
  }

  /** 牌tの絵（内側のSVG文字列） */
  M.tileSvg = (t) => {
    if (cache[t] != null) return cache[t];
    let body;
    if (t < 9) body = manSvg(t);
    else if (t < 18) body = pinSvg(t - 8);
    else if (t < 27) body = souSvg(t - 17);
    else body = honorSvg(t - 27);
    return (cache[t] =
      `<svg class="pic" viewBox="0 0 60 82" aria-hidden="true">${body}</svg>`);
  };
})();
