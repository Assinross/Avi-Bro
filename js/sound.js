// Звуки Хардкора. Всё синтезируется кодом: каждый звук - готовая запись из нескольких слоёв (струна, свист, удар),
// по 3 варианта, чтобы повтор не резал слух. Громкость всех звуков выровнена, общий выход - через эхо леса и ограничитель.
// Аркада и выживание играют прежние звуки из fx.js.
(function (AB) {
  const T = AB.Tones = {}, SR = 32000, TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24]; // мягкий лад: любые ноты вместе звучат стройно
  const note = (n, base) => (base || 220) * Math.pow(2, PENTA[Math.max(0, Math.min(PENTA.length - 1, n))] / 12);

  /* ---------------- Синтез ----------------
   * Слой: k - 's' синус, 't' мягкий треугольник, 'n' шум, 'p' струна; f - [от, до, за сколько сек], a - нарастание, d - затухание, v - громкость,
   * at - задержка, q - узость полосы шума, fm - [отношение, глубина, затухание] для звона */
  function render(dur, layers) {
    const N = Math.floor(dur * SR), out = new Float32Array(N);
    for (const L of layers) {
      const s0 = Math.floor((L.at || 0) * SR), f = Array.isArray(L.f) ? L.f : [L.f, L.f, 1], a = L.a || 0.002, v = L.v === undefined ? 1 : L.v;
      let ph = 0, mp = 0, lo = 0, bp = 0, line = null, li = 0;
      if (L.k === 'p') { line = new Float32Array(Math.max(8, Math.round(SR / f[0]))); let z = 0; for (let i = 0; i < line.length; i++) line[i] = z += ((Math.random() * 2 - 1) - z) * 0.45; }
      for (let i = s0; i < N; i++) {
        const t = (i - s0) / SR, env = (t < a ? t / a : Math.exp(-(t - a) / L.d));
        if (t > a && env < 0.0004) break;
        const fr = f[1] + (f[0] - f[1]) * Math.exp(-t / f[2]);
        let y;
        if (L.k === 'n') { const c = 2 * Math.sin(Math.PI * Math.min(fr, 5200) / SR), q = 1 / (L.q || 1); lo += c * bp; const hi = (Math.random() * 2 - 1) - lo - q * bp; bp += c * hi; y = bp * q; }
        else if (line) { const j = (li + 1) % line.length; y = line[li]; line[li] = (line[li] + line[j]) * 0.4985; li = j; }
        else {
          const m = L.fm ? Math.sin(mp) * L.fm[1] * Math.exp(-t / L.fm[2]) : 0;
          if (L.fm) mp += TAU * fr * L.fm[0] / SR;
          y = Math.sin(ph + m); if (L.k === 't') y = y - Math.sin(3 * (ph + m)) / 9;
          ph += TAU * fr / SR;
        }
        out[i] += y * env * v;
      }
    }
    return out;
  }
  // Одинаковая ощутимая громкость: по самому громкому отрезку в 40 мс; края без щелчков
  function level(d, loud) {
    { let z = 0; for (let i = 0; i < d.length; i++) d[i] = z += (d[i] - z) * 0.5; } // приглушаем резкий верх
    const w = Math.floor(SR * 0.04); let best = 0, sum = 0, pk = 0;
    for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; if (i >= w) sum -= d[i - w] * d[i - w]; if (sum > best) best = sum; pk = Math.max(pk, Math.abs(d[i])); }
    const g = Math.min(loud * 0.25 / Math.sqrt(best / w || 1), 0.95 / (pk || 1)), F = Math.min(d.length, Math.floor(SR * 0.012));
    for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, (d.length - 1 - i) / F, i / 24);
    return d;
  }

  /* ---------------- Набор звуков: [громкость, пауза между повторами в мс, эхо 0..1, слои] ---------------- */
  const bell = (f, at, v, d) => ({ k: 's', f, at, v, d: d || 0.28, a: 0.004, fm: [2, 0.7, 0.09] });
  const chord = (ns, step, base, d) => ns.map((n, i) => bell(note(n, base), i * step, 0.8, d));
  const D = {
    // выстрелы
    bow:     [0.62, 60, 0.2,  j => [0.34, [{ k: 'p', f: 165 * j, d: 0.09, v: 1.1 }, { k: 's', f: [210 * j, 95, 0.03], d: 0.05, v: 0.7 }, { k: 'n', f: [2600 * j, 900, 0.09], q: 1.6, a: 0.012, d: 0.07, v: 0.55 }]]],
    volley:  [0.85, 80, 0.3,  j => [0.6, [0, 0.028, 0.055, 0.085].flatMap((at, i) => [{ k: 'p', f: (150 + i * 22) * j, at, d: 0.1, v: 0.8 }, { k: 'n', f: [3000 - i * 250, 800, 0.12], at, q: 1.5, a: 0.015, d: 0.1, v: 0.45 }]).concat({ k: 's', f: [150, 60, 0.05], d: 0.09, v: 0.8 })]],
    xbow:    [0.75, 60, 0.25, j => [0.4, [{ k: 'p', f: 98 * j, d: 0.1, v: 1.2 }, { k: 's', f: [180 * j, 62, 0.03], d: 0.08, v: 1 }, { k: 'n', f: [1700, 500, 0.06], q: 1.2, d: 0.05, v: 0.6 }]]],
    toss:    [0.5, 60, 0.12,  j => [0.26, [{ k: 'n', f: [700 * j, 1700 * j, 0.06], q: 2, a: 0.03, d: 0.05, v: 1 }, { k: 's', f: [240 * j, 140, 0.05], d: 0.05, v: 0.25 }]]],
    gun:     [0.8, 60, 0.35,  j => [0.42, [{ k: 'n', f: [2600 * j, 260, 0.03], q: 0.8, d: 0.06, v: 1.1 }, { k: 's', f: [170 * j, 48, 0.035], d: 0.1, v: 1.2 }]]],
    nail:    [0.4, 55, 0.08,  j => [0.16, [{ k: 'n', f: [2200 * j, 1200, 0.02], q: 1.4, d: 0.02, v: 0.8 }, { k: 's', f: [330 * j, 160, 0.02], d: 0.035, v: 0.8 }]]],
    lob:     [0.75, 60, 0.3,  j => [0.4, [{ k: 's', f: [230 * j, 70, 0.05], d: 0.1, v: 1.2 }, { k: 'n', f: [900, 320, 0.07], q: 1, a: 0.006, d: 0.09, v: 0.6 }]]],
    plasma:  [0.5, 60, 0.3,   j => [0.36, [{ k: 't', f: [note(5) * 1.5 * j, note(5) * j, 0.04], d: 0.09, v: 0.9, a: 0.004, fm: [0.5, 1.2, 0.06] }, { k: 'n', f: [3200, 1200, 0.06], q: 2, a: 0.01, d: 0.05, v: 0.2 }]]],
    beam:    [0.5, 70, 0.3,   j => [0.36, [{ k: 't', f: [note(7) * 1.35 * j, note(5) * j, 0.05], a: 0.008, d: 0.1, v: 0.7, fm: [1.01, 0.8, 0.12] }, { k: 's', f: [note(0) * j, note(0) * j * 0.9, 0.1], a: 0.008, d: 0.1, v: 0.6 }, { k: 'n', f: [2400, 1500, 0.1], q: 3, a: 0.01, d: 0.07, v: 0.25 }]]],
    flame:   [0.38, 90, 0.1,  j => [0.36, [{ k: 'n', f: [500 * j, 1100, 0.12], q: 0.8, a: 0.05, d: 0.1, v: 1 }]]],
    // приёмы и заклинания
    spark:   [0.62, 70, 0.35, j => [0.45, [0, 0.03, 0.055, 0.1].map((at, i) => ({ k: 'n', f: [3600 * j - i * 400, 1500, 0.03], at, q: 1.5, d: 0.025, v: 0.6 })).concat({ k: 't', f: [620 * j, 180, 0.05], d: 0.1, v: 0.6, fm: [1.5, 1.6, 0.08] })]],
    quake:   [1.0, 90, 0.35,  j => [0.9, [{ k: 's', f: [105 * j, 38, 0.09], d: 0.24, v: 1.3 }, { k: 'n', f: [420, 140, 0.15], q: 0.8, a: 0.008, d: 0.2, v: 1 }, { k: 'n', f: 900, at: 0.12, q: 1, a: 0.05, d: 0.16, v: 0.18 }]]],
    dash:    [0.6, 80, 0.25,  j => [0.36, [{ k: 'n', f: [500 * j, 2600 * j, 0.09], q: 1.4, a: 0.05, d: 0.07, v: 1 }, { k: 's', f: [180, 330, 0.08], a: 0.03, d: 0.06, v: 0.25 }]]],
    whirl:   [0.8, 120, 0.3,  j => [0.7, [0, 0.13, 0.26].map((at, i) => ({ k: 'n', f: [700 * j, 2200 + i * 200, 0.08], at, q: 1.8, a: 0.05, d: 0.06, v: 1 })).concat(bell(note(4) * j, 0.02, 0.18, 0.2))]],
    ice:     [0.8, 120, 0.6,  j => [1.3, chord([5, 7, 9, 10, 8], 0.045, 440 * j, 0.3).map(l => ({ ...l, v: 0.4 })).concat({ k: 'n', f: [5200, 1400, 0.2], q: 1.2, a: 0.02, d: 0.2, v: 0.6 }, { k: 's', f: [160, 60, 0.08], d: 0.14, v: 0.9 })]],
    glass:   [0.5, 80, 0.4,   j => [0.5, [0, 0.03, 0.07].map((at, i) => bell(note(6 + i * 2, 440) * j, at, 0.5, 0.08)).concat({ k: 'n', f: [4200, 2200, 0.05], q: 1.4, d: 0.04, v: 0.6 })]],
    cast:    [0.5, 120, 0.5,  j => [0.8, chord([0, 3, 5], 0.05, 330 * j, 0.2)]],
    thunder: [1.0, 140, 0.6,  j => [1.6, [{ k: 'n', f: [2600 * j, 220, 0.05], q: 0.8, d: 0.12, v: 1.1 }, { k: 'n', f: [320, 90, 0.4], at: 0.05, q: 0.8, a: 0.05, d: 0.42, v: 1.3 }, { k: 's', f: [80, 36, 0.2], d: 0.35, v: 0.8 }]]],
    // удары
    hit:     [0.42, 50, 0.06, j => [0.16, [{ k: 's', f: [240 * j, 85, 0.02], d: 0.035, v: 1.1 }, { k: 'n', f: [1100 * j, 500, 0.02], q: 1, d: 0.022, v: 0.6 }]]],
    crit:    [0.62, 60, 0.2,  j => [0.36, [{ k: 's', f: [260 * j, 65, 0.03], d: 0.07, v: 1.2 }, { k: 'n', f: [2400 * j, 700, 0.02], q: 1, d: 0.035, v: 0.7 }, bell(note(7, 330) * j, 0.004, 0.28, 0.09)]]],
    heavy:   [0.9, 80, 0.3,   j => [0.5, [{ k: 's', f: [190 * j, 42, 0.05], d: 0.13, v: 1.3 }, { k: 'n', f: [1500, 300, 0.04], q: 0.9, d: 0.06, v: 0.8 }]]],
    die:     [0.48, 70, 0.25, j => [0.42, [{ k: 's', f: [190 * j, 60, 0.09], a: 0.006, d: 0.11, v: 0.9 }, { k: 'n', f: [900, 260, 0.1], q: 0.9, a: 0.008, d: 0.09, v: 0.8 }]]],
    dieBig:  [0.95, 100, 0.5, j => [1.3, [{ k: 's', f: [130 * j, 34, 0.25], a: 0.01, d: 0.34, v: 1.2 }, { k: 'n', f: [700, 130, 0.25], q: 0.8, a: 0.01, d: 0.3, v: 1 }]]],
    hurt:    [0.8, 120, 0.15, j => [0.34, [{ k: 's', f: [165 * j, 70, 0.06], d: 0.1, v: 1.2 }, { k: 'n', f: [700, 300, 0.05], q: 1, d: 0.05, v: 0.6 }]]],
    boom:    [0.95, 80, 0.45, j => [1.0, [{ k: 'n', f: [1500 * j, 160, 0.07], q: 0.7, a: 0.003, d: 0.2, v: 1.2 }, { k: 's', f: [120 * j, 36, 0.08], d: 0.24, v: 1.3 }]]],
    swing:   [0.42, 70, 0.1,  j => [0.26, [{ k: 'n', f: [800 * j, 2000 * j, 0.06], q: 1.6, a: 0.045, d: 0.045, v: 1 }]]],
    // лес, добыча, лагерь
    chop:    [0.6, 60, 0.18,  j => [0.24, [{ k: 's', f: [310 * j, 170, 0.02], d: 0.045, v: 1 }, { k: 's', f: 620 * j, d: 0.022, v: 0.35 }, { k: 'n', f: [1700 * j, 800, 0.02], q: 1.1, d: 0.025, v: 0.7 }]]],
    mine:    [0.5, 60, 0.25,  j => [0.34, [bell(1150 * j, 0, 0.45, 0.07), { k: 'n', f: [2600, 1400, 0.02], q: 1.4, d: 0.025, v: 0.7 }, { k: 's', f: [260, 130, 0.02], d: 0.04, v: 0.8 }]]],
    fell:    [0.8, 120, 0.4,  j => [1.0, [{ k: 'n', f: [1400, 380, 0.2], q: 0.9, a: 0.09, d: 0.2, v: 0.8 }, { k: 's', f: [95 * j, 40, 0.1], at: 0.22, d: 0.2, v: 1.3 }, { k: 'n', f: [500, 180, 0.1], at: 0.22, q: 0.8, d: 0.14, v: 0.9 }]]],
    pick:    [0.36, 60, 0.2,  j => [0.24, [{ k: 's', f: [note(5, 330) * j, note(7, 330) * j, 0.02], a: 0.004, d: 0.055, v: 1 }]]],
    eat:     [0.45, 90, 0.05, j => [0.4, [0, 0.13].map(at => ({ k: 'n', f: [1300 * j, 600, 0.03], at, q: 1.3, a: 0.004, d: 0.035, v: 1 }))]],
    plant:   [0.45, 80, 0.1,  j => [0.3, [{ k: 'n', f: [700 * j, 300, 0.05], q: 1, a: 0.008, d: 0.07, v: 1 }]]],
    build:   [0.65, 100, 0.25, j => [0.5, [0, 0.14].flatMap((at, i) => [{ k: 's', f: [(250 + i * 50) * j, 130, 0.03], at, d: 0.06, v: 1 }, { k: 'n', f: [1300, 600, 0.03], at, q: 1, d: 0.03, v: 0.6 }])]],
    chest:   [0.6, 120, 0.5,  j => [1.2, chord([0, 2, 3, 5], 0.075, 440, 0.26)]],
    level:   [0.7, 200, 0.6,  j => [1.7, chord([0, 3, 5, 7, 8], 0.085, 330, 0.36).concat({ k: 't', f: 165, a: 0.05, d: 0.45, v: 0.5 })]],
    lamp:    [0.6, 150, 0.6,  j => [1.3, chord([3, 7], 0.09, 330, 0.4)]],
    click:   [0.3, 40, 0,     j => [0.09, [{ k: 's', f: [620, 460, 0.015], d: 0.02, v: 1 }]]],
    growl:   [0.6, 150, 0.3,  j => [0.6, [{ k: 't', f: [92 * j, 64, 0.2], a: 0.06, d: 0.16, v: 1, fm: [0.27, 3, 0.4] }, { k: 'n', f: [420, 240, 0.2], q: 1.4, a: 0.05, d: 0.14, v: 0.6 }]]],
    howl:    [0.6, 400, 0.8,  j => [2.0, [{ k: 's', f: [240 * j, 415 * j, 0.22], a: 0.18, d: 0.5, v: 1 }, { k: 's', f: [482 * j, 832 * j, 0.22], a: 0.2, d: 0.35, v: 0.2 }]]],
    boss:    [1.0, 500, 0.7,  j => [2.6, [{ k: 't', f: [73, 55, 0.8], a: 0.12, d: 0.8, v: 1.1, fm: [0.5, 1.6, 0.9] }, { k: 't', f: 110, a: 0.3, d: 0.7, v: 0.5 }, { k: 'n', f: [260, 90, 0.6], q: 0.8, a: 0.08, d: 0.6, v: 0.7 }]]],
    caw:     [0.35, 300, 0.5, j => [0.5, [0, 0.2].map(at => ({ k: 't', f: [560 * j, 430, 0.08], at, a: 0.015, d: 0.06, v: 1, fm: [0.24, 2.4, 0.2] }))]],
    // окружение: отдельные голоса леса
    bird:    [0.2, 0, 0.8,    j => [0.6, [0, 0.11, 0.2].map((at, i) => ({ k: 's', f: [(2100 + i * 260) * j, (2600 - i * 200) * j, 0.03], at, a: 0.012, d: 0.035, v: 1 - i * 0.2 }))]],
    cricket: [0.1, 0, 0.35,   j => [0.5, [0, 0.055, 0.11, 0.165].map(at => ({ k: 's', f: 3900 * j, at, a: 0.012, d: 0.012, v: 1 }))]],
    owl:     [0.24, 0, 0.9,   j => [1.3, [[0, 0.16], [0.42, 0.3]].map(([at, d]) => ({ k: 's', f: [345 * j, 318 * j, 0.1], at, a: 0.05, d, v: 1 }))]],
    crackle: [0.2, 0, 0.1,    j => [0.2, [0, rnd(0.03, 0.07), rnd(0.08, 0.14)].map(at => ({ k: 'n', f: rnd(900, 2400), at, q: 1.6, d: rnd(0.004, 0.014), v: rnd(0.4, 1) }))]],
  };
  T.names = Object.keys(D);
  const bank = {};
  T.sample = function (k, i) { // вариант i: чуть другая высота и свой рисунок шума
    const b = bank[k] || (bank[k] = []);
    if (!b[i]) { const [dur, layers] = D[k][3]([1, 0.94, 1.06][i]); b[i] = level(render(dur, layers), D[k][0]); }
    return b[i];
  };

  // Собираем все звуки заранее в отдельном потоке: кадры игры не ждут. Нет потока - по одному в свободные мгновения
  let warm = 0;
  T.warm = function () {
    if (warm) return; warm = 1;
    const list = T.names.flatMap(k => [0, 1, 2].map(i => [k, i])).sort((a, b) => a[1] - b[1]), idle = window.requestIdleCallback || (f => setTimeout(f, 30));
    const byIdle = () => { warm = 1; idle(step); };
    const step = () => { const q = list.shift(); if (!q) { warm = 2; return; } T.sample(q[0], q[1]); idle(step, { timeout: 200 }); };
    let w = null;
    try {
      w = new Worker(URL.createObjectURL(new Blob([`const SR=${SR},TAU=Math.PI*2;${render}${level}onmessage=e=>{const [k,i,dur,ls,loud]=e.data,d=level(render(dur,ls),loud);postMessage([k,i,d],[d.buffer]);};`], { type: 'text/javascript' })));
    } catch (e) { byIdle(); return; }
    let left = list.length;
    w.onmessage = e => { const [k, i, d] = e.data, b = bank[k] || (bank[k] = []); if (!b[i]) b[i] = d; if (!--left) { warm = 2; w.terminate(); } };
    w.onerror = () => { w.terminate(); if (warm !== 2) byIdle(); };
    for (const [k, i] of list) { const [dur, layers] = D[k][3]([1, 0.94, 1.06][i]); w.postMessage([k, i, dur, layers, D[k][0]]); }
  };
  T.ready = () => warm === 2;

  /* ---------------- Какой звук у события ---------------- */
  const SHOT = { arrow: 'bow', firearrow: 'bow', bolt: 'xbow', bullet: 'gun', pellet: 'gun', nail: 'nail', rivet: 'nail', dart: 'nail', rocket: 'lob', grenade: 'lob', boulder: 'lob', plasma: 'plasma', packet: 'plasma', flame: 'flame' };
  const BIG = { giant: 1, golem: 1, brute: 1, packlord: 1, witch: 1 };
  const BY = {
    shoot: e => SHOT[e.w] || 'toss', beam: () => 'beam', bolt: () => 'spark', volley: () => 'volley', quake: () => 'quake', dash: () => 'dash', cast: () => 'cast', icewave: () => 'ice', shards: () => 'glass',
    whirl: (e, k) => (k === 'swing' ? 'whirl' : null), skybolt: () => 'thunder', lightning: () => 'thunder', heavy: () => 'heavy', slam: (e, k) => (k === 'thud' ? 'heavy' : null), lamp: () => 'lamp', xplvl: () => 'level', lvl: () => 'level', fuse: () => 'level',
    hit: e => (e.c ? 'crit' : 'hit'), die: e => (BIG[e.t] || (AB.isBoss && AB.isBoss(e.t)) ? 'dieBig' : 'die'), howl: () => 'howl',
  };
  const ALIAS = { zap: 'plasma', laser: 'thunder', boltw: 'xbow', miss: 'swing', night: 'howl', xp: 'pick', thud: 'chop' };

  /* ---------------- Выход: громкость, эхо, ограничитель ---------------- */
  let bus = null;
  function out() {
    const a = AB.Sound.ctx; if (bus && bus.a === a) return bus;
    const g = (v, to) => { const n = a.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const lim = a.createDynamicsCompressor(); lim.threshold.value = -16; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.16; lim.connect(a.destination);
    const main = g(1, lim), amb = g(0, lim), rev = a.createConvolver(), N = Math.floor(a.sampleRate * 1.1), ir = a.createBuffer(2, N, a.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let z = 0; for (let i = 0; i < N; i++) { z += ((Math.random() * 2 - 1) - z) * 0.35; d[i] = z * Math.exp(-i / a.sampleRate / 0.22) * (i < 500 ? i / 500 : 1); } }
    rev.buffer = ir; const wet = g(0.5, lim); rev.connect(wet);
    // ветер: длинный мягкий шум по кругу, концы сшиты
    const M = SR * 6, w = a.createBuffer(1, M, SR), d = w.getChannelData(0); let z = 0, y = 0; const X = SR;
    const raw = new Float32Array(M + X); for (let i = 0; i < raw.length; i++) { z += ((Math.random() * 2 - 1) - z) * 0.05; y += (z - y) * 0.05; raw[i] = y; }
    for (let i = 0; i < M; i++) { const f = i < X ? i / X : 1; d[i] = (raw[i] * Math.sqrt(f) + (i < X ? raw[M + i] * Math.sqrt(1 - f) : 0)) * (2.2 + Math.sin(i / M * TAU) + 0.6 * Math.sin(i / M * TAU * 3)); }
    const ws = a.createBufferSource(); ws.buffer = w; ws.loop = true; ws.connect(amb); ws.start();
    return bus = { a, main, amb, rev, live: 0 };
  }
  T.vol = (() => { try { return Object.assign({ fx: 60, amb: 50 }, JSON.parse(localStorage.getItem('avibro-vol'))); } catch (e) { return { fx: 60, amb: 50 }; } })();
  T.setVol = function (k, v) { T.vol[k] = v; try { localStorage.setItem('avibro-vol', JSON.stringify(T.vol)); } catch (e) { /* */ } };
  const last = {}; let chain = 0, chainT = 0;
  function voice(k, v, pan, rate, ambient) {
    const o = out(), a = o.a, i = Math.floor(Math.random() * 3), pcm = T.sample(k, i);
    if (!pcm.buf || pcm.ctx !== a) { pcm.buf = a.createBuffer(1, pcm.length, SR); pcm.buf.copyToChannel(pcm, 0); pcm.ctx = a; }
    const s = a.createBufferSource(), g = a.createGain(); s.buffer = pcm.buf; s.playbackRate.value = rate; g.gain.value = v; s.connect(g);
    let end = g; if (a.createStereoPanner && pan) { end = a.createStereoPanner(); end.pan.value = pan; g.connect(end); }
    end.connect(ambient ? o.amb : o.main);
    if (D[k][2] && !ambient) { const e = a.createGain(); e.gain.value = D[k][2]; end.connect(e); e.connect(o.rev); }
    o.live++; s.onended = () => { o.live--; }; s.start();
  }
  T.play = function (k, v, src) {
    const S = AB.Sound; if (!S.ctx || v <= 0.02 || T.vol.fx <= 0) return;
    const by = src && BY[src.k]; let id = by ? by(src, k) : ALIAS[k] || k;
    if (!id || !D[id]) return;
    const now = performance.now(), gap = now - (last[id] || -1e9); if (gap < D[id][1]) return;
    if (bus && bus.live > 22 && D[id][0] < 0.7) return; // свалка: мелкие звуки уступают крупным
    last[id] = now;
    let rate = rnd(0.97, 1.03), vol = v * (gap < 260 ? 0.75 : 1) * window.CONFIG.SOUND_VOLUME * T.vol.fx / 60 * 1.5;
    if (k === 'xp') { chain = now - chainT < 700 ? Math.min(chain + 1, 7) : 0; chainT = now; rate = note(chain, 1); } // опыт подряд звучит всё выше
    const pan = src && src.x !== undefined && AB.FX ? Math.max(-0.6, Math.min(0.6, (src.x - AB.FX.listener.x) / 700)) : 0;
    try { voice(id, vol, pan, rate); } catch (e) { /* звук не критичен */ }
  };

  /* ---------------- Лес: ветер, птицы днём, сверчки и сова ночью, треск костра рядом ---------------- */
  setInterval(function () {
    if (AB.Hardcore.on() || (AB.App && AB.App.diff === 'hardcore')) T.warm();
    const S = AB.Sound, App = AB.App; if (!S || !S.ctx || S.ctx.state !== 'running' || !App) return;
    const G = App.G, on = AB.Hardcore.on() && App.state === 'play' && !App.paused && !document.hidden && G && T.vol.amb > 0;
    if (!on && !bus) return;
    const o = out(), base = on ? window.CONFIG.SOUND_VOLUME * T.vol.amb / 50 : 0;
    o.amb.gain.setTargetAtTime(base, o.a.currentTime, 0.4); if (!on) return;
    const me = App.me && App.me(), n = G.nightF || 0;
    try {
      if (n < 0.4 && Math.random() < 0.05) voice('bird', rnd(0.5, 1), rnd(-0.8, 0.8), rnd(0.85, 1.15), 1);
      if (n > 0.6 && Math.random() < 0.3) voice('cricket', rnd(0.5, 1), rnd(-0.8, 0.8), rnd(0.95, 1.05), 1);
      if (n > 0.6 && Math.random() < 0.012) voice('owl', 0.8, rnd(-0.7, 0.7), rnd(0.95, 1.05), 1);
      const f = me && G.fires && G.fires.find(q => q.fuel > 0 && AB.dist(q.x, q.y, me.x, me.y) < 260);
      if (f && Math.random() < 0.6) voice('crackle', 1 - AB.dist(f.x, f.y, me.x, me.y) / 260, Math.max(-0.6, Math.min(0.6, (f.x - me.x) / 260)), rnd(0.8, 1.2), 1);
    } catch (e) { /* */ }
  }, 250);
})(window.AB);
