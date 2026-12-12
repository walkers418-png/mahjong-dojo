/* assist.js — 学習アシスタント（打牌候補の評価・狙える役・テンパイ解析・鳴きの助言）
 * すべての助言は「目安」。最終判断は自分で行う（相手の手牌は一切使わない）。 */
(function (G) {
  const MJ = (G.MJ = G.MJ || {});
  const SUIT = ['萬', '筒', '索'];
  const WIND = ['東', '南', '西', '北'];
  const uniq = (a) => Array.from(new Set(a));

  MJ.shantenLabel = (s) => (s < 0 ? '和了形' : s === 0 ? 'テンパイ' : s + '向聴（あと' + s + '枚で聴牌）');

  // ---------- 狙える役 ----------
  /** 手牌(+副露)から、いま狙える役とその進み具合。unneeded=その役を狙うなら不要な牌 */
  MJ.yakuTargets = function (counts, melds, seat = 0, round = 0) {
    const c = counts.slice();
    const mc = new Array(34).fill(0);
    for (const m of melds) for (const t of m.tiles) mc[t]++;
    const all = c.map((v, i) => v + mc[i]);
    const closed = melds.every((m) => m.kind === 'ankan');
    const list = [];
    const handTiles = (pred) => { const out = []; for (let t = 0; t < 34; t++) if (c[t] && pred(t)) out.push(t); return out; };
    const total = MJ.sum(all);

    // 役牌
    for (let t = 27; t < 34; t++) {
      if (!MJ.isYakuhaiTile(t, seat, round)) continue;
      const nm = t >= 31 ? MJ.tileName(t) : (t - 27 === seat ? '自風' : '') + (t - 27 === round ? '場風' : '') + MJ.tileName(t);
      if (mc[t] >= 3) list.push({ id: 'yakuhai', name: '役牌（' + nm + '）', han: 1, score: 100, note: '副露済みで1翻確定', unneeded: [] });
      else if (c[t] >= 3) list.push({ id: 'yakuhai', name: '役牌（' + nm + '）', han: 1, score: 100, note: '刻子で1翻確定', unneeded: [] });
      else if (c[t] === 2) list.push({ id: 'yakuhai', name: '役牌（' + nm + '）', han: 1, score: 60, note: 'あと1枚（ポンでも可）で1翻', unneeded: [] });
    }
    // タンヤオ: 么九牌が少なく、しかも他の牌とつながっていない（切っても形が崩れない）ときだけ提案する
    const yaochuAll = [];
    for (let t = 0; t < 34; t++) if (MJ.isYaochu(t) && all[t]) yaochuAll.push(t);
    const yaoCount = yaochuAll.reduce((a, t) => a + all[t], 0);
    const holdsYakuhaiPair = list.some((l) => l.id === 'yakuhai');
    if (!holdsYakuhaiPair && !melds.some((m) => m.tiles.some((t) => MJ.isYaochu(t)))) {
      const isolatedYao = handTiles((t) => MJ.isYaochu(t) && (tileRole(c, t).startsWith('浮き') || tileRole(c, t).startsWith('字牌の単独')));
      const isoN = isolatedYao.reduce((a, t) => a + c[t], 0);
      if (yaoCount === 0) list.push({ id: 'tanyao', name: 'タンヤオ（断幺九）', han: 1, score: 90, note: '么九牌がなく成立済み（待ちも2〜8なら）', unneeded: [] });
      else if (yaoCount <= 4 && total >= 11 && isoN >= yaoCount - 1) list.push({ id: 'tanyao', name: 'タンヤオ（断幺九）', han: 1, score: 70 - yaoCount * 6, note: '1・9・字牌があと' + yaoCount + '枚。切っていけば成立（鳴いてもOK）', unneeded: isolatedYao });
    }
    // 混一色・清一色
    for (let su = 0; su < 3; su++) {
      const off = [];
      let offN = 0;
      for (let t = 0; t < 34; t++) { if (!c[t]) continue; if (t < 27 && Math.floor(t / 9) !== su) { off.push(t); offN += c[t]; } }
      let offAll = 0;
      for (let t = 0; t < 27; t++) if (Math.floor(t / 9) !== su) offAll += all[t];
      const honors = all.slice(27).reduce((a, b) => a + b, 0);
      if (offAll <= 4 && total - offAll >= 9) {
        const pure = honors === 0 && offAll === 0;
        list.push({
          id: pure ? 'chinitsu' : 'honitsu', name: pure ? '清一色（' + SUIT[su] + '）' : '混一色（' + SUIT[su] + '）', han: pure ? (closed ? 6 : 5) : (closed ? 3 : 2),
          score: 80 - offAll * 7, note: pure ? '他の色が無く成立形' : '他の色があと' + offAll + '枚。捨てれば' + SUIT[su] + '＋字牌の染め手', unneeded: off,
        });
      }
    }
    // 七対子
    if (closed && melds.length === 0) {
      let pairs = 0; for (let t = 0; t < 34; t++) if (c[t] >= 2) pairs++;
      if (pairs >= 4) list.push({ id: 'chiitoi', name: '七対子', han: 2, score: 30 + pairs * 8, note: '対子が' + pairs + '組。あと' + (7 - pairs) + '組で聴牌', unneeded: handTiles((t) => c[t] === 1).slice(0, 0) });
    }
    // 対々和
    {
      let groups = 0; for (let t = 0; t < 34; t++) if (all[t] >= 2) groups++;
      const hasSeq = melds.some((m) => m.kind === 'chi');
      if (!hasSeq && groups >= 4 && melds.length >= 1) list.push({ id: 'toitoi', name: '対々和', han: 2, score: 25 + groups * 7, note: '対子・刻子が' + groups + '組。ポンしやすい形', unneeded: [] });
    }
    // 一気通貫・三色同順（部分一致）
    for (let su = 0; su < 3; su++) {
      let present = 0; const have = [];
      for (const b of [0, 3, 6]) { let n = 0; for (let k = 0; k < 3; k++) if (all[su * 9 + b + k]) n++; present += n; have.push(n); }
      if (present >= 7 && have.every((x) => x >= 2)) list.push({ id: 'ittsu', name: '一気通貫（' + SUIT[su] + '）', han: closed ? 2 : 1, score: 40 + present * 4, note: '123・456・789がほぼ揃っている', unneeded: [] });
    }
    for (let n = 0; n < 7; n++) {
      const have = [0, 1, 2].map((su) => [0, 1, 2].filter((k) => all[su * 9 + n + k]).length);
      if (have.every((x) => x >= 2)) list.push({ id: 'sanshoku', name: '三色同順（' + (n + 1) + (n + 2) + (n + 3) + '）', han: closed ? 2 : 1, score: 35 + have.reduce((a, b) => a + b, 0) * 4, note: '3色で' + (n + 1) + (n + 2) + (n + 3) + 'の形がほぼ揃っている', unneeded: [] });
    }
    list.sort((a, b) => b.score - a.score);
    return list.slice(0, 5);
  };

  // ---------- テンパイ解析 ----------
  /** 13枚（打牌後）のテンパイ状態を解析。hand=打牌後の枚数配列。実際の和了点を各待ちで計算 */
  MJ.tenpaiInfo = function (game, i, afterCounts) {
    const p = game.pl[i];
    const fixed = p.melds.length;
    const waits = MJ.waits(afterCounts, fixed);
    if (!waits.length) return null;
    const vis = game.visible(i);
    const mine = new Set(p.discards.map((d) => d.t));
    const saved = p.hand;
    const out = [];
    try {
      p.hand = afterCounts.slice();
      for (const w of waits) {
        const left = Math.max(0, 4 - vis[w]);
        const ron = MJ.score(game.buildCtx(i, w, false, { ura: 0 }));
        const hand2 = afterCounts.slice(); hand2[w]++;
        p.hand = hand2;
        const tsumo = MJ.score(game.buildCtx(i, w, true, { ura: 0 }));
        p.hand = afterCounts.slice();
        let riichi = null;
        if (game.isClosed(i) && !p.riichi) riichi = MJ.score(game.buildCtx(i, w, false, { riichi: true, ura: 0 }));
        out.push({ t: w, left, ron, tsumo, riichi, furiten: mine.has(w) });
      }
    } finally { p.hand = saved; }
    return { waits: out, total: out.reduce((a, b) => a + b.left, 0) };
  };
  const yakuText = (s) => (s ? s.yaku.concat(s.yakuman).map((y) => y.name + (y.han ? '(' + y.han + ')' : '')).join('・') + '＝' + (s.mult ? s.label : s.han + '翻' + s.fu + '符') + ' ' + (s.pay.ron || s.pay.total) + '点' : null);
  MJ.yakuText = yakuText;

  // ---------- 打牌の助言 ----------
  function tileRole(counts, t) {
    if (counts[t] >= 3) return '刻子（同じ牌3枚）';
    if (counts[t] === 2) return '対子（雀頭候補・ポン材料）';
    if (t >= 27) return '字牌の単独（他とつながらない）';
    const n = t % 9, b = t - n;
    const has = (k) => k >= 0 && k <= 8 && counts[b + k] > 0;
    if ((has(n - 1) && has(n + 1)) || (has(n - 2) && has(n - 1)) || (has(n + 1) && has(n + 2))) return '順子の一部（連続した牌）';
    if (has(n - 1) || has(n + 1)) return '連続2枚の片割れ（両面/辺張の材料）';
    if (has(n - 2) || has(n + 2)) return '1つ飛ばしの片割れ（嵌張の材料）';
    return '浮き牌（他の牌とつながっていない）';
  }

  /** 打牌フェーズの総合助言。戻り: { shanten, rows:[…], best, targets, tenpai, warnings, danger } */
  MJ.Assist = {
    turn(game, i) {
      const p = game.pl[i];
      const fixed = p.melds.length;
      const seat = game.seatWind(i);
      const vis = game.visible(i);
      const opts = game.options();
      const all = MJ.discardOptions(p.hand, fixed, vis).filter((o) => opts.discards.includes(o.discard));
      const plan = MJ.handPlan(p.hand, p.melds, seat, 0);
      const targetsNow = MJ.yakuTargets(p.hand, p.melds, seat, 0);
      const mode = (() => {
        const th = MJ.threats(game, i);
        if (!th.length) return null;
        const s = all.length ? all[0].shanten : 8;
        if (th.some((x) => x.kind === 'riichi')) return s === 0 ? 'push' : s === 1 ? 'careful' : 'fold';
        return 'watch';
      })();
      // AI と同じ評価で順位付け
      const rows = all.map((o) => {
        const after = p.hand.slice(); after[o.discard]--;
        const targetsAfter = MJ.yakuTargets(after, p.melds, seat, 0);
        const safety = MJ.safety(game, i, o.discard);
        let score = -o.shanten * 60 + o.total;
        const doras = game.indicators.map(MJ.doraOf);
        const notes = [];
        if (doras.includes(o.discard)) { score -= 12; notes.push('ドラなので手元に残したい（切ると1翻分の価値を失う）'); }
        const lost = targetsNow.filter((a) => !targetsAfter.some((b) => b.id === a.id && b.name === a.name));
        for (const l of lost) { score -= 6; notes.push('切ると「' + l.name + '」の見込みが薄れる'); }
        const helped = targetsNow.filter((a) => a.unneeded.includes(o.discard));
        for (const h of helped) { score += 7; notes.push('「' + h.name + '」を狙うなら不要な牌（' + h.note + '）'); }
        if (plan.yakuhai.includes(o.discard)) { score -= 10; notes.push('役牌の対子。ポンで1翻になるので残したい'); }
        if (mode === 'fold' || mode === 'careful' || mode === 'push') score -= safety.danger * (mode === 'fold' ? 28 : mode === 'careful' ? 9 : 3);
        else if (mode === 'watch') score -= safety.danger * 2;
        return Object.assign({}, o, { score, role: tileRole(p.hand, o.discard), notes, safety, targetsAfter });
      });
      rows.sort((a, b) => b.score - a.score);
      const best = rows[0];
      rows.forEach((r, k) => (r.rank = k + 1));

      // 理由文
      const why = [];
      if (best) {
        const t = best.discard;
        const nm = MJ.tileName(t);
        if (mode === 'fold') why.push('⚠ リーチ者がいて自分は遠い手（' + MJ.shantenLabel(best.shanten) + '）。守りを優先: ' + nm + ' は ' + (best.safety.reason || '比較的安全') + '。');
        else if (mode === 'careful' && best.safety.danger <= 1.5) why.push('リーチ者に対し ' + nm + ' は ' + best.safety.reason + '。効率も大きく落ちないので切りやすい。');
        why.push(nm + ' は「' + best.role + '」。');
        for (const n of best.notes.filter((x) => x.includes('不要'))) why.push(n + '。');
        for (const k of targetsNow.filter((tn) => !best.notes.some((n) => n.includes(tn.name))).slice(0, 2)) why.push('「' + k.name + '」に近い形は残ります（目安: ' + k.note + '）。');
        const minSh = Math.min(...rows.map((r) => r.shanten));
        const nextBest = rows.find((r) => r.discard !== t && r.shanten === best.shanten);
        why.push(MJ.shantenLabel(best.shanten) + 'を保ち、受け入れ' + best.total + '枚（' + best.tiles.length + '種）。' + (nextBest ? '次点の ' + MJ.tileName(nextBest.discard) + ' は' + nextBest.total + '枚。' : ''));
        if (best.shanten > minSh) why.push('※守備を優先して効率最大の牌は切っていません。');
        if (!why.some((x) => x.includes('不要')) && targetsNow.length === 0 && best.role.startsWith('浮き')) why.push('特定の役を狙う形ではないので、純粋に牌効率で選んでいます。');
      }

      // テンパイ解析（リーチ候補・ダマテン）
      let tenpai = null, warnings = [];
      const tenpaiByDiscard = {};
      for (const r of rows) {
        if (r.shanten !== 0) continue;
        const after = p.hand.slice(); after[r.discard]--;
        const info = MJ.tenpaiInfo(game, i, after);
        if (info) tenpaiByDiscard[r.discard] = info;
      }
      if (best && tenpaiByDiscard[best.discard]) {
        tenpai = tenpaiByDiscard[best.discard];
        const noRon = tenpai.waits.every((w) => !w.ron);
        const closed = game.isClosed(i);
        if (noRon && !p.riichi) {
          if (closed) warnings.push('このテンパイは役がありません。ダマテンではロン和了できず、ツモ（門前清自摸和）かリーチが必要です。リーチすると 立直(1翻) が付いて和了できます。');
          else warnings.push('⚠ 役がありません！ このまま和了できません（鳴いているので門前清自摸和もリーチも不可）。役牌・タンヤオ・染め手など、役を作る形に変えましょう。');
        }
        const fur = tenpai.waits.filter((w) => w.furiten);
        if (fur.length) warnings.push('フリテン注意: ' + fur.map((w) => MJ.tileName(w.t)).join('・') + ' は自分が過去に切っているため、ロンできません（ツモなら和了可）。');
      }
      if (best && tenpai) {
        // 推測の「近い形」ではなく、いまの待ちで実際に付く役を出す
        for (let k = why.length - 1; k >= 0; k--) if (why[k].includes('に近い形は残ります')) why.splice(k, 1);
        const live = tenpai.waits.filter((w) => w.left > 0).slice(0, 3);
        const lines = live.map((w) => MJ.tileName(w.t) + '待ち: ' + (w.ron ? MJ.yakuText(w.ron) : 'ロンは役なしで不可' + (w.tsumo ? '（ツモなら ' + MJ.yakuText(w.tsumo) + '）' : '')));
        if (lines.length) why.push('この形で和了した場合（実際に付く役）: ' + lines.join(' ／ '));
      }
      if (best && tenpai && opts.riichi.includes(best.discard) && !p.riichi) {
        const ws = tenpai.waits.filter((w) => w.left > 0);
        const dama = ws.map((w) => (w.ron ? w.ron.han : 0));
        const minDama = dama.length ? Math.min(...dama) : 0;
        const rh = ws.map((w) => (w.riichi ? w.riichi.han : 0));
        if (minDama === 0) why.push('リーチ推奨: いまは役がないので、リーチをかけて「立直」の役をつけないと（ツモ以外）和了できません。');
        else if (tenpai.total >= 6) why.push('リーチも有力: 待ちが' + tenpai.total + '枚と広く、リーチで +1翻（と裏ドラ）が狙えます（ダマでも' + minDama + '翻以上あるので、ダマも選択肢）。');
        else why.push('待ちが' + tenpai.total + '枚と狭めです。ダマ（' + minDama + '翻以上）か、リーチ（+1翻・裏ドラ・相手を降ろす効果 ⇔ 手を変えられない・1,000点の供託）かを選びましょう。');
        void rh;
      }
      if (!p.riichi && p.melds.length && !MJ.yakuSecured(p.hand, p.melds, seat, 0).length && best && best.shanten > 0)
        warnings.push('いまの形はまだ役が確定していません。このまま聴牌しても役なしになる恐れがあります（下の「狙える役」を確認）。');
      return { shanten: all.length ? all[0].shanten : 8, rows, best, why, targets: targetsNow, tenpaiByDiscard, tenpai, warnings, mode, riichiOK: opts.riichi };
    },

    /** 他家の打牌に対する反応（ロン/ポン/チー）の助言 */
    react(game, i, opts, t) {
      const p = game.pl[i];
      const seat = game.seatWind(i);
      const out = [];
      if (opts.ron) out.push({ type: 'ron', rec: true, text: '和了できます！ ' + yakuText(opts.ron) + '。迷わずロン。' });
      const s0 = MJ.shanten(p.hand, p.melds.length);
      const th = MJ.threats(game, i).some((x) => x.kind === 'riichi');
      const closed = game.isClosed(i);
      const caution = [];
      if (closed) caution.push('門前を崩すと リーチ・平和・一盃口 が使えなくなります');
      const eval1 = (use, kind) => MJ.AI.evalCall(game, i, use, kind, t);
      if (opts.pon) {
        const e = eval1([t, t], 'pon');
        const rec = e.secured.length > 0 && e.s1 < s0;
        out.push({ type: 'pon', rec, text: 'ポン: ' + MJ.shantenLabel(s0) + ' → 鳴いた後 ' + MJ.shantenLabel(e.s1) + '。' + (e.secured.length ? '確定する役: ' + e.secured.join('・') + '。' : '⚠ 役が確定しません（このままだと和了できない恐れ）。') + (e.s1 >= s0 ? '向聴数が進まないので鳴く価値は低い。' : '') + (caution.length && !e.secured.length ? caution.join('。') + '。' : '') });
      }
      if (opts.chi) {
        for (const use of opts.chi) {
          const e = eval1(use, 'chi');
          const rec = e.secured.length > 0 && e.s1 < s0 && s0 >= 2;
          out.push({ type: 'chi', use, rec, text: 'チー（' + use.map(MJ.tileName).join('・') + ' で順子）: ' + MJ.shantenLabel(s0) + ' → ' + MJ.shantenLabel(e.s1) + '。' + (e.secured.length ? '確定する役: ' + e.secured.join('・') + '。' : '⚠ 役が確定しません。') + (e.s1 >= s0 ? '向聴数が進まないので、門前を崩すだけになりやすい。' : (s0 < 2 ? 'すでに近い手。門前のまま（リーチ・平和を残して）進めるのも手。' : '')) });
        }
      }
      if (opts.minkan) out.push({ type: 'minkan', rec: false, text: '大明槓: 点は増えますが、他家にドラを増やす面もあるため初心者は基本見送りでOK。' });
      if (th) out.push({ type: 'warn', rec: false, text: '⚠ リーチ者がいます。鳴くと危険な牌を切らされやすくなります。' });
      const recs = out.filter((o) => o.rec);
      return { items: out, recommend: recs.length ? recs[0].type : 'pass' };
    },

    /** 手牌の各牌に対する危険度（リーチ者・副露3つ以上がいる時）。UIで色付けに使う */
    dangerMap(game, i) {
      const th = MJ.threats(game, i);
      const map = {};
      if (!th.length) return map;
      const p = game.pl[i];
      for (let t = 0; t < 34; t++) if (p.hand[t]) map[t] = MJ.safety(game, i, t);
      return map;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
