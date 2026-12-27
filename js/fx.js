// Визуальные эффекты (частицы, всплывающие надписи, сообщения) и синтезированные звуки.
(function (AB) {
  const FX = AB.FX = { parts: [], toasts: [], shake: 0, flash: 0, myId: 0, listener: { x: 0, y: 0 } };
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);

  FX.reset = function () { FX.parts = []; FX.toasts = []; FX.shake = 0; FX.flash = 0; FX.lightF = 0; };

  FX.add = function (p) {
    if (FX.parts.length >= window.CONFIG.PARTICLES_MAX) FX.parts.shift();
    p.life = p.max = p.life || 1;
    FX.parts.push(p);
    return p;
  };
  function burst(x, y, n, colors, spd, opt) {
    opt = opt || {};
    for (let i = 0; i < n; i++) {
      const a = opt.dir !== undefined ? opt.dir + rnd(-opt.spread, opt.spread) : rnd(0, TAU);
      const s = rnd(spd * 0.3, spd);
      FX.add({ t: opt.type || 'p', x, y, z: opt.z || 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: rnd(40, 140) * (opt.up || 1),
        g: opt.g !== undefined ? opt.g : 380, life: rnd(0.4, 0.9) * (opt.life || 1), size: rnd(1.5, 3.5) * (opt.size || 1), c: colors[(Math.random() * colors.length) | 0], rot: rnd(0, TAU), vr: rnd(-8, 8) });
    }
  }
  FX.burst = burst;
  const el = (t, ev, life, o) => FX.add(Object.assign({ t, x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life }, o)); // неподвижный эффект на месте события
  FX.text = function (x, y, s, c, big) { FX.add({ t: 'txt', x, y, z: 20, vx: rnd(-10, 10), vy: 0, vz: 60, g: 90, life: 0.9, s, c, big }); };
  FX.toast = function (s, c) {
    FX.toasts.push({ s, c: c || '#ffe7a8', t: 4 });
    if (FX.toasts.length > 5) FX.toasts.shift();
  };

  const BLOOD = { wolf: ['#8e1c1c', '#b3302a', '#5e1010'], alpha: ['#8e1c1c', '#b3302a', '#5e1010'], ghoul: ['#4c6b2a', '#2f4a1a', '#7a8f3a'], shade: ['#6a3fa0', '#9b6ad8', '#2a1840'], brute: ['#6a1c1c', '#3a4a1a', '#8e2c1c'], skeleton: ['#ddd6c2', '#b8b09a', '#8a8474'], zombie: ['#6f8a4a', '#465c2a', '#2e4020'], archer: ['#ddd6c2', '#b8b09a', '#8a8474'], lich: ['#9b6ad8', '#5a3f8a', '#2a1840'], bandit: ['#8e1c1c', '#b3302a', '#5e1010'], robber: ['#8e1c1c', '#b3302a', '#5e1010'], alien: ['#6aff9a', '#2ac870', '#c8ffe0'], bonewolf: ['#ddd6c2', '#b8b09a', '#8a8474'], crone: ['#9b6ad8', '#6a8a4a', '#2a1840'], shroom: ['#efe2c0', '#d0402a', '#e8a0c0'], bear: ['#8e1c1c', '#6a4428', '#5e1010'] };

  // Конец ствола: отсюда выходят луч и молния. dist - расстояние до цели, чтобы не проскочить её вплотную
  const muzzle = (x, y, a, dist) => { const d = Math.min(30, dist * 0.6); return [x + Math.cos(a) * d, y - 3 + Math.sin(a) * d]; };
  FX.play = function (ev) {
    if (ev.pid !== undefined && AB.Hardcore.on()) { // выстрел героя: оружие смотрит по направлению выстрела
      if (ev.k === 'aim') { const p = AB.App.G && AB.App.G.players.find(q => q.id === ev.pid); if (p) { p._aim = ev.a; p._aimT = 1.1; } return; }
      if (ev.k === 'beam') { const y0 = ev.y + 12, a = Math.atan2(ev.y2 - ev.y, ev.x2 - ev.x), m = muzzle(ev.x, y0, a, 99); ev = Object.assign({}, ev, { x: m[0], y: m[1], y2: ev.y2 + 9 }); }
      if (ev.k === 'bolt') { const [f, g] = ev.pts, x = f[0], y = f[1], m = muzzle(x, y, Math.atan2(g[1] - y, g[0] - x), AB.dist(x, y, g[0], g[1])); ev = Object.assign({}, ev, { pts: [[m[0], m[1] + 10], ...ev.pts.slice(1)] }); }
    }
    Sound.src = ev; // звук знает, какое событие его вызвало (js/sound.js)
    const near = (ev.x === undefined) ? 1 : AB.clamp(1 - AB.dist(ev.x, ev.y, FX.listener.x, FX.listener.y) / 900, 0, 1);
    switch (ev.k) {
      case 'msg': if (ev.p === -1 || ev.p === FX.myId) { FX.toast(ev.s, ev.c); } break;
      case 'snd': Sound.play(ev.s, 1); break;
      case 'chop':
        burst(ev.x, ev.y + 8, 6, ['#c8a06a', '#8a5a30', '#e0c08a'], 110, { size: 1.1 });
        burst(ev.x, ev.y - 30, 3, ['#4f8a3a', '#6fa84a', '#2e5e2a'], 60, { type: 'leaf', g: 40, life: 2.2, up: 0.2 });
        Sound.play('chop', near);
        if (AB.Render && AB.Render.onChop && near > 0.3) AB.Render.onChop(ev); // вороны и белка - только рядом с героем
        break;
      case 'mine':
        burst(ev.x, ev.y, 7, ev.o === 'iron' ? ['#5a5f66', '#8a9098', '#c86a3a', '#e0e6ea'] : ['#8a8478', '#b8b0a0', '#d8d0c0'], 120, { size: 1.1 });
        burst(ev.x, ev.y - 4, 3, ['#fff2c0', '#ffd24a'], 140, { type: 'spark', g: 200, life: 0.35 });
        Sound.play('mine', near); break;
      case 'orebreak':
        burst(ev.x, ev.y - 6, 26, ev.o === 'iron' ? ['#4a4f55', '#7a8088', '#c86a3a', '#a04a2a'] : ['#7a7468', '#a8a090', '#d0c8b8'], 190, { size: 1.5 });
        FX.add({ t: 'smoke', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.8, size: 28, c: 'rgba(170,160,140,' });
        Sound.play('fell', near); FX.shake = Math.min(14, FX.shake + 3 * near); break;
      case 'fell':
        burst(ev.x, ev.y - 40, 26, ['#4f8a3a', '#6fa84a', '#2e5e2a', '#8fae45'], 150, { type: 'leaf', g: 50, life: 2.5, up: 0.4, z: 40 });
        burst(ev.x, ev.y, 10, ['#c8a06a', '#8a5a30'], 140);
        FX.add({ t: 'smoke', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.8, size: 26, c: 'rgba(150,130,100,' });
        Sound.play('fell', near); break;
      case 'swing': Sound.play('swing', near * 0.7); break;
      case 'shoot': {
        const gun = ['bullet', 'pellet', 'nail', 'rivet', 'rocket', 'turret', 'grenade'].includes(ev.w);
        Sound.play(ev.w === 'bolt' ? 'boltw' : gun ? 'gun' : ['plasma', 'packet', 'laser', 'drone'].includes(ev.w) ? 'zap' : 'bow', near * (ev.w === 'nail' || ev.w === 'rivet' ? 0.45 : 1));
        if (ev.w === 'bullet' || ev.w === 'pellet') FX.add({ t: 'flash', x: ev.x + Math.cos(ev.a) * 30, y: ev.y + Math.sin(ev.a) * 30, z: 10, vx: 0, vy: 0, vz: 0, g: 0, life: 0.08, size: 18 });
        break;
      }
      case 'slash': {
        const col = ev.look === 'flame' ? 'rgba(255,140,40,0.75)' : 'rgba(255,245,220,0.55)';
        FX.add({ t: 'arc', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: ev.look === 'flame' ? 0.22 : 0.18, a: ev.a, r: ev.r + 12, arc: ev.arc, c0: col });
        if (ev.look === 'flame') burst(ev.x + Math.cos(ev.a) * 30, ev.y + Math.sin(ev.a) * 30, 4, ['#ff9a2a', '#ffd24a', '#ff5a2a'], 160, { type: 'spark', dir: ev.a, spread: 0.4, g: -40, life: 0.5 });
        else Sound.play('swing', near * 0.7);
        break;
      }
      case 'nova': {
        const col = { p_shock: '#8fd0ff', p_emp: '#5aa8ff', a_quake: '#c8a06a', e_hammer: '#ffd24a' }[ev.id] || '#ffffff';
        FX.add({ t: 'ring', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.45, size: ev.r, c: col });
        burst(ev.x, ev.y, 14, [col, '#ffffff'], ev.r * 2, { type: 'spark', g: 0, life: 0.4 });
        if (ev.id === 'a_quake' || ev.id === 'e_hammer') { FX.shake = Math.min(10, FX.shake + 4 * near); Sound.play('boom', near * 0.7); } else Sound.play('zap', near);
        break;
      }
      case 'beam': {
        const c0 = { laser: 'rgba(255,70,60,0.55)', weld: 'rgba(255,190,80,0.6)' }[ev.look] || 'rgba(255,70,60,0.55)';
        FX.add({ t: 'beam', x: ev.x, y: ev.y, x2: ev.x2, y2: ev.y2, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.14, w: ev.w, c0 });
        Sound.play('zap', near * 0.6); break;
      }
      case 'shield': FX.add({ t: 'ring', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.6, size: ev.r, c: '#e0d0a0' }); Sound.play('build', near); break;
      case 'block': FX.text(ev.x, ev.y - 30, 'Щит', '#e0d0a0'); break;
      case 'trap': burst(ev.x, ev.y, 8, ['#c9d3da', '#8a9096'], 90); Sound.play('chop', near); break;
      case 'dive': burst(ev.tx, ev.ty, 5, ['#8a6a44', '#d8c8a8'], 90); Sound.play('swing', near * 0.6); break;
      case 'xplvl': if (ev.pid === FX.myId) { FX.toast(ev.m ? 'Новый уровень опыта! Выберите бонус мастерства' : AB.Hardcore.on() ? 'Новый уровень! Выбери усиление' : 'Новый уровень опыта! Выберите боевой навык', ev.m ? '#ffd24a' : '#6ac8ff'); Sound.play('chest', 1); }
        burst(ev.x, ev.y - 20, 24, ['#6ac8ff', '#ffffff', '#3aa8ff'], 150, { type: 'spark', g: -60, life: 1.2 }); break;
      case 'hit': {
        const minor = ev.s === 'burn' || ev.s === 'aura' || ev.s === 'fence' || ev.s === 'fire';
        burst(ev.x, ev.y, minor ? 2 : 8, ev.s === 'burn' || ev.s === 'aura' || ev.s === 'fire' ? ['#ff9a2a', '#ffd24a'] : (BLOOD[ev.t] || BLOOD.wolf), 160, { size: 1.1 });
        if (window.CONFIG.SHOW_DAMAGE_NUMBERS && ev.n > 0) FX.text(ev.x + (Math.random() - 0.5) * 12, ev.y - 20, String(ev.n), ev.c ? '#ffd24a' : minor ? '#ffb070' : '#ffffff', ev.c);
        if (!minor) Sound.play('hit', near);
        break;
      }
      case 'combo':
        FX.text(ev.x, ev.y - 36, 'Связка!', '#ffdb72', true);
        burst(ev.x, ev.y, 14, ['#ffe695', '#ffffff'], 100, { type: 'spark', life: 0.6 }); break;
      case 'volley':
      case 'quake':
        FX.add({ ...ev, t: ev.k, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: ev.k === 'volley' ? 0.29 : 0.48 });
        Sound.play(ev.k === 'volley' ? 'bow' : 'boom', near); break;
      case 'lamp':
        FX.add({ t: 'ring', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.55, size: ev.r, c: '#84ffec' });
        burst(ev.x, ev.y, 26, ['#8ff5ff', '#fff3b5'], 155, { type: 'spark', g: 0 });
        Sound.play('chest', near); break;
      case 'dash':
        FX.add({ t: 'beam', dash: true, x: ev.x, y: ev.y - 8, x2: ev.tx, y2: ev.ty - 8, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.18, w: 6, c0: '#36adab88' });
        for (let i = 0; i <= 8; i++) burst(AB.lerp(ev.x, ev.tx, i / 8), AB.lerp(ev.y, ev.ty, i / 8), 2, ['#a1f7ed', '#ffffff', '#72c7ff'], 45, { type: 'spark', life: 0.26, g: 0 });
        Sound.play('miss', near); break;
      case 'claw':
        FX.add({ ...ev, t: 'strike', z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.16 });
        if (ev.missed) Sound.play('miss', near * 0.5);
        break;
      case 'dodge': FX.text(ev.x, ev.y - 30, 'Уклон!', '#9fe0ff'); break;
      case 'revive': burst(ev.x, ev.y, 30, ['#9fe0ff', '#ffffff'], 180, { type: 'spark', g: -40, life: 1.2 }); Sound.play('chest', 1); break;
      case 'boom':
        FX.add({ t: 'ring', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.35, size: ev.r, c: '#ffb24a' });
        burst(ev.x, ev.y, 12, ['#ffd24a', '#ff8a2a', '#fff2a8'], 200, { type: 'spark', g: 60, life: 0.7 });
        Sound.play('boom', near); break;
      case 'bolt': FX.add({ t: 'bolt', x: ev.pts[0][0], y: ev.pts[0][1], z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.25, pts: ev.pts, c: ev.c || 0 }); Sound.play('zap', 0.8); break;
      case 'zap': burst(ev.x, ev.y, 3, ['#bfe8ff', '#5aa8ff'], 100, { type: 'spark', g: 0, life: 0.3 }); break;
      /* --- стихии и слияния Хардкора --- */
      case 'cast': el('ring', ev, 0.45, { size: 46, c: ev.c }); burst(ev.x, ev.y - 8, 14, [ev.c, '#ffffff'], 150, { type: 'spark', g: -40, life: 0.8 }); FX.text(ev.x, ev.y - 40, ev.s, ev.c, 1); Sound.play('chest', near * 0.5); break;
      case 'fuse':
        ev.c.forEach((c, i) => { el('ring', ev, 0.6 + i * 0.25, { size: 80 + i * 45, c }); burst(ev.x, ev.y - 10, 20, [c, '#ffffff'], 210, { type: 'spark', g: -50, life: 1.4 }); });
        Sound.play('chest', near); break;
      case 'whirl': el('elem', ev, 0.42, { e: 'whirl', r: ev.r }); FX.shake = Math.min(14, FX.shake + 4 * near); Sound.play('swing', near); Sound.play('boom', near * 0.5); break;
      case 'icewave': el('elem', ev, 0.6, { e: 'ice', r: ev.r }); burst(ev.x, ev.y, 16, ['#e8fbff', '#8fe2ff'], 230, { type: 'spark', g: 40, life: 0.8 }); Sound.play('laser', near * 0.4); break;
      case 'shards': el('elem', ev, 0.34, { e: 'ice', r: ev.r }); burst(ev.x, ev.y, 12, ['#e8fbff', '#8fe2ff', '#5fb4e8'], 260, { g: 300 }); Sound.play('mine', near * 0.6); break;
      case 'skybolt':
        el('bolt', ev, 0.3, { pts: [[ev.x + rnd(-30, 30), ev.y - 420], [ev.x + rnd(-24, 24), ev.y - 190], [ev.x, ev.y + 8]], c: 0 });
        el('ring', ev, 0.35, { size: ev.r, c: '#cdb4ff' }); burst(ev.x, ev.y, 7, ['#ffffff', '#c3a4ff'], 180, { type: 'spark', g: 60, life: 0.5 });
        FX.shake = Math.min(14, FX.shake + 2 * near); Sound.play('zap', near); break;
      case 'heavy': el('elem', ev, 0.24, { e: 'heavy', r: 40 }); burst(ev.x, ev.y - 8, 8, ['#ffffff', '#ffe7a8'], 240, { type: 'spark', g: 60, life: 0.5 }); FX.shake = Math.min(14, FX.shake + 2.5 * near); Sound.play('hit', near); break;
      case 'slam': el('elem', ev, 0.4, { e: 'slam', r: 34 }); burst(ev.x, ev.y, 9, ['#8a7a60', '#c0a080', '#5e5040'], 170); FX.shake = Math.min(14, FX.shake + 3 * near); Sound.play('thud', near); Sound.play('chop', near * 0.7); break;
      case 'strike':
        if (ev.lk === 'orbital') { // орбитальный удар программиста: лазер с неба прожигает площадь
          FX.add({ t: 'bolt', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.32, pts: [[ev.x, ev.y - 620], [ev.x, ev.y + 8]], c: '#8ff0ff' });
          FX.add({ t: 'bolt', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.22, pts: [[ev.x, ev.y - 620], [ev.x, ev.y + 8]], c: '#ffffff' });
          FX.add({ t: 'ring', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.5, size: ev.r, c: '#8ff0ff' });
          burst(ev.x, ev.y, 16, ['#8ff0ff', '#ffffff', '#4ac8ff'], 240, { type: 'spark', g: 60, life: 0.6 });
          FX.lightF = Math.max(FX.lightF || 0, 0.3 + near * 0.5); FX.shake = Math.min(14, FX.shake + 8 * near);
          Sound.play('laser', Math.max(0.4, near)); break;
        }
        FX.add({ t: 'strike', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.4, sh: ev.sh, r: ev.r, a: ev.a, len: ev.len, w: ev.w, fr: ev.fr, lk: ev.lk });
        burst(ev.x, ev.y, 14, ev.fr ? ['#ffd24a', '#ff8a2a'] : ['#8a7a60', '#5e5040', '#c0a080'], 220);
        FX.shake = Math.min(14, FX.shake + (near > 0.6 ? 7 : 2)); Sound.play('boom', near); break;
      case 'miss': FX.text(ev.x, ev.y - 18, 'Мимо', '#c8d0c4'); Sound.play('miss', near * 0.6); break; // цель сместилась - удар прошёл мимо
      case 'thud': burst(ev.x, ev.y, 4, ['#8a6a44', '#c8a070', '#5e5040'], 90); Sound.play('chop', near * 0.4); break; // снаряд врезался в дерево или постройку
      case 'lightning': {
        const pts = [[ev.x + (Math.random() - 0.5) * 80, ev.y - 520]];
        for (let i = 1; i < 6; i++) pts.push([ev.x + (Math.random() - 0.5) * 60 * (1 - i / 6), ev.y - 520 + i * 104]);
        pts.push([ev.x, ev.y + 10]);
        FX.add({ t: 'bolt', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.35, pts, c: 0 });
        FX.add({ t: 'ring', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.45, size: ev.r, c: '#dfe8ff' });
        burst(ev.x, ev.y, 18, ['#ffffff', '#bfe0ff', '#8fb0ff'], 220, { type: 'spark', g: 60, life: 0.6 });
        FX.add({ t: 'smoke', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 1.1, size: 30, c: 'rgba(60,60,70,' });
        FX.lightF = Math.max(FX.lightF || 0, 0.35 + near * 0.5); FX.shake = Math.min(14, FX.shake + 5 * near); Sound.play('boom', Math.max(0.35, near)); break;
      }
      case 'gear':
        burst(ev.x, ev.y - 20, 22, [ev.c || '#ffd24a', '#ffffff'], 140, { type: 'spark', g: -50, life: 1.1 });
        if (ev.pid === FX.myId) Sound.play('chest', 0.8);
        break;
      case 'howl': FX.add({ t: 'ring', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.6, size: 160, c: '#ff5a4a' }); Sound.play('night', near); break;
      case 'blink': burst(ev.x, ev.y, 24, ['#9b6ad8', '#6a3fa0', '#e0c0ff'], 160, { type: 'spark', g: -30, life: 0.8 }); break;
      case 'shit': burst(ev.x, ev.y, 4, ['#8a5a30', '#c8a06a'], 90); break;
      case 'sbreak': burst(ev.x, ev.y, 24, ['#8a5a30', '#c8a06a', '#5e3c20'], 180); Sound.play('fell', near); break;
      case 'splat': burst(ev.x, ev.y, 6, ['#8fd14a', '#5a9a2a'], 90); break;
      case 'module': burst(ev.x, ev.y - 10, 20, ['#5aa8ff', '#bfe8ff'], 130, { type: 'spark', g: -20, life: 1 }); Sound.play('build', near); break;
      case 'fireup': burst(ev.x, ev.y - 10, 60, ['#ffd24a', '#ff8a2a', '#fff2a8', '#ff5a2a'], 220, { type: 'spark', g: -80, life: 1.8 }); Sound.play('chest', 1); break;
      case 'lvl': if (ev.pid === FX.myId) { FX.toast(ev.sup ? `Уровень ${ev.n}! Доступно СУПЕР-УМЕНИЕ` : `Уровень ${ev.n}! Выберите умение`, ev.sup ? '#ff7a5a' : '#8fe08a'); Sound.play('chest', 1); }
        burst(ev.x, ev.y - 20, 30, ['#8fe08a', '#ffffff', '#ffd24a'], 150, { type: 'spark', g: -60, life: 1.4 }); break;
      case 'skill': if (ev.pid === FX.myId) FX.toast(`Получено: ${ev.s}`, window.CONFIG.TIER_COLORS[(ev.t || 1) - 1]);
        burst(ev.x, ev.y - 20, 16, [window.CONFIG.TIER_COLORS[(ev.t || 1) - 1], '#ffffff'], 120, { type: 'spark', g: -60, life: 1 }); break;
      case 'die':
        burst(ev.x, ev.y, 22, BLOOD[ev.t] || BLOOD.wolf, 200, { size: 1.3 });
        FX.add({ t: 'smoke', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.7, size: 22, c: ev.t === 'shade' ? 'rgba(120,80,190,' : 'rgba(70,60,50,' });
        Sound.play('die', near); break;
      case 'phit':
        burst(ev.x, ev.y, 7, ['#b3302a', '#8e1c1c'], 120);
        FX.text(ev.x, ev.y - 26, '-' + ev.n, '#ff6a6a');
        if (ev.pid === FX.myId) { FX.shake = Math.min(12, FX.shake + 6); FX.flash = 0.35; Sound.play('hurt', 1); }
        break;
      case 'pdie': burst(ev.x, ev.y, 30, ['#b3302a', '#8e1c1c', '#ddd'], 200); Sound.play('die', 1); break;
      case 'pick':
        if (ev.it === 'xp') { if (ev.pid === FX.myId) Sound.play('xp', 0.5); break; }
        if (ev.pid === FX.myId) { Sound.play('pick', 0.8); FX.add({ t: 'icon', x: ev.x, y: ev.y, z: 10, vx: 0, vy: 0, vz: 50, g: 20, life: 0.7, it: ev.it }); }
        break;
      case 'eat': {
        const F = window.CONFIG.FOOD[ev.it];
        FX.text(ev.x, ev.y - 30, '+' + F.food + ' сытость', '#ffc46b');
        if (ev.hp) FX.text(ev.x + 14, ev.y - 44, (ev.hp > 0 ? '+' : '') + ev.hp + ' ♥', ev.hp > 0 ? '#8fe08a' : '#ff6a6a');
        Sound.play('eat', near); break;
      }
      case 'sold': burst(ev.x, ev.y - 20, 10, ['#ffd24a', '#fff2a8'], 90, { type: 'spark', g: -40, life: 0.9 }); FX.text(ev.x, ev.y - 40, '+' + ev.n + ' $', '#ffd24a'); Sound.play('pick', near); break;
      case 'cooked': burst(ev.x - 19, ev.y - 20, 10, ['#ffd24a', '#fff2a8'], 80, { type: 'spark', g: -40, life: 0.8 }); Sound.play('pick', near); break;
      case 'leap': burst(ev.x, ev.y, 6, ['#8a7a60', '#5e5040'], 90); Sound.play('swing', near); break;
      case 'windup': Sound.play('growl', near); break;
      case 'feed': burst(ev.x, ev.y - 6, 10, ['#ffd24a', '#ff8a2a', '#fff2a8'], 90, { type: 'spark', g: -60, life: 1.3 }); break;
      case 'plant': burst(ev.x, ev.y, 10, ['#6a4a2a', '#8a6a3a'], 70); Sound.play('plant', near); break;
      case 'build': burst(ev.x, ev.y, 18, ['#8a6a3a', '#c8a06a', '#6a4a2a'], 120); FX.add({ t: 'smoke', x: ev.x, y: ev.y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, life: 0.6, size: 24, c: 'rgba(160,140,110,' }); Sound.play('build', near); break;
      case 'chest': burst(ev.x, ev.y - 10, 36, ['#ffd24a', '#fff2a8', '#ffb02a'], 160, { type: 'spark', g: 60, life: 1.4 }); Sound.play('chest', near); break;
      case 'rustle': burst(ev.x, ev.y - 10, 6, ['#4f8a3a', '#6fa84a'], 60, { type: 'leaf', g: 40, life: 1.5, up: 0.3 }); break;
      case 'thud': burst(ev.x, ev.y, 5, ['#aaa', '#777'], 80); break;
    }
    Sound.src = null;
  };

  FX.update = function (dt) {
    for (let i = FX.parts.length - 1; i >= 0; i--) {
      const p = FX.parts[i];
      p.life -= dt;
      if (p.life <= 0) { FX.parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vz -= p.g * dt; p.z += p.vz * dt;
      if (p.t === 'leaf') { p.vx *= 0.97; p.vy *= 0.97; p.x += Math.sin(p.life * 5 + p.rot) * 20 * dt; if (p.vz < -30) p.vz = -30; }
      if (p.z < 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.6; p.vy *= 0.6; }
      p.rot += (p.vr || 0) * dt;
    }
    for (let i = FX.toasts.length - 1; i >= 0; i--) { FX.toasts[i].t -= dt; if (FX.toasts[i].t <= 0) FX.toasts.splice(i, 1); }
    FX.shake = Math.max(0, FX.shake - dt * 30);
    FX.flash = Math.max(0, FX.flash - dt);
  };

  /* ---------------------------- Звук ---------------------------- */
  const Sound = AB.Sound = { ctx: null, last: {} };
  Sound.unlock = function () {
    if (Sound.ctx) { if (Sound.ctx.state === 'suspended') Sound.ctx.resume(); return; }
    try { Sound.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { Sound.ctx = null; }
  };
  function tone(f, dur, type, vol, slide, delay) {
    const a = Sound.ctx, t0 = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, freq, q, delay) {
    const a = Sound.ctx, t0 = a.currentTime + (delay || 0);
    const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = a.createBufferSource(); s.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    const g = a.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(a.destination); s.start(t0);
  }
  Sound.play = function (k, v) {
    if (AB.Tones && AB.Hardcore.on()) { AB.Tones.play(k, v, Sound.src); return; }
    if (!Sound.ctx || v <= 0.02) return;
    const now = performance.now();
    if (Sound.last[k] && now - Sound.last[k] < 45) return;
    Sound.last[k] = now;
    const V = window.CONFIG.SOUND_VOLUME * v * (AB.Tones ? AB.Tones.vol.fx / 60 : 1);
    if (V <= 0) return;
    try {
      switch (k) {
        case 'chop': { const f = 150 + Math.random() * 70; noise(0.06, V * 0.8, 1900, 1.4); tone(f, 0.09, 'triangle', V * 0.55, 0.55); tone(f * 2.7, 0.05, 'square', V * 0.07, 0.5, 0.012); break; } // треск щепы + деревянный стук, высота слегка плавает
        case 'mine': noise(0.08, V * 0.8, 2600, 3); tone(1100 + Math.random() * 300, 0.07, 'square', V * 0.12, 0.3); tone(320, 0.06, 'triangle', V * 0.3, 0.6); break;
        case 'fell': noise(0.5, V, 300, 0.8); tone(90, 0.4, 'sine', V * 0.6, 0.5); break;
        case 'caw': for (let i = 0; i < 2; i++) { noise(0.1, V * 0.35, 1300, 4, i * 0.18); tone(520, 0.11, 'sawtooth', V * 0.12, 0.7, i * 0.18); } break; // карканье
        case 'swing': noise(0.12, V * 0.4, 2400, 1.5); break;
        case 'bow': tone(420, 0.1, 'triangle', V * 0.4, 0.5); noise(0.08, V * 0.3, 3000, 2); break;
        case 'gun': noise(0.25, V * 1.3, 700, 0.7); tone(120, 0.15, 'square', V * 0.3, 0.3); break;
        case 'hit': noise(0.08, V * 0.7, 500, 1.5); tone(200, 0.06, 'square', V * 0.2, 0.5); break;
        case 'die': tone(220, 0.3, 'sawtooth', V * 0.25, 0.3); noise(0.25, V * 0.5, 400, 1); break;
        case 'hurt': tone(160, 0.18, 'square', V * 0.35, 0.6); break;
        case 'pick': tone(880, 0.06, 'sine', V * 0.35, 1.5); break;
        case 'xp': tone(1320 + Math.random() * 200, 0.05, 'sine', V * 0.2, 1.3); break;
        case 'eat': noise(0.1, V * 0.5, 1200, 3); noise(0.1, V * 0.5, 1000, 3, 0.14); break;
        case 'plant': noise(0.15, V * 0.5, 600, 1); break;
        case 'build': noise(0.1, V * 0.7, 800, 2); noise(0.1, V * 0.7, 700, 2, 0.15); break;
        case 'chest': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', V * 0.35, 1, i * 0.08)); break;
        case 'night': tone(220, 1.6, 'sine', V * 0.4, 0.5); tone(330, 1.6, 'sine', V * 0.2, 0.5, 0.3); break;
        case 'click': tone(660, 0.05, 'sine', V * 0.3, 1.2); break;
        case 'boom': noise(0.35, V * 1.1, 250, 0.8); tone(70, 0.3, 'sine', V * 0.5, 0.5); break;
        case 'growl': tone(95, 0.35, 'sawtooth', V * 0.18, 0.7); break;
        case 'laser': tone(1600, 0.24, 'sawtooth', V * 0.22, 0.1); tone(3400, 0.1, 'square', V * 0.08, 0.4); noise(0.3, V * 0.45, 2600, 2, 0.03); tone(75, 0.3, 'sine', V * 0.5, 0.5, 0.18); break; // прожигающий луч с орбиты
        case 'boltw': tone(230, 0.13, 'triangle', V * 0.5, 0.4); noise(0.09, V * 0.4, 850, 1.5); break; // тяжёлый арбалетный болт
        case 'miss': noise(0.09, V * 0.35, 2600, 1.2); break; // свист удара мимо
        case 'zap': noise(0.08, V * 0.5, 4000, 3); tone(1200, 0.06, 'square', V * 0.15, 0.4); break;
        case 'boss': tone(110, 2.2, 'sawtooth', V * 0.3, 0.6); tone(82, 2.2, 'sine', V * 0.5, 0.7, 0.2); noise(1.2, V * 0.4, 150, 0.5); break;
      }
    } catch (e) { /* звук не критичен */ }
  };
})(window.AB);
