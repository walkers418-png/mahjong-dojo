/* game.js — 対局の進行（DOM非依存・同期ステートマシン）
 * 未実装ルール: 四風連打/四家立直/四槓散了/九種九牌の途中流局、三家和（頭ハネのみ）、流し満貫、パオ。
 * カンドラは槓の直後にめくる。 */
(function (G) {
  const MJ = (G.MJ = G.MJ || {});
  const START_POINTS = 25000;
  const WALL_LAST_RIICHI = 4; // リーチには山に4枚以上必要

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  MJ.makeRng = mulberry32;

  class Game {
    constructor(opts = {}) {
      this.rng = opts.rng || Math.random;
      this.points = [START_POINTS, START_POINTS, START_POINTS, START_POINTS];
      this.dealer = 0; // 親の席
      this.round = 0; // 東1〜4局 = 0..3
      this.honba = 0;
      this.sticks = 0; // 場に出ているリーチ棒の本数
      this.over = false;
      this.hands = 0;
    }

    seatWind(i) { return (i - this.dealer + 4) % 4; }

    // ---------- 局の開始 ----------
    startHand() {
      const wall = [];
      for (let t = 0; t < 34; t++) for (let k = 0; k < 4; k++) wall.push(t);
      for (let i = wall.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [wall[i], wall[j]] = [wall[j], wall[i]];
      }
      this.dead = wall.splice(-14); // 0-3 嶺上 / 4.. 表示牌(4,6,8,10,12)と裏(5,7,9,11,13)
      this.wall = wall;
      this.kanCount = 0;
      this.pl = [0, 1, 2, 3].map(() => ({
        hand: new Array(34).fill(0), melds: [], discards: [], riichi: false, doubleRiichi: false,
        ippatsu: false, tempFuriten: false, riichiFuriten: false, drawn: null, kuikae: [], riichiPending: false,
      }));
      for (let r = 0; r < 13; r++) for (let i = 0; i < 4; i++) this.pl[i].hand[this.wall.pop()]++;
      this.turn = this.dealer;
      this.phase = 'draw';
      this.anyCall = false;
      this.done = false;
      this.result = null;
      this.react = null;
      this.rinshanFlag = false;
      this.lastDiscard = null;
      this.discSeq = 0;
      this.log = [];
      this.hands++;
    }

    get indicators() { const n = 1 + this.kanCount; const out = []; for (let i = 0; i < n; i++) out.push(this.dead[4 + 2 * i]); return out; }
    get uraIndicators() { const n = 1 + this.kanCount; const out = []; for (let i = 0; i < n; i++) out.push(this.dead[5 + 2 * i]); return out; }

    ev(type, data) { this.log.push(Object.assign({ type }, data)); }

    /** プレイヤー i から見えている牌の枚数（自分の手牌・全員の河・副露・ドラ表示牌） */
    visible(i) {
      const v = this.pl[i].hand.slice();
      for (const q of this.pl) {
        for (const d of q.discards) if (!d.called) v[d.t]++;
        for (const m of q.melds) for (const t of m.tiles) v[t]++;
      }
      for (const t of this.indicators) v[t]++;
      return v;
    }
    isClosed(i) { return this.pl[i].melds.every((m) => m.kind === 'ankan'); }
    fixedCount(i) { return this.pl[i].melds.length; }

    // ---------- 和了判定 ----------
    doraCount(i, extraTile, list) {
      const p = this.pl[i];
      const c = p.hand.slice();
      if (extraTile != null) c[extraTile]++;
      for (const m of p.melds) for (const t of m.tiles) c[t]++;
      let n = 0;
      for (const ind of list) n += c[MJ.doraOf(ind)];
      return n;
    }
    buildCtx(i, winTile, tsumo, extra = {}) {
      const p = this.pl[i];
      const concealed = p.hand.slice();
      if (!tsumo) concealed[winTile]++;
      const first = !this.anyCall && p.discards.length === 0;
      return Object.assign({
        concealed, melds: p.melds.map((m) => ({ kind: m.kind, t: m.t })), winTile, tsumo,
        seatWind: this.seatWind(i), roundWind: 0, riichi: p.riichi && !p.doubleRiichi, doubleRiichi: p.doubleRiichi,
        ippatsu: p.ippatsu, haitei: tsumo && this.wall.length === 0, houtei: !tsumo && this.wall.length === 0,
        rinshan: tsumo && this.rinshanFlag, chankan: false,
        tenhou: tsumo && first && i === this.dealer, chiihou: tsumo && first && i !== this.dealer,
        dora: this.doraCount(i, tsumo ? null : winTile, this.indicators),
        ura: p.riichi ? this.doraCount(i, tsumo ? null : winTile, this.uraIndicators) : 0,
        honba: this.honba,
      }, extra);
    }
    isFuriten(i) {
      const p = this.pl[i];
      if (p.tempFuriten || p.riichiFuriten) return true;
      const w = MJ.waits(p.hand, p.melds.length);
      return p.discards.some((d) => w.includes(d.t));
    }
    canRon(i, t, extra = {}) {
      const p = this.pl[i];
      if (this.isFuriten(i)) return null;
      const c = p.hand.slice(); c[t]++;
      if (!MJ.isAgari(c, p.melds.length)) return null;
      return MJ.score(this.buildCtx(i, t, false, extra));
    }

    // ---------- 自分の手番 ----------
    draw() {
      if (this.phase !== 'draw') throw new Error('not draw phase');
      if (this.wall.length === 0) return this.exhaust();
      const p = this.pl[this.turn];
      const t = this.wall.pop();
      p.hand[t]++; p.drawn = t;
      this.rinshanFlag = false;
      this.phase = 'discard';
      this.ev('draw', { p: this.turn, t });
    }
    drawRinshan() {
      const p = this.pl[this.turn];
      const t = this.dead[this.kanCount - 1];
      this.dead[this.kanCount - 1] = null; // 引いた嶺上牌の跡
      this.dead.push(this.wall.pop()); // 山の末尾が王牌へ移る（牌の総数を保つ）
      p.hand[t]++; p.drawn = t;
      this.rinshanFlag = true;
      this.phase = 'discard';
      this.ev('rinshan', { p: this.turn, t });
    }
    /** 現在の手番で可能な行動 */
    options() {
      const i = this.turn, p = this.pl[i];
      const opt = { tsumo: false, discards: [], riichi: [], ankan: [], kakan: [] };
      if (p.drawn == null && !p.hand.some((x) => x)) return opt;
      const fixed = p.melds.length;
      if (p.drawn != null && MJ.isAgari(p.hand, fixed) && MJ.score(this.buildCtx(i, p.drawn, true))) opt.tsumo = true;
      if (p.riichi) opt.discards = [p.drawn];
      else {
        const all = []; for (let t = 0; t < 34; t++) if (p.hand[t] > 0) all.push(t);
        const allowed = all.filter((t) => !p.kuikae.includes(t));
        opt.discards = allowed.length ? allowed : all;
      }
      if (!p.riichi && this.isClosed(i) && this.points[i] >= 1000 && this.wall.length >= WALL_LAST_RIICHI) {
        for (const t of opt.discards) {
          p.hand[t]--;
          const w = MJ.waits(p.hand, fixed);
          p.hand[t]++;
          if (w.length) opt.riichi.push(t);
        }
      }
      // 暗槓・加槓はツモ牌を持っている時だけ（ポン・チーの直後は不可）
      if (p.drawn != null && this.kanCount < 4 && this.wall.length > 0) {
        for (let t = 0; t < 34; t++) {
          if (p.hand[t] === 4) {
            if (!p.riichi) opt.ankan.push(t);
            else if (t === p.drawn && this.ankanKeepsWaits(i, t)) opt.ankan.push(t);
          }
          if (!p.riichi && p.hand[t] > 0 && p.melds.some((m) => m.kind === 'pon' && m.t === t)) opt.kakan.push(t);
        }
      }
      return opt;
    }
    ankanKeepsWaits(i, t) {
      const p = this.pl[i];
      p.hand[t]--; // ツモ牌を除いた13枚
      const before = MJ.waits(p.hand, p.melds.length).join(',');
      p.hand[t] -= 3;
      const after = MJ.waits(p.hand, p.melds.length + 1).join(',');
      p.hand[t] += 3; p.hand[t]++;
      return before === after && before !== '';
    }

    act(a) {
      if (this.phase !== 'discard') throw new Error('not discard phase');
      const i = this.turn, p = this.pl[i];
      const opt = this.options();
      if (a.type === 'tsumo') {
        if (!opt.tsumo) throw new Error('cannot tsumo');
        return this.winTsumo(i);
      }
      if (a.type === 'ankan') {
        if (!opt.ankan.includes(a.t)) throw new Error('cannot ankan');
        p.hand[a.t] -= 4;
        p.melds.push({ kind: 'ankan', t: a.t, tiles: [a.t, a.t, a.t, a.t], from: null });
        this.afterKan(i, 'ankan', a.t);
        return;
      }
      if (a.type === 'kakan') {
        if (!opt.kakan.includes(a.t)) throw new Error('cannot kakan');
        const rons = [];
        for (let k = 1; k <= 3; k++) {
          const q = (i + k) % 4;
          const s = this.canRon(q, a.t, { chankan: true });
          if (s) rons.push({ q, score: s });
        }
        if (rons.length) {
          this.react = { type: 'chankan', t: a.t, from: i, opts: Object.fromEntries(rons.map((r) => [r.q, { ron: r.score }])) };
          this.phase = 'react';
          return;
        }
        this.execKakan(i, a.t);
        return;
      }
      if (a.type !== 'discard') throw new Error('bad action');
      if (!opt.discards.includes(a.t)) throw new Error('illegal discard ' + a.t);
      if (a.riichi && !opt.riichi.includes(a.t)) throw new Error('illegal riichi');
      this.doDiscard(i, a.t, !!a.riichi);
    }
    execKakan(i, t) {
      const p = this.pl[i];
      const m = p.melds.find((x) => x.kind === 'pon' && x.t === t);
      p.hand[t]--;
      m.kind = 'kakan'; m.tiles = [t, t, t, t];
      this.afterKan(i, 'kakan', t);
    }
    afterKan(i, kind, t) {
      this.kanCount++;
      this.anyCall = true;
      for (const q of this.pl) q.ippatsu = false;
      this.ev(kind, { p: i, t });
      this.pl[i].drawn = null;
      this.drawRinshan();
    }
    doDiscard(i, t, riichi) {
      const p = this.pl[i];
      const first = !this.anyCall && p.discards.length === 0;
      p.hand[t]--;
      const d = { t, tsumogiri: t === p.drawn, riichi, called: false, seq: this.discSeq++ };
      p.discards.push(d);
      p.drawn = null; p.kuikae = []; p.tempFuriten = false; p.ippatsu = false;
      if (riichi) { p.riichi = true; p.doubleRiichi = first; p.ippatsu = true; p.riichiPending = true; }
      this.rinshanFlag = false;
      this.lastDiscard = { t, p: i, d };
      this.ev('discard', { p: i, t, riichi });
      // 他家の反応を集める
      const opts = {};
      for (let k = 1; k <= 3; k++) {
        const q = (i + k) % 4, qp = this.pl[q];
        const o = {};
        const r = this.canRon(q, t, {});
        if (r) o.ron = r;
        if (!qp.riichi && this.wall.length > 0) {
          if (qp.hand[t] >= 2) o.pon = true;
          if (qp.hand[t] >= 3 && this.kanCount < 4) o.minkan = true;
          if (k === 1 && t < 27) {
            const ch = [];
            const n = t % 9, h = qp.hand;
            if (n >= 2 && h[t - 2] && h[t - 1]) ch.push([t - 2, t - 1]);
            if (n >= 1 && n <= 7 && h[t - 1] && h[t + 1]) ch.push([t - 1, t + 1]);
            if (n <= 6 && h[t + 1] && h[t + 2]) ch.push([t + 1, t + 2]);
            if (ch.length) o.chi = ch;
          }
        }
        if (Object.keys(o).length) opts[q] = o;
      }
      if (Object.keys(opts).length) {
        this.react = { type: 'discard', t, from: i, opts };
        this.phase = 'react';
      } else this.finishDiscard();
    }
    finishDiscard() {
      const { p: i } = this.lastDiscard;
      const p = this.pl[i];
      if (p.riichiPending) { p.riichiPending = false; this.points[i] -= 1000; this.sticks++; this.ev('riichi', { p: i }); }
      this.react = null;
      this.turn = (i + 1) % 4;
      this.phase = 'draw';
    }

    // ---------- 反応の解決 ----------
    /** responses: {席: {type:'ron'|'pon'|'minkan'|'chi'|'pass', use:[tile,tile]}} */
    respond(responses) {
      if (this.phase !== 'react') throw new Error('not react phase');
      const R = this.react;
      const from = R.from;
      const order = [1, 2, 3].map((k) => (from + k) % 4).filter((q) => R.opts[q]);
      const get = (q) => responses[q] || { type: 'pass' };
      // 1. ロン（頭ハネ）
      const ronner = order.find((q) => get(q).type === 'ron' && R.opts[q].ron);
      if (ronner != null) {
        for (const q of order) if (q !== ronner && R.opts[q].ron) this.passedRon(q);
        if (R.type === 'chankan') {
          this.winRon(ronner, R.t, from, { chankan: true });
        } else this.winRon(ronner, R.t, from, {});
        return;
      }
      for (const q of order) if (R.opts[q].ron) this.passedRon(q);
      if (R.type === 'chankan') { this.react = null; this.execKakan(from, R.t); return; }
      // 2. ポン・大明槓
      for (const q of order) {
        const a = get(q);
        if (a.type === 'minkan' && R.opts[q].minkan) return this.callMeld(q, 'minkan');
        if (a.type === 'pon' && R.opts[q].pon) return this.callMeld(q, 'pon');
      }
      // 3. チー
      for (const q of order) {
        const a = get(q);
        if (a.type === 'chi' && R.opts[q].chi) {
          const use = R.opts[q].chi.find((u) => a.use && u[0] === a.use[0] && u[1] === a.use[1]) || R.opts[q].chi[0];
          return this.callMeld(q, 'chi', use);
        }
      }
      this.finishDiscard();
    }
    passedRon(q) {
      const p = this.pl[q];
      if (p.riichi) p.riichiFuriten = true; else p.tempFuriten = true;
    }
    callMeld(q, kind, use) {
      const R = this.react, t = R.t, from = R.from;
      const p = this.pl[q];
      // 河の牌を「鳴かれた」扱いにする
      this.lastDiscard.d.called = true;
      // リーチ宣言牌が鳴かれても供託は成立
      const fp = this.pl[from];
      if (fp.riichiPending) { fp.riichiPending = false; this.points[from] -= 1000; this.sticks++; this.ev('riichi', { p: from }); }
      this.anyCall = true;
      for (const x of this.pl) x.ippatsu = false;
      let meld;
      if (kind === 'pon') { p.hand[t] -= 2; meld = { kind, t, tiles: [t, t, t], from }; }
      else if (kind === 'minkan') { p.hand[t] -= 3; meld = { kind, t, tiles: [t, t, t, t], from }; }
      else {
        for (const u of use) p.hand[u]--;
        const tiles = [t, use[0], use[1]].sort((a, b) => a - b);
        meld = { kind: 'chi', t: tiles[0], tiles, from, called: t };
      }
      p.melds.push(meld);
      this.react = null;
      this.turn = q;
      this.ev(kind, { p: q, t, from });
      if (kind === 'minkan') { this.kanCount++; p.drawn = null; this.drawRinshan(); return; }
      // 喰い替え禁止
      p.kuikae = [t];
      if (kind === 'chi') {
        const lo = meld.tiles[0];
        if (t === lo && lo % 9 <= 5) p.kuikae.push(lo + 3);
        else if (t === lo + 2 && lo % 9 >= 1) p.kuikae.push(lo - 1);
      }
      p.drawn = null;
      this.phase = 'discard';
    }

    // ---------- 和了・流局 ----------
    winTsumo(i) {
      const p = this.pl[i];
      const t = p.drawn;
      const s = MJ.score(this.buildCtx(i, t, true));
      const d = [0, 0, 0, 0];
      if (s.dealer) { for (let q = 0; q < 4; q++) if (q !== i) { d[q] -= s.pay.each; d[i] += s.pay.each; } }
      else for (let q = 0; q < 4; q++) if (q !== i) { const v = q === this.dealer ? s.pay.fromDealer : s.pay.fromOther; d[q] -= v; d[i] += v; }
      this.finishWin(i, null, 'tsumo', s, d, t);
    }
    winRon(i, t, from, extra) {
      const s = this.canRon(i, t, extra);
      if (!s) throw new Error('ron not valid');
      const d = [0, 0, 0, 0];
      d[from] -= s.pay.ron; d[i] += s.pay.ron;
      // 槓の場合は暗槓への搶槓は想定しない
      this.finishWin(i, from, 'ron', s, d, t);
    }
    finishWin(i, from, kind, s, deltas, tile) {
      // 供託・リーチ棒
      deltas[i] += this.sticks * 1000;
      const sticksWon = this.sticks; this.sticks = 0;
      // 保留中のリーチ棒（ロンされた打牌でのリーチは不成立）
      const handsSnapshot = this.pl.map((p) => ({ hand: p.hand.slice(), melds: p.melds.map((m) => Object.assign({}, m)), riichi: p.riichi }));
      if (kind === 'ron') {
        const fp = this.pl[from]; if (fp.riichiPending) { fp.riichiPending = false; fp.riichi = false; fp.doubleRiichi = false; }
      }
      for (let q = 0; q < 4; q++) this.points[q] += deltas[q];
      this.done = true;
      this.result = { kind, winner: i, from, score: s, deltas, tile, sticksWon, hands: handsSnapshot, indicators: this.indicators.slice(), ura: this.pl[i].riichi ? this.uraIndicators.slice() : [] };
      this.ev('win', { p: i, from, kind });
    }
    exhaust() {
      const tenpai = [0, 1, 2, 3].map((i) => this.isTenpai(i));
      const n = tenpai.filter(Boolean).length;
      const d = [0, 0, 0, 0];
      if (n > 0 && n < 4) {
        const get = 3000 / n, pay = 3000 / (4 - n);
        for (let i = 0; i < 4; i++) d[i] = tenpai[i] ? get : -pay;
      }
      for (let q = 0; q < 4; q++) this.points[q] += d[q];
      this.done = true;
      this.phase = 'end';
      this.result = { kind: 'draw', tenpai, deltas: d, hands: this.pl.map((p) => ({ hand: p.hand.slice(), melds: p.melds.map((m) => Object.assign({}, m)), riichi: p.riichi })) };
      this.ev('draw-end', {});
    }
    isTenpai(i) {
      const p = this.pl[i];
      return MJ.waits(p.hand, p.melds.length).length > 0;
    }

    // ---------- 次局 ----------
    nextHand() {
      const r = this.result;
      let renchan = false;
      if (r.kind === 'draw') { renchan = r.tenpai[this.dealer]; this.honba++; }
      else if (r.winner === this.dealer) { renchan = true; this.honba++; }
      else this.honba = 0;
      if (this.points.some((x) => x < 0)) { this.over = true; return; }
      if (renchan && this.round === 3 && r.kind !== 'draw') {
        const top = Math.max(...this.points);
        if (this.points[this.dealer] === top) { this.over = true; return; } // アガリ止め
      }
      if (!renchan) {
        this.dealer = (this.dealer + 1) % 4;
        this.round++;
        if (this.round >= 4) { this.over = true; }
      }
      if (this.over) {
        // 残った供託はトップへ
        let top = 0; for (let i = 1; i < 4; i++) if (this.points[i] > this.points[top]) top = i;
        this.points[top] += this.sticks * 1000; this.sticks = 0;
      }
    }
    roundName() { return '東' + (this.round + 1) + '局' + (this.honba ? ' ' + this.honba + '本場' : ''); }
  }
  MJ.Game = Game;

  /** 1局を最後まで進める。decide(req) が行動を返す（Promise可）。req: {kind:'turn'|'react', p, ...} */
  MJ.playHand = async function (game, decide, onStep) {
    game.startHand();
    if (onStep) await onStep(game);
    let guard = 0;
    while (!game.done) {
      if (++guard > 5000) throw new Error('hand did not terminate');
      if (game.phase === 'draw') game.draw();
      else if (game.phase === 'discard') {
        const a = await decide({ kind: 'turn', p: game.turn, options: game.options(), game });
        game.act(a);
      } else if (game.phase === 'react') {
        const res = {};
        for (const q of Object.keys(game.react.opts)) res[q] = await decide({ kind: 'react', p: +q, opts: game.react.opts[q], t: game.react.t, from: game.react.from, game });
        game.respond(res);
      } else break;
      if (onStep) await onStep(game);
    }
    return game.result;
  };
})(typeof window !== 'undefined' ? window : globalThis);
