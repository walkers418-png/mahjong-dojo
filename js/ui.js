/* ui.js — 画面（対局・アシスタント・学習ページ・成績）。エンジンは MJ.* を使うだけ */
(function () {
  const M = window.MJ;
  M.playerNames = ['あなた', '下家 ハナ', '対面 ソラ', '上家 レン'];
  const WIND = ['東', '南', '西', '北'];
  const app = document.getElementById('app');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  // ---------- 設定・成績（端末のlocalStorageのみ） ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('mj_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('mj_' + k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } },
  };
  const settings = Object.assign({ assist: true, speed: 'normal', sound: true }, store.get('settings', {}));
  M.FX.enabled = settings.sound !== false;
  const AV = ['🙂', '🌸', '🦊', '🐺'];
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('button')) M.FX.sound('tap'); });
  const SPEED = { slow: 800, normal: 420, fast: 120 };
  const stats = Object.assign({ games: 0, ranks: [0, 0, 0, 0], hands: 0, wins: 0, tsumo: 0, deals: 0, riichi: 0 }, store.get('stats', {}));
  const saveSettings = () => store.set('settings', settings);
  const saveStats = () => store.set('stats', stats);

  // ---------- 牌の描画 ----------
  function tile(t, cls = '', attrs = '', inner = '') {
    if (t == null || t < 0) return `<div class="t back ${cls}" ${attrs}>${inner}</div>`;
    if (t < 27) {
      const k = 'mps'[Math.floor(t / 9)];
      return `<div class="t ${k} ${cls}" data-t="${t}" ${attrs} aria-label="${M.tileName(t)}"><b>${(t % 9) + 1}</b><i>${['萬', '筒', '索'][Math.floor(t / 9)]}</i>${inner}</div>`;
    }
    return `<div class="t z z${t - 27} ${cls}" data-t="${t}" ${attrs} aria-label="${M.tileName(t)}"><b>${M.tileName(t)}</b>${inner}</div>`;
  }
  const tiles = (list, cls = '') => list.map((t) => tile(t, cls)).join('');
  const exampleTiles = (str, win) => {
    const list = M.parse(str);
    let used = false;
    return list.map((t) => { const w = !used && win != null && t === win; if (w) used = true; return tile(t, 'sm' + (w ? ' win' : '')); }).join('');
  };

  // ---------- 状態 ----------
  const S = { logRef: null, logSeen: 0, river: [0, 0, 0, 0], drawAnim: false, token: 0, game: null, assist: null, sel: null, riichiMode: false, resolve: null, req: null, busy: false, over: false, stop: false, handNo: 0, flags: {} };
  const delay = () => sleep(SPEED[settings.speed] || 420);

  // ---------- 画面: タイトル ----------
  function showTitle() {
    S.stop = true; S.token++; S.resolve = null;
    const fl = [[31, 6, 8, -14], [32, 78, 14, 12], [33, 14, 70, 10], [4, 80, 66, -8], [13, 44, 90, 14], [22, 60, 4, -6], [0, 4, 40, 8], [26, 88, 40, -12]]
      .map(([t, x, y, r], i) => `<div style="position:absolute;left:${x}%;top:${y}%;--rt:${r}deg;--d:${5 + (i % 4)}s;--dl:${-i}s">${tile(t)}</div>`).join('');
    app.innerHTML = `<div class="screen menu title"><div class="floaters">${fl}</div>
      <div class="logo">麻雀道場<small>MAHJONG DOJO</small></div>
      <p class="tag">役がわかる・待ちが見える・相手の狙いが読める<br>CPU3人と戦う 4人打ち麻雀（東風戦）</p>
      <button class="gold" id="b-play">▶ 対局スタート</button>
      <button id="b-learn">📖 ルール・役を学ぶ</button>
      <button id="b-stats">🏆 成績を見る</button>
      <button class="ghost" id="b-set">⚙ 設定</button>
      <p class="foot">相手の3人はCPU（AI）です。助言・読みはすべて「目安」で、相手の手牌は見ていません。<br>記録はこの端末の中だけに保存されます。</p></div>`;
    $('#b-play').onclick = startGame;
    $('#b-learn').onclick = () => showLearn('rules');
    $('#b-stats').onclick = showStats;
    $('#b-set').onclick = showSettings;
  }
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  function showSettings() {
    const m = modal(`<h3>設定</h3>
      <div class="toggle"><span>アシスタント（おすすめ・理由・読み）</span><button id="s-as" class="${settings.assist ? 'gold' : 'ghost'}">${settings.assist ? 'ON' : 'OFF'}</button></div>
      <p class="small">OFFにすると助言が消えます。慣れてきたら実力試しに。</p>
      <div class="toggle"><span>効果音・振動</span><button id="s-snd" class="${settings.sound ? 'gold' : 'ghost'}">${settings.sound ? 'ON' : 'OFF'}</button></div>
      <div class="toggle"><span>CPUの進み方</span><span><button data-sp="slow" class="${settings.speed === 'slow' ? 'gold' : 'ghost'}">ゆっくり</button> <button data-sp="normal" class="${settings.speed === 'normal' ? 'gold' : 'ghost'}">ふつう</button> <button data-sp="fast" class="${settings.speed === 'fast' ? 'gold' : 'ghost'}">はやい</button></span></div>
      <div class="toggle"><span>成績をリセット</span><button id="s-reset" class="red">リセット</button></div>`);
    $('#s-as', m).onclick = () => {
      settings.assist = !settings.assist; saveSettings(); m.remove(); showSettings();
      if (S.game && $('#opps')) {
        // 自分の手番の待ち中なら、助言を作り直して牌のタップを生かしたままにする
        if (S.resolve && S.req && S.req.kind === 'turn') { S.assist = settings.assist ? M.Assist.turn(S.game, 0) : null; renderAll(); renderAssist(); }
        else { renderAll(); if (!settings.assist) $('#assist').classList.add('hide'); }
      }
    };
    $('#s-snd', m).onclick = () => { settings.sound = !settings.sound; M.FX.enabled = settings.sound; M.FX.vibrate = settings.sound; saveSettings(); m.remove(); showSettings(); };
    $$('[data-sp]', m).forEach((b) => (b.onclick = () => { settings.speed = b.dataset.sp; saveSettings(); m.remove(); showSettings(); }));
    $('#s-reset', m).onclick = () => { if (confirm('成績を消しますか？')) { Object.assign(stats, { games: 0, ranks: [0, 0, 0, 0], hands: 0, wins: 0, tsumo: 0, deals: 0, riichi: 0 }); saveStats(); m.remove(); } };
  }
  function showStats() {
    const g = stats.games, avg = g ? (stats.ranks.reduce((a, n, i) => a + n * (i + 1), 0) / g).toFixed(2) : '-';
    const rate = (n) => (stats.hands ? Math.round((n / stats.hands) * 100) + '%' : '-');
    modal(`<h3>成績（この端末のみ）</h3>
      <div class="box">対局数 <b>${g}</b> ／ 平均順位 <b>${avg}</b><br>1位 ${stats.ranks[0]} ・ 2位 ${stats.ranks[1]} ・ 3位 ${stats.ranks[2]} ・ 4位 ${stats.ranks[3]}</div>
      <div class="box">局数 ${stats.hands}<br>和了率 <b>${rate(stats.wins)}</b>（ツモ ${stats.tsumo}）<br>放銃率 <b>${rate(stats.deals)}</b>（ロンされた回数 ${stats.deals}）<br>リーチ ${stats.riichi} 回</div>
      <p class="small">目安: 和了率25%前後・放銃率12%前後が上級者の水準と言われます（出典が定まった数値ではなく目安です）。</p>`);
  }
  function modal(html, onClose) {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<div class="card"><button class="close">閉じる</button>${html}</div>`;
    m.onclick = (e) => { if (e.target === m) { m.remove(); if (onClose) onClose(); } };
    $('.close', m).onclick = () => { m.remove(); if (onClose) onClose(); };
    document.body.appendChild(m);
    return m;
  }

  // ---------- 画面: 学習 ----------
  function showLearn(tab) {
    // 対局中は盤面の上に重ねて表示し、対局（人間の入力待ち）を止めない
    const inGame = !!(S.game && !S.over && !S.stop && $('#opps'));
    let host = app;
    if (inGame) {
      host = $('#learn-ov');
      if (!host) { host = document.createElement('div'); host.id = 'learn-ov'; host.style.cssText = 'position:fixed;inset:0;z-index:15;overflow:auto;background:#0f3d2b;max-width:520px;margin:0 auto'; document.body.appendChild(host); }
    }
    const tabs = [['rules', 'ルール'], ['yaku', '役一覧'], ['score', '点数'], ['read', '読み方'], ['words', '用語']];
    let body = '';
    if (tab === 'rules') body = M.LEARN_RULES.map((r) => `<div class="box"><h4>${r.title}</h4>${r.body}</div>`).join('');
    else if (tab === 'yaku') {
      let g = '';
      body = `<p class="small">金枠の牌が和了牌。例はすべてエンジンで役の成立を確認済みです。「門前」＝鳴いていない状態、「副露」＝鳴いた状態の翻数。</p>`;
      for (const y of M.LEARN_YAKU) {
        if (y.group !== g) { g = y.group; body += `<div class="grp">${g}</div>`; }
        const h = y.han, hs = typeof h[0] === 'string' ? h[0] : `門前${h[0]}翻` + (h[1] == null ? '（門前のみ）' : h[1] !== h[0] ? ` / 副露${h[1]}翻` : '');
        const e = y.ex;
        const notes = [e.tsumo ? 'ツモ' : 'ロン'].concat(e.flags && e.flags.riichi ? ['リーチ'] : []).join('・');
        body += `<div class="yk-row"><span class="hn">${hs}</span><b>${y.name}</b><br>${y.desc}<div class="ex">${exampleTiles(e.hand, M.parse(e.win)[0])}${(e.melds || []).map((m) => '<span class="small"> ＋暗槓/明槓</span>').join('')}<span class="small"> ← ${notes}</span></div></div>`;
      }
    } else if (tab === 'score') {
      const rows = M.scoreTable().map((r) => `<tr><td>${r.han}翻${r.fu}符${r.label ? ' ' + r.label : ''}</td><td>${r.koRon}</td><td>${r.koTsumo}</td><td>${r.oyaRon}</td><td>${r.oyaTsumo}</td></tr>`).join('');
      body = `<div class="box"><h4>点数の目安表</h4><p class="small">子ロン／子ツモ（子の支払い/親の支払い）／親ロン／親ツモ。本場なしの値。</p><table class="sc"><tr><th>翻・符</th><th>子ロン</th><th>子ツモ</th><th>親ロン</th><th>親ツモ</th></tr>${rows}</table></div>
      <div class="box"><h4>符の考え方（ざっくり）</h4>基本20符＋門前ロン10符＋ツモ2符＋暗刻・槓子・待ち・雀頭の加符。<b>平和ツモは20符、七対子は25符</b>。端数は10符単位に切り上げ。符が分からなくても、まず「翻数」を数えるクセをつけましょう。<br><b>満貫の目安</b>: 5翻以上、または4翻40符以上・3翻70符以上。</div>`;
    } else if (tab === 'read') body = M.LEARN_READ.map((r) => `<div class="box"><h4>${r.title}</h4>${r.body}</div>`).join('');
    else body = `<div class="box"><table class="sc">${M.GLOSSARY.map(([a, b]) => `<tr><td><b>${a}</b></td><td style="text-align:left">${b}</td></tr>`).join('')}</table></div>`;
    host.innerHTML = `<div class="screen"><button class="ghost" id="back">← 戻る</button><h2>学ぶ</h2>
      <div class="tabs">${tabs.map(([k, n]) => `<button data-k="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>${body}</div>`;
    $('#back', host).onclick = () => (inGame ? host.remove() : showTitle());
    $$('.tabs button', host).forEach((b) => (b.onclick = () => showLearn(b.dataset.k)));
    host.scrollTop = 0; window.scrollTo(0, 0);
  }

  // ---------- 対局の進行 ----------
  function startGame() {
    S.stop = false; S.token++; S.resolve = null;
    // ?seed=数字 で配牌を固定できる（動作確認・再現用）
    const sp = new URLSearchParams(location.search).get('seed');
    S.game = new M.Game(sp ? { rng: M.makeRng(+sp) } : {});
    S.over = false; S.handNo = 0;
    buildTable();
    runGame();
  }
  async function runGame() {
    const g = S.game, token = S.token;
    const alive = () => S.token === token && !S.stop;
    try {
      while (!g.over && alive()) {
        S.handNo++;
        S.flags = { riichi: false };
        const res = await M.playHand(g, (req) => { if (!alive()) throw new Error('stopped'); return decide(req); }, async () => { if (!alive()) throw new Error('stopped'); renderAll(); await onEvents(g); const last = g.log[g.log.length - 1]; if (last && last.p !== 0 && ['discard', 'pon', 'chi', 'minkan', 'ankan', 'kakan'].includes(last.type)) await delay(); });
        S.assist = null; S.sel = null;
        if (!alive()) return;
        renderAll(); renderAssist();
        recordHand(res);
        await announce(res);
        await showResult(res);
        g.nextHand();
      }
      if (g.over && alive()) await showFinal();
    } catch (e) { if (e.message !== 'stopped') { console.error(e); alert('エラーが発生しました: ' + e.message); } }
  }
  /** 新しく起きた出来事に効果音・バナーを付ける（ルールには触れない） */
  async function onEvents(g) {
    const FX = M.FX;
    if (S.logRef !== g.log || g.log.length < S.logSeen) { S.logRef = g.log; S.logSeen = 0; }
    let wait = 0;
    for (; S.logSeen < g.log.length; S.logSeen++) {
      const e = g.log[S.logSeen];
      if (e.type === 'discard') { FX.sound('discard'); if (e.p === 0) FX.buzz(10); }
      else if (e.type === 'draw' && e.p === 0) { FX.sound('draw'); S.drawAnim = true; }
      else if (['pon', 'chi', 'minkan', 'ankan', 'kakan'].includes(e.type)) {
        FX.sound('call'); FX.buzz(30);
        FX.banner(({ pon: 'ポン', chi: 'チー' })[e.type] ? ({ pon: 'ポン！', chi: 'チー！' })[e.type] : 'カン！', 'call', M.playerNames[e.p].replace(/^.. /, ''));
        wait = Math.max(wait, 700);
      } else if (e.type === 'riichi') {
        FX.sound('riichi'); FX.shake(); FX.buzz([40, 30, 60]);
        FX.banner('リーチ！', 'riichi', M.playerNames[e.p].replace(/^.. /, ''));
        wait = Math.max(wait, 850);
      }
    }
    if (wait) await sleep(wait);
  }
  /** 和了・流局の発表演出 */
  async function announce(res) {
    const FX = M.FX;
    if (res.kind === 'draw') { FX.sound('draw0'); FX.banner('流局', 'call'); await sleep(900); return; }
    const me = res.winner === 0;
    FX.sound(me ? 'win' : 'lose'); FX.flash(); FX.shake(); FX.buzz(me ? [60, 40, 120] : 80);
    FX.banner(res.kind === 'tsumo' ? 'ツモ！' : 'ロン！', 'win', M.playerNames[res.winner].replace(/^.. /, ''));
    if (me) FX.confetti(80);
    await sleep(1150);
  }
  function recordHand(res) {
    stats.hands++;
    if (S.flags.riichi) stats.riichi++;
    if (res.kind !== 'draw') {
      if (res.winner === 0) { stats.wins++; if (res.kind === 'tsumo') stats.tsumo++; }
      if (res.kind === 'ron' && res.from === 0) stats.deals++;
    }
    saveStats();
  }
  async function decide(req) {
    if (req.p !== 0) { if (req.kind === 'turn') await sleep(60); return M.AI.decide(req); }
    return req.kind === 'turn' ? humanTurn(req) : humanReact(req);
  }

  // ---------- 盤面の組み立て ----------
  function buildTable() {
    app.innerHTML = `<div id="top"><div class="info"><span id="rd"></span><div class="sub" id="sub"></div></div><div class="dora" id="dora"></div><button class="ghost" id="mn">☰</button></div>
      <div id="opps"></div><div id="center"></div><div class="myriver" id="river0"></div>
      <div id="assist" class="hide"></div>
      <div id="bottom"><div id="msg"></div><div id="melds"></div><div id="actions"></div><div id="hand"></div></div>`;
    $('#mn').onclick = () => {
      const m = modal(`<h3>メニュー</h3><div class="menu"><button id="m-learn">ルール・役を見る</button><button id="m-set">設定</button><button id="m-quit" class="red">対局をやめる</button></div>`);
      $('#m-learn', m).onclick = () => { m.remove(); showLearn('rules'); };
      $('#m-set', m).onclick = () => { m.remove(); showSettings(); };
      $('#m-quit', m).onclick = () => { if (confirm('この対局を終了してタイトルに戻りますか？')) { m.remove(); showTitle(); } };
    };
  }

  function riverPrev(i, len) { const pv = len < S.river[i] ? 0 : S.river[i]; S.river[i] = len; return pv; }
  function playerCard(i) {
    const g = S.game, p = g.pl[i];
    const pv = riverPrev(i, p.discards.length);
    const lab = (g.dealer === i ? '<span class="chip o">親</span>' : '') + (p.riichi ? '<span class="chip r">リーチ</span>' : '');
    const read = settings.assist ? `<span class="read-btn" data-read="${i}">読み</span>` : '';
    const backs = Math.max(0, M.sum(p.hand));
    const melds = p.melds.map((m) => `<span class="row" style="display:inline-flex;margin-right:3px">${m.kind === 'ankan' ? tile(-1, 'xs') + tile(m.t, 'xs') + tile(m.t, 'xs') + tile(-1, 'xs') : tiles(m.tiles, 'xs')}</span>`).join('');
    const river = p.discards.map((d, ix) => `<div class="t ${d.t < 27 ? 'mps'[Math.floor(d.t / 9)] : 'z z' + (d.t - 27)} xs ${ix >= pv ? 'popin' : ''} ${d.called ? 'dim' : ''} ${d.tsumogiri ? 'tg' : ''} ${d.riichi ? 'rot' : ''}" data-t="${d.t}" ${d.t < 27 ? '' : ''}>${d.t < 27 ? '<b>' + ((d.t % 9) + 1) + '</b><i>' + ['萬', '筒', '索'][Math.floor(d.t / 9)] + '</i>' : '<b>' + M.tileName(d.t) + '</b>'}</div>`).join('');
    return `<div class="opp ${g.turn === i && !g.done ? 'turn' : ''}"><div class="nm"><span><span class="av">${AV[i]}</span>${M.playerNames[i]}</span><span>${WIND[g.seatWind(i)]}</span></div>
      <div class="pt">${g.points[i].toLocaleString()}</div><div>${lab}${read}</div>
      <div class="row" style="margin-top:2px">${tiles(Array(backs).fill(-1), 'xs').slice(0, 9999)}</div>
      <div style="margin-top:2px">${melds}</div><div class="river">${river}</div></div>`;
  }

  function renderAll() {
    if (!$('#opps')) return;
    const g = S.game;
    $('#rd').textContent = '東風戦 ' + g.roundName();
    $('#sub').textContent = `山 ${g.wall.length}枚 ／ 供託 ${g.sticks * 1000}点 ／ ドラ ${g.indicators.map((t) => M.tileShort(M.doraOf(t))).join('・')}`;
    $('#dora').innerHTML = '<span style="font-size:10px;margin-right:4px;line-height:1.1">ドラ<br>表示牌</span>' + g.indicators.map((t) => tile(t, 'sm')).join('') + tiles(Array(5 - g.indicators.length).fill(-1), 'sm');
    $('#opps').innerHTML = [3, 2, 1].map(playerCard).join('');
    const p0 = g.pl[0];
    $('#center').innerHTML = `<span>あなた ${WIND[g.seatWind(0)]}家 ${g.dealer === 0 ? '(親)' : ''}</span><b style="color:var(--gold);font-size:16px">${g.points[0].toLocaleString()}点</b>${p0.riichi ? '<span class="chip r">リーチ中</span>' : ''}`;
    const pv0 = riverPrev(0, p0.discards.length);
    $('#river0').innerHTML = `<div class="river">${p0.discards.map((d, ix) => `<div class="t ${d.t < 27 ? 'mps'[Math.floor(d.t / 9)] : 'z z' + (d.t - 27)} ${ix >= pv0 ? 'popin' : ''} ${d.called ? 'dim' : ''} ${d.tsumogiri ? 'tg' : ''} ${d.riichi ? 'rot' : ''}" style="--tw:17px">${d.t < 27 ? '<b>' + ((d.t % 9) + 1) + '</b><i>' + ['萬', '筒', '索'][Math.floor(d.t / 9)] + '</i>' : '<b>' + M.tileName(d.t) + '</b>'}</div>`).join('')}</div>`;
    $('#melds').innerHTML = p0.melds.map((m) => `<div class="m">${m.kind === 'ankan' ? tile(-1, 'sm') + tile(m.t, 'sm') + tile(m.t, 'sm') + tile(-1, 'sm') : tiles(m.tiles, 'sm')}</div>`).join('');
    renderHand(!!(S.resolve && S.req && S.req.kind === 'turn'));
    $$('[data-read]').forEach((b) => (b.onclick = () => showRead(+b.dataset.read)));
    if (!S.resolve) { $('#actions').innerHTML = ''; if (!settings.assist) $('#assist').classList.add('hide'); }
  }

  function renderHand(interactive) {
    const g = S.game, p = g.pl[0];
    const c = p.hand.slice();
    const drawn = p.drawn;
    if (drawn != null) c[drawn]--;
    const sorted = M.listOf(c);
    const A = S.assist;
    const rowBy = {};
    if (interactive && A && settings.assist) for (const r of A.rows) rowBy[r.discard] = r;
    const dm = interactive && settings.assist ? M.Assist.dangerMap(g, 0) : {};
    const allowed = interactive && S.req ? S.req.options.discards : [];
    const riichiOK = S.riichiMode && S.req ? S.req.options.riichi : null;
    const mk = (t, isDrawn) => {
      const r = rowBy[t];
      const dg = dm[t] ? (dm[t].danger <= 0.5 ? 'd0' : dm[t].danger <= 2 ? 'd1' : 'd2') : '';
      const off = interactive && ((riichiOK && !riichiOK.includes(t)) || (!riichiOK && !allowed.includes(t))) ? 'off' : '';
      const inner = (r && r.rank === 1 ? '<span class="star">★</span>' : '') + (r ? (r.shanten > A.shanten ? '<span class="bd" style="color:#ff9a8f">✕</span>' : `<span class="bd">${r.total}</span>`) : '');
      return tile(t, `${isDrawn ? 'gap tsumo' : ''} ${isDrawn && interactive && S.drawAnim ? 'drawin' : ''} ${S.sel === t ? 'sel' : ''} ${dg} ${off}`, `data-slot="${isDrawn ? 'd' : 's'}"`, inner);
    };
    $('#hand').innerHTML = sorted.map((t) => mk(t, false)).join('') + (drawn != null ? mk(drawn, true) : '');
    if (interactive) S.drawAnim = false;
    if (interactive) $$('#hand .t').forEach((el) => (el.onclick = () => onTileTap(+el.dataset.t)));
  }

  // ---------- アシスタント表示 ----------
  function renderAssist() {
    const box = $('#assist');
    const A = S.assist;
    if (!settings.assist || !A) { box.classList.add('hide'); return; }
    box.classList.remove('hide');
    const best = A.best;
    let h = `<h4><span>🎓 アシスタント <span class="mut">（目安・相手の手牌は見ていません）</span></span></h4>`;
    h += `<div>いまの手牌: <b>${M.shantenLabel(A.shanten)}</b></div>`;
    if (A.targets.length) h += `<div>狙える役: ${A.targets.map((t) => `<span class="yk">${t.name}</span>`).join('')}</div>`;
    else h += `<div class="mut">いまは特定の役に近くない形（まずは牌効率で進める）</div>`;
    for (const w of A.warnings) h += `<div class="warn">⚠ ${esc(w)}</div>`;
    h += `<div style="margin-top:4px"><span class="rec">おすすめ: ${best ? M.tileName(best.discard) + ' を切る' : ''}</span></div><ul>${A.why.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    const th = M.threats(S.game, 0);
    if (th.length) h += `<div class="mut">牌の枠 緑=現物/ほぼ安全 黄=筋など 赤=危険（脅威: ${th.map((x) => M.playerNames[x.r].replace(/^.. /, '') + (x.kind === 'riichi' ? 'リーチ' : '副露多')).join('・')}）</div>`;
    if (S.sel != null) {
      const r = A.rows.find((x) => x.discard === S.sel);
      if (r) {
        h += `<div class="sel"><b>${M.tileName(r.discard)} を切ると</b>（おすすめ度 ${r.rank}位）<br>${M.shantenLabel(r.shanten)} ／ 受け入れ <b>${r.total}枚</b><div class="ukl">${r.tiles.map((x) => `${tile(x.t, 'sm')}<span>×${x.left}</span>`).join('')}</div>`;
        h += `<div class="mut">${esc(r.role)}${r.safety.reason ? ' ／ 安全度: ' + esc(r.safety.reason) : ''}</div>`;
        if (r.notes.length) h += `<ul>${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
        const tp = A.tenpaiByDiscard[r.discard];
        if (tp) {
          h += `<div><b>待ち（テンパイ）</b></div>` + tp.waits.map((w) => `<div>${tile(w.t, 'sm')} 残${w.left}枚 ${w.furiten ? '<span class="chip r">フリテン</span>' : ''}<br><span class="mut">${w.ron ? 'ロン: ' + esc(M.yakuText(w.ron)) : 'ロンは役なしで不可'}${w.riichi ? ' ／ リーチなら: ' + esc(M.yakuText(w.riichi)) : ''}</span></div>`).join('');
        }
        h += `</div>`;
      }
    } else h += `<div class="mut">牌をタップすると、その牌を切った場合の詳細が見られます。もう一度タップすると切ります。</div>`;
    h += `<div class="mut" style="margin-top:3px">牌の下の数字＝その牌を切った後の<b>受け入れ枚数</b>（多いほど手が進みやすい）／ ✕＝向聴数が悪くなる打牌 ／ ★＝おすすめ</div>`;
    h += `<details><summary class="mut">全候補の比較</summary><table><tr><th>牌</th><th>向聴</th><th>受入</th><th>順位</th></tr>${A.rows.slice(0, 8).map((r) => `<tr><td>${M.tileName(r.discard)}</td><td>${r.shanten}</td><td>${r.total}</td><td>${r.rank}</td></tr>`).join('')}</table></details>`;
    box.innerHTML = h;
  }

  // ---------- 人間の手番 ----------
  function humanTurn(req) {
    return new Promise((resolve) => {
      S.resolve = resolve; S.req = req; S.sel = null; S.riichiMode = false;
      const g = S.game, p = g.pl[0], o = req.options;
      S.assist = settings.assist ? M.Assist.turn(g, 0) : null;
      renderHand(true); renderAssist();
      const ac = $('#actions'); ac.innerHTML = '';
      const addBtn = (label, cls, fn) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = fn; ac.appendChild(b); return b; };
      $('#msg').textContent = p.riichi ? 'リーチ中：ツモ切りです' : 'あなたの番です。牌をタップして選び、もう一度タップで切ります';
      if (o.tsumo) addBtn('ツモ！', 'gold', () => submit({ type: 'tsumo' }));
      if (p.riichi && !o.tsumo && !o.ankan.length) { setTimeout(() => { if (S.resolve === resolve) submit({ type: 'discard', t: p.drawn }); }, 700); $('#msg').textContent = 'リーチ中：自動でツモ切りします'; return; }
      if (p.riichi) addBtn('ツモ切り', 'ghost', () => submit({ type: 'discard', t: p.drawn }));
      if (o.riichi.length && !p.riichi) addBtn('リーチ', 'red', (e) => { S.riichiMode = !S.riichiMode; S.sel = null; e.target.textContent = S.riichiMode ? 'リーチ取消' : 'リーチ'; $('#msg').textContent = S.riichiMode ? 'リーチする場合に切る牌を選んでください（切れる牌だけ明るく表示）' : ''; renderHand(true); renderAssist(); });
      for (const t of o.ankan) addBtn('暗槓 ' + M.tileName(t), '', () => submit({ type: 'ankan', t }));
      for (const t of o.kakan) addBtn('加槓 ' + M.tileName(t), '', () => submit({ type: 'kakan', t }));
    });
  }
  function onTileTap(t) {
    if (!S.resolve || !S.req || S.req.kind !== 'turn') return;
    const o = S.req.options;
    if (S.riichiMode ? !o.riichi.includes(t) : !o.discards.includes(t)) return;
    if (S.sel === t) { submit({ type: 'discard', t, riichi: S.riichiMode }); return; }
    M.FX.sound('select'); M.FX.buzz(6);
    S.sel = t; renderHand(true); renderAssist();
  }
  function submit(a) {
    if (!S.resolve) return;
    if (a.type === 'discard' && a.riichi) S.flags.riichi = true;
    const r = S.resolve; S.resolve = null; S.req = null; S.sel = null; S.riichiMode = false;
    $('#actions').innerHTML = ''; $('#msg').textContent = '';
    r(a);
  }

  // ---------- 人間の反応（ロン・ポン・チー） ----------
  function humanReact(req) {
    return new Promise((resolve) => {
      S.resolve = resolve; S.req = null; S.sel = null;
      const g = S.game, o = req.opts, t = req.t;
      const adv = settings.assist ? M.Assist.react(g, 0, o, t) : null;
      renderHand(false);
      // 手牌を隠さないよう、画面下部のパネルに表示する
      const box = $('#assist');
      box.classList.remove('hide');
      let h = `<h4><span>${M.playerNames[req.from]} が <b>${M.tileName(t)}</b> を切りました</span>${tile(t, 'sm')}</h4>`;
      if (adv) h += adv.items.map((x) => `<div style="margin:3px 0">${x.rec ? '👉 ' : ''}${esc(x.text)}</div>`).join('') + `<div class="rec" style="margin-top:4px">おすすめ: ${({ ron: 'ロン', pon: 'ポン', chi: 'チー', minkan: '大明槓', pass: '見送り' })[adv.recommend] || '見送り'} <span class="mut">（目安。自分で判断してOK）</span></div>`;
      else h += `<div class="mut">アシスタントOFF：自分で判断しましょう。</div>`;
      box.innerHTML = h;
      $('#msg').textContent = '鳴く／ロンするかを選んでください';
      const ac = $('#actions'); ac.innerHTML = '';
      const done = (a) => { if (!S.resolve) return; const r = S.resolve; S.resolve = null; ac.innerHTML = ''; $('#msg').textContent = ''; r(a); };
      const add = (label, cls, a) => { const b = document.createElement('button'); b.textContent = label; b.className = cls || ''; b.onclick = () => done(a); ac.appendChild(b); };
      if (o.ron) add('ロン！', 'gold', { type: 'ron' });
      if (o.pon) add('ポン', '', { type: 'pon' });
      if (o.chi) for (const use of o.chi) add('チー ' + use.map((x) => M.tileShort(x)).join('') + '+' + M.tileShort(t), '', { type: 'chi', use });
      if (o.minkan) add('カン', 'ghost', { type: 'minkan' });
      add('パス', 'ghost', { type: 'pass' });
      window.__MJ_UI.reactDone = done;
    });
  }

  // ---------- 相手の読み ----------
  function showRead(i) {
    const g = S.game;
    const lines = M.readOpponent(g, i);
    let h = `<h3>${M.playerNames[i]} の読み（目安）</h3><p class="small">見えている捨て牌と副露だけから推測しています。外れることもあります。</p>`;
    h += lines.map((l) => `<div class="box"><span class="chip ${l.level === '確定' ? 'r' : 'o'}">${l.level}</span> ${esc(l.text)}</div>`).join('');
    if (g.pl[i].riichi) {
      const w = M.guessWaits(g, 0, i).slice(0, 8);
      h += `<div class="box"><h4>この人に危険な牌（無筋・目安）</h4><div class="row">${w.map((x) => tile(x.t, 'sm')).join('')}</div><div class="small">現物と筋以外の中張牌ほど危険です。</div></div>`;
    }
    modal(h);
  }

  // ---------- 局の結果 ----------
  function handHtml(h, win) {
    const list = M.listOf(h.hand);
    return `<div class="row">${tiles(list, 'sm')}${h.melds.map((m) => `<span class="row" style="margin-left:6px">${tiles(m.tiles, 'sm')}</span>`).join('')}${win != null ? `<span style="margin-left:6px">${tile(win, 'sm win')}</span>` : ''}</div>`;
  }
  /** 答え合わせ用: 実際の待ち・実際に付く役（ここは推測ではなく事実）と、手の傾向（目安）を分けて返す */
  function actualInfo(i, h) {
    const g = S.game;
    const fact = [];
    if (M.sum(h.hand) % 3 === 2) fact.push('和了形（ツモ和了）');
    else {
      const info = M.tenpaiInfo(g, i, h.hand);
      if (info) {
        fact.push('テンパイ。待ちと、そこで和了した場合に実際に付く役:');
        for (const w of info.waits) fact.push('　' + M.tileName(w.t) + '待ち（場に残り' + w.left + '枚）: ' + (w.ron ? M.yakuText(w.ron) : '役なし（ロン不可' + (w.tsumo ? '・ツモなら ' + M.yakuText(w.tsumo) : '') + '）') + (w.furiten ? ' ※フリテン' : ''));
      } else fact.push('ノーテン（' + M.shantenLabel(M.shanten(h.hand, h.melds.length)) + '）');
    }
    const plan = M.handPlan(h.hand, h.melds, g.seatWind(i), 0);
    const tend = [];
    if (plan.tanyao) tend.push('中張牌が多い（タンヤオ寄り）');
    if (plan.honitsu >= 0) tend.push(['萬', '筒', '索'][plan.honitsu] + 'と字牌が多い（染め手寄り）');
    if (plan.yakuhai.length) tend.push('役牌（' + plan.yakuhai.map(M.tileName).join('・') + '）の対子/刻子');
    if (plan.toitoi) tend.push('対子・刻子が多い（対々和寄り）');
    if (plan.chiitoi) tend.push('対子が多い（七対子寄り）');
    return { fact, tend };
  }
  function showResult(res) {
    return new Promise((resolve) => {
      const g = S.game;
      let h = '';
      if (res.kind === 'draw') {
        h += `<h3>流局</h3><p>テンパイ: ${res.tenpai.map((t, i) => (t ? M.playerNames[i] : null)).filter(Boolean).join('、') || 'なし'}</p>`;
      } else {
        const s = res.score;
        const who = M.playerNames[res.winner] + (res.kind === 'tsumo' ? ' のツモ和了' : ' のロン和了（' + M.playerNames[res.from] + ' が放銃）');
        h += `<h3>${who}</h3>${handHtml(res.hands[res.winner], res.kind === 'ron' ? res.tile : null)}`;
        h += `<div class="box">${s.yaku.concat(s.yakuman).map((y) => `<div class="yaku"><span>${y.name}</span><span>${y.mult ? (y.mult > 1 ? y.mult + '倍役満' : '役満') : y.han + '翻'}</span></div>`).join('')}<div class="big slam" style="margin-top:6px">${s.mult ? s.label : s.han + '翻 ' + s.fu + '符' + (s.label ? '（' + s.label + '）' : '')}</div><div>${res.kind === 'tsumo' ? (s.dealer ? s.pay.each + '点オール' : s.pay.fromOther + '・' + s.pay.fromDealer + '点') : s.pay.ron + '点'}</div></div>`;
        h += `<div class="big" style="font-size:32px;text-align:center">${res.deltas[res.winner] >= 0 ? '+' : ''}<span id="cnt">0</span>点</div>${res.deltas[res.winner] !== (res.kind === 'tsumo' ? 0 : 0) ? '<div class="small" style="text-align:center">実際の増減（供託・本場を含む）</div>' : ''}`;
        if (res.winner === 0 && settings.assist) h += `<div class="small">ドラ表示: ${tiles(res.indicators, 'xs')} ${res.ura.length ? ' 裏: ' + tiles(res.ura, 'xs') : ''}</div>`;
      }
      h += `<div class="box"><b>点数の動き</b><br>${res.deltas.map((d, i) => `${M.playerNames[i]} ${d >= 0 ? '+' : ''}${d}`).join('<br>')}</div>`;
      // 答え合わせ
      h += `<div class="box"><h4>🔍 答え合わせ（相手の手牌）</h4>`;
      for (let i = 1; i < 4; i++) {
        const hh = res.hands[i];
        const read = M.readOpponent(g, i).map((l) => '・' + esc(l.text)).join('<br>');
        const ai = actualInfo(i, hh);
        h += `<div style="margin:6px 0"><b>${M.playerNames[i]}</b>${hh.riichi ? ' <span class="chip r">リーチ</span>' : ''}${handHtml(hh)}<div class="small"><b>実際（事実）:</b><br>${ai.fact.map(esc).join('<br>')}</div>${ai.tend.length ? `<div class="small"><b>手の傾向（目安）:</b> ${esc(ai.tend.join(' ／ '))}</div>` : ''}${settings.assist ? `<div class="small"><b>見えていた情報からの読み:</b><br>${read}</div>` : ''}</div>`;
      }
      h += `</div><div class="row"><button class="gold" id="nx">次へ</button></div>`;
      const m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = `<div class="card">${h}</div>`;
      document.body.appendChild(m);
      if (res.kind !== 'draw') M.FX.countUp($('#cnt', m), res.deltas[res.winner], '', 800);
      $('#nx', m).onclick = () => { m.remove(); resolve(); };
    });
  }

  function showFinal() {
    return new Promise((resolve) => {
      const g = S.game;
      const order = [0, 1, 2, 3].sort((a, b) => g.points[b] - g.points[a] || a - b);
      const rank = order.indexOf(0);
      stats.games++; stats.ranks[rank]++; saveStats();
      S.over = true;
      const m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = `<div class="card"><h3>対局終了</h3><div class="big slam" style="font-size:40px;text-align:center">${['🥇','🥈','🥉','😢'][rank]} あなたは ${rank + 1}位</div><div class="box">${order.map((i, k) => `<div class="yaku"><span>${k + 1}位 ${M.playerNames[i]}</span><span>${g.points[i].toLocaleString()}点</span></div>`).join('')}</div><div class="row"><button class="gold" id="again">もう一局（新しい対局）</button><button class="ghost" id="home">タイトルへ</button></div></div>`;
      document.body.appendChild(m);
      if (rank === 0) { M.FX.confetti(140); M.FX.sound('fanfare'); } else M.FX.sound(rank === 3 ? 'lose' : 'win');
      $('#again', m).onclick = () => { m.remove(); startGame(); resolve(); };
      $('#home', m).onclick = () => { m.remove(); showTitle(); resolve(); };
    });
  }

  showTitle();
  window.__MJ_UI = { S, startGame, showLearn, submit }; // 動作確認用
})();
