/* fx.js — 効果音（WebAudioで合成。音声ファイル不要）・バナー・紙吹雪・振動。ゲームのルールには触れない */
(function () {
  const M = window.MJ;
  let ctx = null;
  const FX = { enabled: true, vibrate: true };

  function ac() {
    if (!FX.enabled) return null;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    } catch (e) {
      return null;
    }
  }
  /** 単音。f=周波数 t=開始(秒) d=長さ w=波形 v=音量 f2=終了周波数 */
  function tone(f, t, d, w = "sine", v = 0.18, f2) {
    const c = ac();
    if (!c) return;
    const o = c.createOscillator(),
      g = c.createGain(),
      s = c.currentTime + t;
    o.type = w;
    o.frequency.setValueAtTime(f, s);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, s + d);
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(v, s + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, s + d);
    o.connect(g);
    g.connect(c.destination);
    o.start(s);
    o.stop(s + d + 0.02);
  }
  function noise(t, d, v = 0.25, hp = 1500) {
    const c = ac();
    if (!c) return;
    const n = Math.floor(c.sampleRate * d),
      buf = c.createBuffer(1, n, c.sampleRate),
      a = buf.getChannelData(0);
    for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain(),
      s = c.currentTime + t;
    src.buffer = buf;
    f.type = "highpass";
    f.frequency.value = hp;
    g.gain.value = v;
    src.connect(f);
    f.connect(g);
    g.connect(c.destination);
    src.start(s);
  }
  const SND = {
    tap() {
      tone(660, 0, 0.06, "triangle", 0.1);
    },
    select() {
      tone(880, 0, 0.07, "triangle", 0.12);
    },
    draw() {
      noise(0, 0.05, 0.12, 3000);
      tone(520, 0, 0.05, "sine", 0.06);
    },
    discard() {
      noise(0, 0.07, 0.35, 900);
      tone(170, 0, 0.1, "square", 0.16, 70);
    },
    call() {
      tone(523, 0, 0.1, "square", 0.14);
      tone(784, 0.09, 0.16, "square", 0.14);
    },
    riichi() {
      for (let i = 0; i < 5; i++)
        tone(700 + i * 160, i * 0.05, 0.2, "sawtooth", 0.09);
      tone(120, 0, 0.35, "sine", 0.25, 50);
    },
    win() {
      [523, 659, 784, 1047, 1319].forEach((f, i) =>
        tone(f, i * 0.09, 0.32, "square", 0.13),
      );
      tone(130, 0, 0.5, "sine", 0.3, 55);
      noise(0, 0.3, 0.2, 400);
    },
    lose() {
      [392, 330, 262].forEach((f, i) =>
        tone(f, i * 0.16, 0.3, "triangle", 0.16),
      );
    },
    draw0() {
      tone(440, 0, 0.25, "sine", 0.12);
      tone(392, 0.2, 0.3, "sine", 0.12);
    },
    fanfare() {
      [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
        tone(f, i * 0.12, 0.35, "square", 0.12),
      );
    },
    count() {
      tone(1200, 0, 0.025, "square", 0.04);
    },
  };
  FX.sound = (n) => {
    if (FX.enabled && SND[n]) SND[n]();
  };
  FX.buzz = (ms) => {
    if (FX.vibrate && navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch (e) {
        /* 非対応端末は無視 */
      }
    }
  };

  function layer() {
    let l = document.getElementById("fx");
    if (!l) {
      l = document.createElement("div");
      l.id = "fx";
      document.body.appendChild(l);
    }
    return l;
  }
  /** 画面中央に大きく文字を出す（ポン！ロン！など）。kind: call | riichi | win */
  FX.banner = (text, kind = "call", sub = "") => {
    const l = layer(),
      b = document.createElement("div");
    b.className = "banner " + kind + (text.length <= 3 ? " big2" : "");
    b.textContent = text;
    l.appendChild(b);
    let s = null;
    if (sub) {
      s = document.createElement("div");
      s.className = "banner sub " + kind;
      s.textContent = sub;
      l.appendChild(s);
    }
    setTimeout(() => {
      b.remove();
      if (s) s.remove();
    }, 1050);
  };
  FX.flash = () => {
    const f = document.createElement("div");
    f.className = "flash";
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 520);
  };
  FX.shake = () => {
    const a = document.getElementById("app");
    if (!a) return;
    a.classList.remove("shake");
    void a.offsetWidth;
    a.classList.add("shake");
    setTimeout(() => a.classList.remove("shake"), 480);
  };
  FX.confetti = (n = 60) => {
    const l = layer(),
      cols = ["#ff4fa3", "#ffd23f", "#6df0ff", "#7cff6b", "#ff7a3d", "#b48cff"];
    for (let i = 0; i < n; i++) {
      const c = document.createElement("div");
      c.className = "confetti";
      c.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};--x:${(Math.random() - 0.5) * 160}px;--r:${Math.random() * 900 - 300}deg;--t:${1.4 + Math.random() * 1.4}s;animation-delay:${Math.random() * 0.35}s`;
      l.appendChild(c);
      setTimeout(() => c.remove(), 3400);
    }
  };
  /** 数字のカウントアップ（点数表示用）。el の textContent を 0 から to まで動かす */
  FX.countUp = (el, to, suffix = "", ms = 700) => {
    if (!el) return;
    const t0 = performance.now();
    let last = -1;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms),
        v = Math.round(to * (1 - Math.pow(1 - k, 3)));
      el.textContent = v.toLocaleString() + suffix;
      const tick = Math.floor(k * 12);
      if (tick !== last) {
        last = tick;
        SND.count();
      }
      if (k < 1 && document.body.contains(el)) requestAnimationFrame(step);
      else el.textContent = to.toLocaleString() + suffix;
    };
    requestAnimationFrame(step);
  };
  M.FX = FX;
})();
