/* ai.js — CPUの思考（向聴数＋受け入れ＋狙い役＋守備）。相手の手牌は見ない。 */
(function (G) {
  const MJ = (G.MJ = G.MJ || {});

  function discardScore(game, i, opt, plan, riskMode, ownCounts) {
    const d = opt.discard;
    let s = -opt.shanten * 60 + opt.total;
    const doras = game.indicators.map(MJ.doraOf);
    if (doras.includes(d)) s -= 12;
    // 狙い役に沿った切り順（相手から読めるクセになる）
    if (plan.tanyao) { if (MJ.isYaochu(d)) s += 7; else s -= 7; }
    if (plan.honitsu >= 0) { if (d < 27 && Math.floor(d / 9) !== plan.honitsu) s += 9; else if (d < 27) s -= 9; }
    if (plan.yakuhai.includes(d)) s -= 14;
    if (plan.chiitoi && ownCounts[d] >= 2) s -= 6;
    // 守備
    if (riskMode) {
      const sf = MJ.safety(game, i, d);
      const w = riskMode === 'fold' ? 28 : riskMode === 'careful' ? 9 : 3;
      s -= sf.danger * w;
    }
    return s + game.rng() * 1.5;
  }

  function riskModeFor(game, i, shanten) {
    const th = MJ.threats(game, i);
    if (!th.some((t) => t.kind === 'riichi')) return th.length ? (shanten <= 1 ? null : 'careful') : null;
    if (shanten === 0) return 'push';
    if (shanten === 1) return 'careful';
    return 'fold';
  }

  MJ.AI = {
    turn(game, i, options) {
      if (options.tsumo) return { type: 'tsumo' };
      const p = game.pl[i];
      const fixed = p.melds.length;
      const vis = game.visible(i);
      const plan = MJ.handPlan(p.hand, p.melds, game.seatWind(i), 0);
      const opts = MJ.discardOptions(p.hand, fixed, vis).filter((o) => options.discards.includes(o.discard));
      const bestShanten = opts[0].shanten;
      const mode = riskModeFor(game, i, bestShanten);
      let pool = opts;
      if (mode !== 'fold') pool = opts.filter((o) => o.shanten === bestShanten || (bestShanten >= 1 && o.shanten === bestShanten && true));
      if (mode === 'fold') pool = opts.filter((o) => o.shanten <= bestShanten + 2);
      let best = null, bs = -1e9;
      for (const o of pool) {
        const sc = discardScore(game, i, o, plan, mode, p.hand);
        if (sc > bs) { bs = sc; best = o; }
      }
      const useRiichi = options.riichi.includes(best.discard) && best.shanten === 0 && game.wall.length >= 8 && best.total >= 3;
      return { type: 'discard', t: best.discard, riichi: useRiichi };
    },
    react(game, i, opts, t) {
      if (opts.ron) return { type: 'ron' };
      const p = game.pl[i];
      if (p.riichi) return { type: 'pass' };
      const fixed = p.melds.length;
      const vis = game.visible(i);
      const seat = game.seatWind(i);
      const s0 = MJ.shanten(p.hand, fixed);
      const th = MJ.threats(game, i).some((x) => x.kind === 'riichi');
      if (th && s0 >= 2) return { type: 'pass' };
      const evalCall = (use, kind) => MJ.AI.evalCall(game, i, use, kind, t);
      if (opts.pon) {
        const e = evalCall([t, t], 'pon');
        const yakuhai = MJ.isYakuhaiTile(t, seat, 0);
        if (e.secured.length && e.s1 < s0 && (s0 >= 1 || yakuhai)) return { type: 'pon' };
      }
      if (opts.chi) {
        let bestC = null, bs = 99;
        for (const use of opts.chi) {
          const e = evalCall(use, 'chi');
          if (e.secured.length && e.s1 < s0 && s0 >= 2 && e.s1 < bs) { bs = e.s1; bestC = use; }
        }
        if (bestC) return { type: 'chi', use: bestC };
      }
      return { type: 'pass' };
    },
    /** 鳴いた場合の評価: 鳴き後の向聴数 s1 と、確定している役 */
    evalCall(game, i, use, kind, t) {
      const p = game.pl[i];
      const fixed = p.melds.length;
      const hand = p.hand.slice();
      for (const u of use) hand[u]--;
      const meld = { kind, t: kind === 'chi' ? Math.min(t, ...use) : t, tiles: kind === 'chi' ? [t, ...use].sort((a, b) => a - b) : use.map(() => t).concat([t]) };
      const melds = p.melds.concat([meld]);
      const secured = MJ.yakuSecured(hand, melds, game.seatWind(i), 0);
      let s1 = 99;
      for (let d = 0; d < 34; d++) { if (!hand[d]) continue; hand[d]--; s1 = Math.min(s1, MJ.shanten(hand, fixed + 1)); hand[d]++; }
      return { s1, secured };
    },
    decide(req) {
      return req.kind === 'turn' ? MJ.AI.turn(req.game, req.p, req.options) : MJ.AI.react(req.game, req.p, req.opts, req.t);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
