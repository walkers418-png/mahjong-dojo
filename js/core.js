/* core.js — 牌・向聴数・受け入れ・和了分解（DOM非依存）
 * 牌番号: 0-8=萬子 9-17=筒子 18-26=索子 27-30=東南西北 31=白 32=發 33=中
 * counts = 長さ34の配列（各牌の枚数）。fixed = 副露の面子数。 */
(function (G) {
  const MJ = (G.MJ = G.MJ || {});
  const KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const HONORS = ['東', '南', '西', '北', '白', '發', '中'];
  const SUIT_CH = ['萬', '筒', '索'];

  MJ.isHonor = (i) => i >= 27;
  MJ.isYaochu = (i) => i >= 27 || i % 9 === 0 || i % 9 === 8;
  MJ.isTerminal = (i) => i < 27 && (i % 9 === 0 || i % 9 === 8);
  MJ.suitOf = (i) => (i >= 27 ? 3 : Math.floor(i / 9));
  MJ.numOf = (i) => (i >= 27 ? 0 : (i % 9) + 1);
  MJ.tileStr = (i) => (i < 27 ? (i % 9) + 1 + 'mps'[Math.floor(i / 9)] : i - 26 + 'z');
  MJ.tileName = (i) => (i < 27 ? KANJI[i % 9] + SUIT_CH[Math.floor(i / 9)] : HONORS[i - 27]);
  MJ.tileShort = (i) => (i < 27 ? (i % 9) + 1 + ['萬', '筒', '索'][Math.floor(i / 9)] : HONORS[i - 27]);

  /** "123m456p77z" → [0,1,2,12,13,14,33,33] */
  MJ.parse = function (s) {
    const out = [];
    let buf = [];
    for (const ch of s) {
      if (ch >= '0' && ch <= '9') buf.push(+ch);
      else if ('mpsz'.includes(ch)) {
        const base = { m: 0, p: 9, s: 18, z: 27 }[ch];
        for (const n of buf) out.push(base + n - 1);
        buf = [];
      }
    }
    return out;
  };
  MJ.countsOf = function (list) {
    const c = new Array(34).fill(0);
    for (const t of list) c[t]++;
    return c;
  };
  MJ.listOf = function (c) {
    const out = [];
    for (let i = 0; i < 34; i++) for (let k = 0; k < c[i]; k++) out.push(i);
    return out;
  };
  MJ.sum = (c) => c.reduce((a, b) => a + b, 0);

  // ---------- 向聴数 ----------
  function shantenRegular(c, fixed) {
    const need = 4 - fixed;
    let best = 99;
    function dfs(i, m, t, pair) {
      while (i < 34 && c[i] === 0) i++;
      if (i >= 34) {
        const tt = Math.min(t, need - m);
        const s = 8 - 2 * (m + fixed) - tt - (pair ? 1 : 0);
        if (s < best) best = s;
        return;
      }
      if (c[i] >= 3) { c[i] -= 3; dfs(i, m + 1, t, pair); c[i] += 3; }
      if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
        c[i]--; c[i + 1]--; c[i + 2]--;
        dfs(i, m + 1, t, pair);
        c[i]++; c[i + 1]++; c[i + 2]++;
      }
      if (c[i] >= 2) {
        c[i] -= 2;
        if (!pair) dfs(i, m, t, true);
        dfs(i, m, t + 1, pair);
        c[i] += 2;
      }
      if (i < 27) {
        const r = i % 9;
        if (r <= 7 && c[i + 1] > 0) { c[i]--; c[i + 1]--; dfs(i, m, t + 1, pair); c[i]++; c[i + 1]++; }
        if (r <= 6 && c[i + 2] > 0) { c[i]--; c[i + 2]--; dfs(i, m, t + 1, pair); c[i]++; c[i + 2]++; }
      }
      c[i]--; dfs(i, m, t, pair); c[i]++;
    }
    dfs(0, 0, 0, false);
    return best;
  }
  function shantenChiitoi(c) {
    let pairs = 0, kinds = 0;
    for (let i = 0; i < 34; i++) { if (c[i] >= 1) kinds++; if (c[i] >= 2) pairs++; }
    return 6 - pairs + Math.max(0, 7 - kinds);
  }
  function shantenKokushi(c) {
    let kinds = 0, pair = 0;
    for (let i = 0; i < 34; i++) if (MJ.isYaochu(i) && c[i] > 0) { kinds++; if (c[i] >= 2) pair = 1; }
    return 13 - kinds - pair;
  }
  /** form: 'all'(既定)|'regular'|'chiitoi'|'kokushi' */
  MJ.shanten = function (c, fixed = 0, form = 'all') {
    if (form === 'regular') return shantenRegular(c, fixed);
    if (form === 'chiitoi') return fixed ? 99 : shantenChiitoi(c);
    if (form === 'kokushi') return fixed ? 99 : shantenKokushi(c);
    let s = shantenRegular(c, fixed);
    if (fixed === 0) s = Math.min(s, shantenChiitoi(c), shantenKokushi(c));
    return s;
  };

  // ---------- 受け入れ ----------
  function candidates(c) {
    const out = [];
    for (let t = 0; t < 34; t++) {
      if (t >= 27) { if (c[t] > 0) out.push(t); continue; }
      const r = t % 9;
      let near = false;
      for (let d = -2; d <= 2 && !near; d++) {
        const r2 = r + d;
        if (r2 >= 0 && r2 <= 8 && c[t + d] > 0) near = true;
      }
      if (near) out.push(t);
    }
    return out;
  }
  /** 手牌が 3n+1 枚のとき、向聴を進める牌と残り枚数。visible = 見えている牌の枚数配列 */
  MJ.ukeire = function (c, fixed, visible, form = 'all') {
    const base = MJ.shanten(c, fixed, form);
    const tiles = [];
    let total = 0;
    const cand = form === 'kokushi' ? MJ.listOf(new Array(34).fill(0).map((_, i) => (MJ.isYaochu(i) ? 1 : 0))) : candidates(c);
    for (const t of (form === 'chiitoi' || form === 'all') && !fixed ? Array.from(new Set(cand.concat(MJ.listOf(c)))) : cand) {
      if (c[t] >= 4) continue;
      c[t]++;
      const s = MJ.shanten(c, fixed, form);
      c[t]--;
      if (s < base) {
        const left = Math.max(0, 4 - visible[t]);
        if (left > 0) { tiles.push({ t, left }); total += left; }
      }
    }
    return { shanten: base, tiles, total };
  };

  /** 14枚(3n+2)の手から各打牌を評価。向聴の低い順→受け入れ多い順 */
  MJ.discardOptions = function (c, fixed, visible, form = 'all') {
    const out = [];
    for (let t = 0; t < 34; t++) {
      if (c[t] === 0) continue;
      c[t]--;
      const u = MJ.ukeire(c, fixed, visible, form);
      c[t]++;
      out.push({ discard: t, shanten: u.shanten, tiles: u.tiles, total: u.total });
    }
    out.sort((a, b) => a.shanten - b.shanten || b.total - a.total);
    return out;
  };

  // ---------- 和了判定・分解 ----------
  /** 通常形の分解。c=門前部分の枚数(3n+2)、fixed=副露数。戻り: [{pair, sets:[{k:'s'|'k', t}]}] */
  MJ.decompose = function (c, fixed = 0) {
    const results = [];
    const need = 4 - fixed;
    const sets = [];
    function rec(i) {
      while (i < 34 && c[i] === 0) i++;
      if (i >= 34) { results.push({ pair: pairTile, sets: sets.slice() }); return; }
      if (sets.length >= need) return;
      if (c[i] >= 3) { c[i] -= 3; sets.push({ k: 'k', t: i }); rec(i); sets.pop(); c[i] += 3; }
      if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
        c[i]--; c[i + 1]--; c[i + 2]--;
        sets.push({ k: 's', t: i });
        rec(i);
        sets.pop();
        c[i]++; c[i + 1]++; c[i + 2]++;
      }
    }
    let pairTile = -1;
    for (let p = 0; p < 34; p++) {
      if (c[p] >= 2) { c[p] -= 2; pairTile = p; rec(0); c[p] += 2; }
    }
    return results;
  };
  MJ.isChiitoi = function (c) {
    let pairs = 0;
    for (let i = 0; i < 34; i++) { if (c[i] === 2) pairs++; else if (c[i] !== 0) return false; }
    return pairs === 7;
  };
  MJ.isKokushi = function (c) {
    let kinds = 0, pair = false;
    for (let i = 0; i < 34; i++) {
      if (MJ.isYaochu(i)) { if (c[i] === 0) return false; kinds++; if (c[i] === 2) pair = true; else if (c[i] !== 1) return false; }
      else if (c[i] !== 0) return false;
    }
    return kinds === 13 && pair;
  };
  MJ.isAgari = function (c, fixed = 0) {
    if (fixed === 0 && (MJ.isChiitoi(c) || MJ.isKokushi(c))) return true;
    return MJ.decompose(c, fixed).length > 0;
  };
  /** 3n+1枚の手の待ち牌（和了形になる牌） */
  MJ.waits = function (c, fixed = 0) {
    const out = [];
    for (let t = 0; t < 34; t++) {
      if (c[t] >= 4) continue;
      c[t]++;
      if (MJ.isAgari(c, fixed)) out.push(t);
      c[t]--;
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
