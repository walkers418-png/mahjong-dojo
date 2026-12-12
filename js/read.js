/* read.js — 手の狙い判定・危険度・相手の読み（AIとアシスタントで共用／DOM非依存）
 * ここでの推測はすべて「目安」。相手の手牌は見ない（見えている情報だけで判断する）。 */
(function (G) {
  const MJ = (G.MJ = G.MJ || {});
  const WIND = ['東', '南', '西', '北'];

  function allTiles(counts, melds) {
    const c = counts.slice();
    for (const m of melds) for (const t of m.tiles) c[t]++;
    return c;
  }
  const isYakuhaiTile = (t, seat, round) => t >= 31 || t === 27 + seat || t === 27 + round;
  MJ.isYakuhaiTile = isYakuhaiTile;

  /** 手牌+副露から「狙える役の方向」を判定 */
  MJ.handPlan = function (counts, melds, seat = 0, round = 0) {
    const c = allTiles(counts, melds);
    const suit = [0, 0, 0]; let honors = 0, simples = 0, total = 0, pairs = 0;
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      total += c[t];
      if (t >= 27) honors += c[t]; else suit[Math.floor(t / 9)] += c[t];
      if (t < 27 && !MJ.isYaochu(t)) simples += c[t];
      if (c[t] >= 2) pairs++;
    }
    let b = 0; for (let i = 1; i < 3; i++) if (suit[i] > suit[b]) b = i;
    const plan = { tanyao: false, honitsu: -1, chinitsu: false, yakuhai: [], toitoi: false, chiitoi: pairs >= 5 && melds.length === 0 };
    const yaochuMeld = melds.some((m) => m.tiles.some((t) => MJ.isYaochu(t)));
    if (simples >= Math.max(9, total - 4) && !yaochuMeld) plan.tanyao = true;
    if (suit[b] + honors >= total - 3 && suit[b] >= 5) { plan.honitsu = b; if (honors <= 1 && suit[b] >= total - 2) plan.chinitsu = true; }
    for (let t = 27; t < 34; t++) if (c[t] >= 2 && isYakuhaiTile(t, seat, round)) plan.yakuhai.push(t);
    const trips = melds.filter((m) => m.kind !== 'chi').length;
    plan.toitoi = melds.length > 0 && trips === melds.length && pairs >= 2;
    return plan;
  };

  /** 副露後も役が確定しているか（役なし鳴きの防止・アシスタント警告用） */
  MJ.yakuSecured = function (counts, melds, seat = 0, round = 0) {
    const c = allTiles(counts, melds);
    const why = [];
    for (const m of melds) if (m.kind !== 'chi' && isYakuhaiTile(m.t, seat, round)) why.push('役牌');
    let anyYao = false, nonHonSuits = new Set(), hasHonor = false;
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      if (MJ.isYaochu(t)) anyYao = true;
      if (t >= 27) hasHonor = true; else nonHonSuits.add(Math.floor(t / 9));
    }
    if (!anyYao) why.push('タンヤオ');
    if (nonHonSuits.size === 1) why.push(hasHonor ? '混一色' : '清一色');
    if (melds.length && melds.every((m) => m.kind !== 'chi')) { /* 対々和は未確定なので含めない */ }
    return why;
  };

  // ---------- 危険度 ----------
  function sujiSafe(t, rd) {
    // rd: 相手の捨て牌の枚数配列。筋 = 両面待ちになりえない牌
    if (t >= 27) return false;
    const n = t % 9, b = t - n;
    const has = (k) => k >= 0 && k <= 8 && rd[b + k] > 0;
    if (n <= 2) return has(n + 3);
    if (n >= 6) return has(n - 3);
    return has(n - 3) && has(n + 3);
  }
  /** 牌 t が、リーチ者 r にとってどれだけ危険か。{danger:0..5, reason} */
  MJ.danger = function (game, viewer, t, r) {
    const rp = game.pl[r];
    const mine = new Array(34).fill(0);
    for (const d of rp.discards) mine[d.t]++;
    if (mine[t]) return { danger: 0, reason: '現物（' + MJ.tileName(t) + 'は' + playerName(r) + 'が捨てた牌）' };
    const ri = rp.discards.find((d) => d.riichi);
    const after = ri ? ri.seq : -1;
    for (let q = 0; q < 4; q++) {
      if (q === r) continue;
      if (game.pl[q].discards.some((d) => d.t === t && d.seq > after && after >= 0)) return { danger: 0.3, reason: 'リーチ後に他家が通した牌' };
    }
    const vis = game.visible(viewer);
    if (t >= 27) {
      if (vis[t] >= 3) return { danger: 0.5, reason: '字牌で残り1枚以下（ほぼ安全）' };
      if (vis[t] === 2) return { danger: 2, reason: '字牌（残り2枚・単騎/シャンポン待ちに注意）' };
      return { danger: 3, reason: '字牌（まだ場に出ていない）' };
    }
    if (sujiSafe(t, mine)) return { danger: 1.5, reason: '筋（両面待ちには当たらない）' };
    const n = t % 9;
    let d = n === 0 || n === 8 ? 2.5 : n === 1 || n === 7 ? 3.5 : 4.5;
    let reason = n === 0 || n === 8 ? '端牌（無筋）' : n === 1 || n === 7 ? '2・8（無筋）' : '中張牌（無筋・最も危険）';
    if (MJ.doraOf && game.indicators.some((ind) => MJ.doraOf(ind) === t)) { d += 0.5; reason += '・ドラ'; }
    return { danger: Math.min(5, d), reason };
  };
  function playerName(i) { return MJ.playerNames ? MJ.playerNames[i] : '席' + i; }
  MJ.playerName = playerName;
  /** 脅威になっている相手（リーチ・3副露以上） */
  MJ.threats = function (game, viewer) {
    const out = [];
    for (let r = 0; r < 4; r++) {
      if (r === viewer) continue;
      const p = game.pl[r];
      if (p.riichi) out.push({ r, kind: 'riichi' });
      else if (p.melds.length >= 3) out.push({ r, kind: 'open' });
    }
    return out;
  };
  /** 牌 t を切ったときの総合の危険度（脅威者の最大値） */
  MJ.safety = function (game, viewer, t) {
    let worst = { danger: 0, reason: '', r: -1 };
    for (const th of MJ.threats(game, viewer)) {
      const d = MJ.danger(game, viewer, t, th.r);
      const w = th.kind === 'riichi' ? 1 : 0.5; // 副露のみは重み半分
      const v = d.danger * w;
      if (v > worst.danger || worst.r < 0) worst = { danger: v, reason: d.reason, r: th.r, raw: d.danger };
    }
    return worst;
  };

  // ---------- 相手の読み ----------
  /** 見えている情報から相手の狙いを推測。戻り: [{text, level:'確定'|'濃厚'|'目安'}] */
  MJ.readOpponent = function (game, r) {
    const p = game.pl[r];
    const out = [];
    const seat = game.seatWind(r);
    const n = p.discards.length;
    // 副露から
    for (const m of p.melds) {
      if (m.kind !== 'chi' && isYakuhaiTile(m.t, seat, 0)) {
        const nm = m.t >= 31 ? MJ.tileName(m.t) : (m.t - 27 === seat ? '自風' : '場風') + MJ.tileName(m.t);
        out.push({ text: '役牌「' + nm + '」を鳴いている → 役あり確定。この手は和了できる', level: '確定' });
      }
    }
    if (p.melds.length) {
      const tiles = p.melds.flatMap((m) => m.tiles);
      if (tiles.every((t) => t < 27 && !MJ.isYaochu(t)) && p.discards.some((d) => MJ.isYaochu(d.t)))
        out.push({ text: '副露が全部中張牌で、端牌・字牌を切っている → タンヤオ狙い', level: '濃厚' });
      const suits = new Set(tiles.filter((t) => t < 27).map((t) => Math.floor(t / 9)));
      if (suits.size === 1 && tiles.length >= 6) {
        const su = [...suits][0];
        const off = p.discards.filter((d) => d.t < 27 && Math.floor(d.t / 9) !== su).length;
        if (off >= 3) out.push({ text: ['萬', '筒', '索'][su] + 'の染め手（混一色・清一色）の可能性が高い', level: '濃厚' });
      }
      if (p.melds.length >= 2 && p.melds.every((m) => m.kind !== 'chi')) out.push({ text: 'ポン/カンばかり → 対々和（トイトイ）狙い', level: '目安' });
      if (p.melds.length >= 3) out.push({ text: '副露が3つ → ほぼテンパイ圏。残り手牌が少なく危険', level: '目安' });
    }
    // 河から: 染め手
    if (n >= 8) {
      const bySuit = [0, 0, 0], hon = n - 0;
      let honors = 0;
      for (const d of p.discards) { if (d.t >= 27) honors++; else bySuit[Math.floor(d.t / 9)]++; }
      for (let su = 0; su < 3; su++) {
        const others = n - bySuit[su];
        if (bySuit[su] === 0 && others >= 8 && !p.melds.length)
          out.push({ text: ['萬', '筒', '索'][su] + 'を1枚も切っていない → ' + ['萬', '筒', '索'][su] + 'の染め手（混一色）を狙っているかも', level: '目安' });
      }
      void hon;
    }
    // 河から: 早い巡目の中張牌切り / 端牌切り
    const early = p.discards.slice(0, 6);
    if (early.length >= 5 && early.every((d) => MJ.isYaochu(d.t)))
      out.push({ text: '最初の6打がすべて端牌・字牌 → 中張牌（タンヤオ向きの牌）を残している', level: '目安' });
    // ドラ切り
    const doras = game.indicators.map(MJ.doraOf);
    if (p.discards.some((d) => doras.includes(d.t))) out.push({ text: 'ドラを切っている → 手が進んでいる（テンパイ・好形）可能性', level: '目安' });
    // リーチ
    if (p.riichi) {
      const ri = p.discards.findIndex((d) => d.riichi);
      out.push({ text: 'リーチ（' + (ri + 1) + '打目）。以降はツモ切り。現物・筋で安全を確保する', level: '確定' });
      const after = p.discards.slice(ri + 1).filter((d) => !d.tsumogiri).length;
      void after;
    }
    // 手出し（ツモ切りでない打牌が最近続いている = 手牌を入れ替えている）
    const recent = p.discards.slice(-4);
    if (!p.riichi && recent.length === 4 && recent.every((d) => !d.tsumogiri) && p.melds.length === 0)
      out.push({ text: '直近の4打がすべて手出し → 手牌を整えている最中。テンパイ気配あり', level: '目安' });
    if (!out.length) out.push({ text: 'まだ手がかりが少ない（もう少し捨て牌を見よう）', level: '目安' });
    return out;
  };

  /** 相手の待ちを推測: 現物でない牌のうち、筋・字牌を除いた危険牌の候補（リーチ者向け） */
  MJ.guessWaits = function (game, viewer, r) {
    const out = [];
    for (let t = 0; t < 34; t++) {
      const d = MJ.danger(game, viewer, t, r);
      const vis = game.visible(viewer)[t];
      if (d.danger >= 2.5 && vis < 4) out.push({ t, danger: d.danger });
    }
    return out.sort((a, b) => b.danger - a.danger);
  };
})(typeof window !== 'undefined' ? window : globalThis);
