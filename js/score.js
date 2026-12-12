/* score.js — 役・符・点数（DOM非依存）
 * MJ.score(ctx) → null(役なし) | {yaku,yakuman,han,fu,basic,label,...}
 * ctx: { concealed(counts, 和了牌を含む), melds:[{kind,t}], winTile, tsumo, seatWind, roundWind,
 *        riichi, doubleRiichi, ippatsu, haitei, houtei, rinshan, chankan, tenhou, chiihou, dora, ura }
 * meld.kind: 'chi'(t=最小牌)|'pon'|'minkan'|'kakan'|'ankan' */
(function (G) {
  const MJ = (G.MJ = G.MJ || {});
  const WIND = ['東', '南', '西', '北'];
  const DRAGON = { 31: '白', 32: '發', 33: '中' };
  const GREEN = new Set([19, 20, 21, 23, 25, 32]); // 2s3s4s6s8s發

  MJ.doraOf = function (ind) {
    if (ind < 27) return ind - (ind % 9) + ((ind % 9) + 1) % 9;
    if (ind < 31) return 27 + ((ind - 27 + 1) % 4);
    return 31 + ((ind - 31 + 1) % 3);
  };

  function meldToSet(m) {
    if (m.kind === 'chi') return { k: 's', t: m.t, open: true };
    if (m.kind === 'pon') return { k: 'k', t: m.t, open: true };
    return { k: 'q', t: m.t, open: m.kind !== 'ankan' };
  }
  const setTiles = (s) => (s.k === 's' ? [s.t, s.t + 1, s.t + 2] : [s.t, s.t, s.t]);

  function ceil10(x) { return Math.ceil(x / 10) * 10; }
  function ceil100(x) { return Math.ceil(x / 100) * 100; }

  /** 基本点。han/fu → basic、yakuman倍数があれば mult で上書き */
  MJ.basicPoints = function (han, fu, yakumanMult = 0) {
    if (yakumanMult) return 8000 * yakumanMult;
    if (han >= 13) return 8000;
    if (han >= 11) return 6000;
    if (han >= 8) return 4000;
    if (han >= 6) return 3000;
    if (han >= 5) return 2000;
    return Math.min(2000, fu * Math.pow(2, han + 2));
  };
  MJ.limitLabel = function (han, fu, yakumanMult) {
    if (yakumanMult) return yakumanMult >= 2 ? yakumanMult + '倍役満' : '役満';
    if (han >= 13) return '数え役満';
    if (han >= 11) return '三倍満';
    if (han >= 8) return '倍満';
    if (han >= 6) return '跳満';
    if (han >= 5 || MJ.basicPoints(han, fu) >= 2000) return '満貫';
    return '';
  };
  /** 支払い。戻り: {total, ron, tsumoAll(親ツモ時各自), tsumoDealer, tsumoOther} */
  MJ.payments = function (basic, dealer, tsumo, honba = 0) {
    if (!tsumo) {
      const ron = ceil100(basic * (dealer ? 6 : 4)) + 300 * honba;
      return { ron, total: ron };
    }
    if (dealer) {
      const each = ceil100(basic * 2) + 100 * honba;
      return { each, total: each * 3 };
    }
    const fromDealer = ceil100(basic * 2) + 100 * honba;
    const fromOther = ceil100(basic) + 100 * honba;
    return { fromDealer, fromOther, total: fromDealer + fromOther * 2 };
  };

  // ---------- 状況役（全形共通） ----------
  function situational(ctx, closed, list) {
    if (ctx.doubleRiichi) list.push({ id: 'driichi', name: 'ダブル立直', han: 2 });
    else if (ctx.riichi) list.push({ id: 'riichi', name: '立直', han: 1 });
    if ((ctx.riichi || ctx.doubleRiichi) && ctx.ippatsu) list.push({ id: 'ippatsu', name: '一発', han: 1 });
    if (closed && ctx.tsumo) list.push({ id: 'tsumo', name: '門前清自摸和', han: 1 });
    if (ctx.haitei && ctx.tsumo && !ctx.rinshan) list.push({ id: 'haitei', name: '海底摸月', han: 1 });
    if (ctx.houtei && !ctx.tsumo) list.push({ id: 'houtei', name: '河底撈魚', han: 1 });
    if (ctx.rinshan) list.push({ id: 'rinshan', name: '嶺上開花', han: 1 });
    if (ctx.chankan) list.push({ id: 'chankan', name: '搶槓', han: 1 });
  }

  // ---------- 色・牌種ベースの役（通常形・七対子共通） ----------
  function colorYaku(tiles, closed, list, ym) {
    const hasHonor = tiles.some((t) => t >= 27);
    const suits = new Set(tiles.filter((t) => t < 27).map((t) => Math.floor(t / 9)));
    if (tiles.every((t) => t >= 27)) ym.push({ id: 'tsuuiisou', name: '字一色', mult: 1 });
    else if (tiles.every((t) => MJ.isTerminal(t))) ym.push({ id: 'chinroutou', name: '清老頭', mult: 1 });
    if (tiles.every((t) => GREEN.has(t))) ym.push({ id: 'ryuuiisou', name: '緑一色', mult: 1 });
    if (!tiles.some((t) => MJ.isYaochu(t))) list.push({ id: 'tanyao', name: '断幺九', han: 1 });
    if (suits.size === 1) {
      if (hasHonor) list.push({ id: 'honitsu', name: '混一色', han: closed ? 3 : 2 });
      else list.push({ id: 'chinitsu', name: '清一色', han: closed ? 6 : 5 });
    }
  }

  // ---------- 通常形 ----------
  function evalStandard(ctx, sets, pair, place, closed) {
    const ym = [];
    const list = [];
    const tiles = [];
    for (const s of sets) tiles.push(...setTiles(s));
    tiles.push(pair, pair);

    const isConcealedKou = (s) => (s.k === 'k' || s.k === 'q') && !s.open && !s.ronOpen;
    const concealedKou = sets.filter(isConcealedKou).length;
    const kouLike = sets.filter((s) => s.k !== 's');
    const quads = sets.filter((s) => s.k === 'q').length;

    // 役満
    if (closed && concealedKou === 4) ym.push({ id: 'suuankou', name: '四暗刻', mult: place.kind === 'tanki' ? 2 : 1 });
    const dragonK = kouLike.filter((s) => s.t >= 31).length;
    if (dragonK === 3) ym.push({ id: 'daisangen', name: '大三元', mult: 1 });
    const windK = kouLike.filter((s) => s.t >= 27 && s.t <= 30).length;
    if (windK === 4) ym.push({ id: 'daisuushii', name: '大四喜', mult: 1 });
    else if (windK === 3 && pair >= 27 && pair <= 30) ym.push({ id: 'shousuushii', name: '小四喜', mult: 1 });
    if (quads === 4) ym.push({ id: 'suukantsu', name: '四槓子', mult: 1 });
    if (ctx.melds.length === 0) {
      // 九蓮宝燈: 門前・一色・1112345678999+1
      const cc = MJ.countsOf(tiles);
      const suit = tiles[0] < 27 ? Math.floor(tiles[0] / 9) : -1;
      if (suit >= 0 && tiles.every((t) => Math.floor(t / 9) === suit && t < 27) && closed && ctx.melds.length === 0) {
        const base = suit * 9;
        const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
        let ok = true, extra = -1;
        for (let i = 0; i < 9; i++) {
          const d = cc[base + i] - need[i];
          if (d < 0) ok = false;
          else if (d === 1) extra = base + i;
          else if (d > 1) ok = false;
        }
        if (ok && extra >= 0) ym.push({ id: 'chuuren', name: '九蓮宝燈', mult: extra === ctx.winTile && place.junsei ? 2 : 1 });
      }
    }
    if (ctx.tenhou) ym.push({ id: 'tenhou', name: '天和', mult: 1 });
    if (ctx.chiihou) ym.push({ id: 'chiihou', name: '地和', mult: 1 });
    colorYaku(tiles, closed, [], ym); // 役満側(字一色・清老頭・緑一色)のみ使う
    const ymOnly = ym.filter((y, i, a) => a.findIndex((z) => z.id === y.id) === i);
    if (ymOnly.length) return { yakuman: ymOnly, yaku: [], han: 0 };

    // 通常役
    situational(ctx, closed, list);
    const colorList = [];
    colorYaku(tiles, closed, colorList, []);
    list.push(...colorList);

    const seq = sets.filter((s) => s.k === 's');
    // 平和
    const yakuhaiPair = pair >= 31 || pair === 27 + ctx.seatWind || pair === 27 + ctx.roundWind;
    const pinfu = closed && seq.length === 4 && !yakuhaiPair && place.kind === 'ryanmen';
    if (pinfu) list.push({ id: 'pinfu', name: '平和', han: 1 });
    // 一盃口・二盃口
    if (closed) {
      const cnt = {};
      for (const s of seq) cnt[s.t] = (cnt[s.t] || 0) + 1;
      const pairs = Object.values(cnt).reduce((a, v) => a + Math.floor(v / 2), 0);
      if (pairs >= 2) list.push({ id: 'ryanpeikou', name: '二盃口', han: 3 });
      else if (pairs === 1) list.push({ id: 'iipeikou', name: '一盃口', han: 1 });
    }
    // 役牌
    for (const s of kouLike) {
      if (s.t >= 31) list.push({ id: 'yakuhai', name: '役牌 ' + DRAGON[s.t], han: 1 });
      else if (s.t >= 27) {
        const w = s.t - 27;
        if (w === ctx.seatWind) list.push({ id: 'yakuhai', name: '自風 ' + WIND[w], han: 1 });
        if (w === ctx.roundWind) list.push({ id: 'yakuhai', name: '場風 ' + WIND[w], han: 1 });
      }
    }
    // 三色同順・一気通貫
    const seqSet = new Set(seq.map((s) => s.t));
    for (let n = 0; n < 7; n++) {
      if (seqSet.has(n) && seqSet.has(n + 9) && seqSet.has(n + 18)) { list.push({ id: 'sanshoku', name: '三色同順', han: closed ? 2 : 1 }); break; }
    }
    for (let su = 0; su < 3; su++) {
      if (seqSet.has(su * 9) && seqSet.has(su * 9 + 3) && seqSet.has(su * 9 + 6)) { list.push({ id: 'ittsu', name: '一気通貫', han: closed ? 2 : 1 }); break; }
    }
    // 混全帯幺九・純全帯幺九・混老頭
    const seqYao = (s) => s.t % 9 === 0 || s.t % 9 === 6;
    const allYao = sets.every((s) => (s.k === 's' ? seqYao(s) : MJ.isYaochu(s.t))) && MJ.isYaochu(pair);
    const hasHonor = tiles.some((t) => t >= 27);
    if (allYao && seq.length > 0) {
      if (hasHonor) list.push({ id: 'chanta', name: '混全帯幺九', han: closed ? 2 : 1 });
      else list.push({ id: 'junchan', name: '純全帯幺九', han: closed ? 3 : 2 });
    }
    if (seq.length === 0 && tiles.every((t) => MJ.isYaochu(t)) && hasHonor && tiles.some((t) => t < 27)) list.push({ id: 'honroutou', name: '混老頭', han: 2 });
    if (seq.length === 0) list.push({ id: 'toitoi', name: '対々和', han: 2 });
    if (concealedKou === 3) list.push({ id: 'sanankou', name: '三暗刻', han: 2 });
    for (let n = 0; n < 9; n++) {
      if (kouLike.some((s) => s.t === n) && kouLike.some((s) => s.t === n + 9) && kouLike.some((s) => s.t === n + 18)) { list.push({ id: 'sanshokuD', name: '三色同刻', han: 2 }); break; }
    }
    if (quads === 3) list.push({ id: 'sankantsu', name: '三槓子', han: 2 });
    if (dragonK === 2 && pair >= 31) list.push({ id: 'shousangen', name: '小三元', han: 2 });

    // 符
    let fu;
    if (pinfu) fu = ctx.tsumo ? 20 : 30;
    else {
      fu = 20;
      if (closed && !ctx.tsumo) fu += 10;
      if (ctx.tsumo) fu += 2;
      if (pair >= 31) fu += 2;
      if (pair === 27 + ctx.seatWind) fu += 2;
      if (pair === 27 + ctx.roundWind) fu += 2;
      if (place.kind === 'tanki' || place.kind === 'kanchan' || place.kind === 'penchan') fu += 2;
      for (const s of kouLike) {
        const yao = MJ.isYaochu(s.t);
        const open = s.open || s.ronOpen;
        let f = yao ? 4 : 2; // 明刻
        if (!open) f *= 2; // 暗刻
        if (s.k === 'q') f *= 4;
        fu += f;
      }
      fu = ceil10(fu);
      if (fu === 20) fu = 30; // 鳴いた平和形のロンは30符
    }
    return { yakuman: [], yaku: list, fu, pinfu };
  }

  // ---------- 七対子・国士 ----------
  function evalChiitoi(ctx) {
    const list = [];
    const ym = [];
    const tiles = MJ.listOf(ctx.concealed);
    if (ctx.tenhou) ym.push({ id: 'tenhou', name: '天和', mult: 1 });
    if (ctx.chiihou) ym.push({ id: 'chiihou', name: '地和', mult: 1 });
    colorYaku(tiles, true, list, ym);
    if (ym.length) return { yakuman: ym, yaku: [], han: 0 };
    situational(ctx, true, list);
    list.push({ id: 'chiitoi', name: '七対子', han: 2 });
    if (tiles.every((t) => MJ.isYaochu(t))) list.push({ id: 'honroutou', name: '混老頭', han: 2 });
    return { yakuman: [], yaku: list, fu: 25 };
  }
  function evalKokushi(ctx) {
    const ym = [{ id: 'kokushi', name: ctx.concealed[ctx.winTile] === 2 ? '国士無双十三面' : '国士無双', mult: ctx.concealed[ctx.winTile] === 2 ? 2 : 1 }];
    if (ctx.tenhou) ym.push({ id: 'tenhou', name: '天和', mult: 1 });
    if (ctx.chiihou) ym.push({ id: 'chiihou', name: '地和', mult: 1 });
    return { yakuman: ym, yaku: [], han: 0 };
  }

  function finalize(ctx, r) {
    const dealer = ctx.seatWind === 0;
    let han = 0, mult = 0;
    for (const y of r.yaku) han += y.han;
    for (const y of r.yakuman) mult += y.mult;
    if (!mult && han === 0) return null; // 役なし（ドラは役ではない）
    const dora = ctx.dora || 0;
    const ura = ctx.riichi || ctx.doubleRiichi ? ctx.ura || 0 : 0;
    const doraList = [];
    if (!mult) {
      if (dora) { han += dora; doraList.push({ id: 'dora', name: 'ドラ', han: dora }); }
      if (ura) { han += ura; doraList.push({ id: 'ura', name: '裏ドラ', han: ura }); }
    }
    const fu = r.fu || 0;
    const basic = MJ.basicPoints(han, fu, mult);
    return {
      yaku: r.yaku.concat(doraList), yakuman: r.yakuman, han, fu, mult, basic,
      label: MJ.limitLabel(han, fu, mult), dealer,
      pay: MJ.payments(basic, dealer, ctx.tsumo, ctx.honba || 0),
    };
  }

  MJ.score = function (ctx) {
    ctx = Object.assign({ melds: [], dora: 0, ura: 0 }, ctx);
    const fixed = ctx.melds.length;
    const closed = ctx.melds.every((m) => m.kind === 'ankan');
    const c = ctx.concealed;
    const cands = [];
    const push = (r) => { const f = finalize(ctx, r); if (f) cands.push(f); };

    if (fixed === 0) {
      if (MJ.isKokushi(c)) push(evalKokushi(ctx));
      else if (MJ.isChiitoi(c)) push(evalChiitoi(ctx));
    }
    const meldSets = ctx.melds.map(meldToSet);
    for (const d of MJ.decompose(c.slice(), fixed)) {
      const sets0 = d.sets.map((s) => ({ k: s.k, t: s.t, open: false }));
      const placements = [];
      if (d.pair === ctx.winTile) placements.push({ kind: 'tanki' });
      sets0.forEach((s, i) => {
        if (s.k === 'k' && s.t === ctx.winTile) placements.push({ kind: 'shanpon', i });
        if (s.k === 's' && ctx.winTile >= s.t && ctx.winTile <= s.t + 2) {
          const pos = ctx.winTile - s.t;
          let kind = 'ryanmen';
          if (pos === 1) kind = 'kanchan';
          else if (pos === 0 && s.t % 9 === 6) kind = 'penchan';
          else if (pos === 2 && s.t % 9 === 0) kind = 'penchan';
          placements.push({ kind, i });
        }
      });
      for (const pl of placements) {
        const sets = sets0.map((s) => Object.assign({}, s));
        if (pl.kind === 'shanpon' && !ctx.tsumo) sets[pl.i].ronOpen = true;
        const place = { kind: pl.kind };
        if (ctx.melds.length === 0) {
          const before = c.slice(); before[ctx.winTile]--;
          const su = ctx.winTile < 27 ? Math.floor(ctx.winTile / 9) : -1;
          const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
          if (su >= 0 && need.every((v, i) => before[su * 9 + i] === v)) place.junsei = true;
        }
        push(evalStandard(ctx, sets.concat(meldSets), d.pair, place, closed));
      }
    }
    if (!cands.length) return null;
    cands.sort((a, b) => b.basic - a.basic || b.han - a.han || b.fu - a.fu);
    return cands[0];
  };
})(typeof window !== 'undefined' ? window : globalThis);
