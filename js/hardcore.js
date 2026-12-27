/* Хардкор - бой, вылазки и снабжение лагеря. Решения о попаданиях принимает хост. */
(function (AB) {
  const H = AB.Hardcore = {};
  const cfg = () => window.CONFIG.HARDCORE;
  H.on = () => AB.difficulty === 'hardcore';
  H.rank = p => cfg().ranks.filter(n => p.xl >= n).length;

  // Урон от движения растёт вместе с оружием профессии.
  const weaponDamage = H.weaponDamage = function (G, p) {
    const S = AB.Sim, a = p.ab.find(q => S.abDef(q.id).start);
    return S.abStats(G, p, S.abDef(a.id), a.lv).dmg * (1 + H.rank(p) * cfg().power);
  };

  function dashStrike(G, p, x, y) {
    const C = cfg(), S = AB.Sim, gifts = p.gifts || [], { frost, spark } = C.paths;
    const dx = p.x - x, dy = p.y - y, len = Math.hypot(dx, dy), power = weaponDamage(G, p);
    const line = { sh: 'l', x, y, len, a: Math.atan2(dy, dx), w: C.dashWidth * 2 };
    const ice = gifts.includes('frost'), storm = gifts.includes('spark');
    const targets = [];
    for (const m of G.monsters.slice()) {
      if (m.dying) continue;
      const d = AB.dist2(p.x, p.y, m.x, m.y);
      const cut = len > 1 && AB.inShape(line, m.x, m.y, m.r);
      if (ice && !m.boss && (cut || d < frost.radius ** 2)) AB.Paths.freeze(G, m, frost.stun);
      if (cut) S.damageMonster(G, m, power * C.dashPower, { p, src: 'weapon', noProc: true, ang: line.a, kb: 12 });
      if (storm && !m.dead && d < spark.range ** 2 && AB.losClear(G, p.x, p.y, m.x, m.y)) targets.push({ m, d });
    }
    if (ice) S.fx(G, { k: 'nova', id: 'p_shock', x: p.x, y: p.y, r: frost.radius });
    for (const { m } of targets.sort((a, b) => a.d - b.d).slice(0, spark.count)) {
      S.fx(G, { k: 'bolt', pts: [[p.x, p.y], [m.x, m.y]] });
      S.damageMonster(G, m, power * spark.power, { p, src: 'weapon', noProc: true, el: 'storm', bolt: 1 });
    }
  }

  // Герой поворачивает оружие туда, куда бьёт (рисование - drawPlayer в render.js)
  H.aim = function (G, p, a) { AB.Sim.fx(G, { k: 'aim', pid: p.id, a: Math.round(a * 100) / 100 }); };

  H.action = function (G, p, cmd, angle) {
    const C = cfg(), S = AB.Sim;
    if (cmd === 'dash') {
      if (p.dashEnd > G.clock || !Number.isFinite(angle)) return;
      const x = p.x, y = p.y;
      // Короткие шаги через обычные столкновения, включая границу тумана.
      const steps = Math.ceil(C.dash / window.CONFIG.PLAYER_RADIUS);
      const dt = C.dash / steps / AB.playerSpeed(p);
      for (let i = 0; i < steps; i++) AB.movePlayer(G.W, p, Math.cos(angle), Math.sin(angle), dt);
      p.tp++; p.dashEnd = G.clock + C.dashCd; p.evadeEnd = G.clock + C.evade;
      p.comboEnd = G.clock + C.combo;
      S.fx(G, { k: 'dash', x, y, tx: p.x, ty: p.y });
      dashStrike(G, p, x, y);
      return;
    }
    if (cmd === 'spell') { AB.Paths.cast(G, p); return; }
    if (p.moveEnd > G.clock) return;
    const move = C.moves[p.prof], rank = H.rank(p), range = move.range + rank * C.rangeBonus;
    const targets = G.monsters.filter(m => !m.dead && !m.dying && AB.dist2(p.x, p.y, m.x, m.y) <= (range + m.r) ** 2);
    const dist = (a, b) => AB.dist2(a.x, a.y, b.x, b.y);
    targets.sort((a, b) => dist(p, a) - dist(p, b));
    const first = targets.find(m => AB.losClear(G, p.x, p.y, m.x, m.y));
    if (!first) { S.msg(G, 'Подойди ближе к врагу', p.id, '#ffce88'); return; }
    const PA = AB.Paths, M = C.build.mana;
    if (!PA.spend(G, p, M.qCost)) return;
    const combo = p.comboEnd > G.clock;
    const el = PA.element(p) || (p.prof === 'programmer' ? 'storm' : 'steel'); // приём окрашен главной стихией
    const dmg = weaponDamage(G, p) * move.mult * PA.power(p) * (combo ? C.comboMult : 1);
    if (combo) {
      p.comboEnd = 0;
      if (PA.mark(p, 'arcana', 1)) PA.gain(p, 15);
      S.fx(G, { k: 'combo', x: p.x, y: p.y });
      if ((p.gifts || []).includes('echo')) {
        const E = C.paths.echo;
        G.tele.push({ id: G.nextId++, sh: 'c', x: first.x, y: first.y, r: E.radius, t: 0, dur: E.delay, dmg: dmg * E.power, fr: 1, pid: p.id, el });
      }
    }
    p.moveEnd = G.clock + move.cd;
    if (p.prof !== 'architect') H.aim(G, p, Math.atan2(first.y - p.y, first.x - p.x));
    const hit = (m, kb) => S.damageMonster(G, m, dmg, { p, src: 'weapon', kb, noProc: true, sp: 1, el, bolt: p.prof === 'programmer' });
    if (p.prof === 'hunter') {
      const cone = { sh: 'k', x: p.x, y: p.y, a: Math.atan2(first.y - p.y, first.x - p.x), len: range, w: move.arc };
      S.fx(G, { k: 'volley', ...cone });
      for (const m of targets) if (AB.inShape(cone, m.x, m.y, m.r) && AB.losClear(G, p.x, p.y, m.x, m.y)) { m.mark = move.mark; hit(m); }
    } else if (p.prof === 'engineer') {
      G.tele.push({ id: G.nextId++, sh: 'c', x: first.x + first.vx * move.fuse / 2, y: first.y + first.vy * move.fuse / 2,
        r: move.radius + rank * C.rangeBonus, t: 0, dur: move.fuse, dmg, lk: 'grenade', fr: 1, pid: p.id, el, kb: 26 });
    } else if (p.prof === 'programmer') {
      const pts = [[p.x, p.y]], used = new Set();
      let m = first;
      while (m && used.size < move.jumps + rank) {
        pts.push([m.x, m.y]); used.add(m);
        if (!m.boss) m.stunT = move.stun;
        hit(m);
        let next = null, best = move.jumpRange ** 2;
        for (const q of G.monsters) if (!q.dying && !used.has(q) && dist(m, q) < best && AB.losClear(G, m.x, m.y, q.x, q.y)) { best = dist(m, q); next = q; }
        m = next;
      }
      S.fx(G, { k: 'bolt', pts, pid: p.id });
    } else {
      S.fx(G, { k: 'quake', x: p.x, y: p.y, r: range });
      for (const m of targets) {
        if (!AB.losClear(G, p.x, p.y, m.x, m.y)) continue;
        m.slowT = move.duration; m.slowPct = move.slow;
        hit(m, move.knock);
      }
    }
  };

  /* Группа монстров. sq = { form: 'col' | 'row', list } - общий на всех бойцов, первый живой - вожак.
   * Колонна тянется за вожаком точно от героя, поэтому снаряд с пробиванием проходит через весь ряд. */
  H.squadUp = function (G, list, form) {
    const sq = { form, list, a: 0, until: 0 };
    for (const m of list) m.sq = sq;
  };
  // Место бойца в строю: { x, y, k } (k - множитель скорости) или null, если он уже действует сам
  H.march = function (G, m, np, ranged) {
    const S = cfg().squad, q = m.sq;
    q.list = q.list.filter(o => !o.dead && !o.dying);
    const L = q.list[0], i = q.list.indexOf(m), near = np && m.st === 'chase' ? np.d : Infinity;
    if (q.list.length < 2 || near < Math.max(S.release, ranged || 0) || (q.until && G.clock > q.until)) { m.sq = null; q.list = q.list.filter(o => o !== m); if (near < Infinity && !q.until) q.until = G.clock + S.hold; return null; }
    if (m === L) {
      q.a = near < Infinity ? Math.atan2(m.y - np.p.y, m.x - np.p.x) : m.hd + Math.PI;
      const last = q.list[q.list.length - 1], len = q.form === 'col' ? (q.list.length - 1) * (m.r * 2 + S.gap) : q.list.length * (m.r + S.gap);
      return { k: AB.dist(m.x, m.y, last.x, last.y) > len + 45 ? S.wait : 1 }; // вожак поджидает отставших
    }
    const step = L.r + m.r + S.gap, side = q.form === 'row' ? Math.ceil(i / 2) * (i % 2 ? 1 : -1) * step : 0, back = q.form === 'col' ? i * step : 0;
    const x = L.x + Math.cos(q.a) * back - Math.sin(q.a) * side, y = L.y + Math.sin(q.a) * back + Math.cos(q.a) * side;
    const d = AB.dist(m.x, m.y, x, y), own = L.st === 'chase' ? 1 : 0.4;
    return { x, y, k: d > 14 ? Math.max(own, S.catchUp) : own };
  };

  // В начале замаха фиксируем направление. Уйти можно и обычным шагом.
  H.melee = function (G, m, dt) {
    const C = cfg();
    m.vx = m.vy = m.cs = 0;
    if (m.rec > 0) { m.rec -= dt; return; }
    m.wu -= dt;
    if (m.wu > 0) return;
    const arc = { sh: 'k', x: m.x, y: m.y, a: m.a, len: m.r + C.reach, w: C.arc };
    let missed = true;
    for (const p of G.players) if (!p.dead && AB.inShape(arc, p.x, p.y, 0) && !(p.evadeEnd > G.clock)) {
      missed = false;
      AB.Sim.damagePlayer(G, p, m.dmg, m);
      if (m.dead) return;
    }
    m.atk = 0.22; m.atkCd = AB.monDef(m.type).attackCd; m.chaseT = 0;
    if (missed) { m.rec = C.recover; m.atkCd += C.recover; }
    AB.Sim.fx(G, { k: 'claw', ...arc, missed });
  };

  /* ---------------- БОССЫ ----------------
   * m.seq - оставшиеся приёмы цепочки, m.landed - когда босс последний раз попал, m.ph - вторая фаза.
   * G.hz - зоны на земле: log (ствол), mud (лужа), pull (притяжение). Замедление раздаёт хост, притяжение каждый считает своему герою. */
  const vel = new WeakMap(); // скорость героя для упреждения
  function track(G, dt) {
    for (const p of G.players) {
      let v = vel.get(p);
      if (!v) { v = { x: p.x, y: p.y, vx: 0, vy: 0, at: -1 }; vel.set(p, v); }
      if (v.at === G.clock) continue;
      let vx = (p.x - v.x) / dt, vy = (p.y - v.y) / dt;
      if (Math.hypot(vx, vy) < 220) { const k = Math.min(1, dt * 6); v.vx += (vx - v.vx) * k; v.vy += (vy - v.vy) * k; } // рывок и перенос не в счёт
      v.x = p.x; v.y = p.y; v.at = G.clock;
    }
  }
  // Куда герой добежит за t секунд, если не свернёт
  function lead(p, t) {
    const C = cfg().boss, v = vel.get(p), k = v && Math.random() < C.leadChance ? C.lead * t : 0;
    return k ? [p.x + v.vx * k, p.y + v.vy * k] : [p.x, p.y];
  }
  const heading = p => { const v = vel.get(p); return v && Math.hypot(v.vx, v.vy) > 20 ? Math.atan2(v.vy, v.vx) : null; };
  const zone = (G, z) => (G.hz || (G.hz = [])).push(Object.assign({ id: G.nextId++, t: 0, a: 0, len: 0, w: 0, r: 0 }, z));

  function bossMove(G, m, k, p) {
    const C = cfg().boss, M = C[k], S = AB.Sim, act = { k, t: 0, wind: M.wind, dur: M.wind + 0.25 };
    const T = o => G.tele.push(Object.assign({ id: G.nextId++, t: 0, dur: M.wind, owner: m.id, dmg: m.dmg, fr: 0 }, o));
    m.atk = M.wind; m.a = Math.atan2(p.y - m.y, p.x - m.x);
    if (k === 'slam') { const [x, y] = lead(p, M.wind); T({ sh: 'c', x, y, r: M.r }); }
    else if (k === 'stomp') T({ sh: 'c', x: m.x, y: m.y, r: M.r });
    else if (k === 'logs') {
      // ствол ложится поперёк пути, а если герой стоит - между ним и дорогой назад
      const h = heading(p), a = (h === null ? m.a : h) + Math.PI / 2, d = h === null ? 60 : 98 * M.wind * 0.95;
      const x = p.x + Math.cos(a - Math.PI / 2) * d - Math.cos(a) * M.len / 2, y = p.y + Math.sin(a - Math.PI / 2) * d - Math.sin(a) * M.len / 2;
      T({ sh: 'l', x, y, a, len: M.len, w: M.w, lk: 'log', zn: { k: 'log', life: M.life, slow: M.slow } });
    } else if (k === 'charge') {
      const [x, y] = lead(p, M.wind + M.dash * 0.5), a = Math.atan2(y - m.y, x - m.x);
      m.a = a; act.sx = m.x; act.sy = m.y; act.ex = m.x + Math.cos(a) * M.len; act.ey = m.y + Math.sin(a) * M.len; act.dash = M.dash; act.dur = M.wind + M.dash + 0.15;
      T({ sh: 'l', x: m.x, y: m.y, a, len: M.len, w: M.w });
    } else if (k === 'ring') {
      const [x, y] = lead(p, M.wind), n = Math.min(M.n, M.max - G.monsters.filter(q => q.sum === m.id && !q.dying).length), a0 = Math.random() * 6.28;
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * Math.PI * 2, wx = x + Math.cos(a) * M.r, wy = y + Math.sin(a) * M.r;
        if (!AB.freeSpot(G.W, wx, wy, 12)) continue;
        const w = S.spawnMonster(G, 'wolf', wx, wy, false, 0, 1, m.lv);
        w.hunter = true; w.st = 'chase'; w.nodrop = true; w.sum = m.id; w.life = M.life; w.xpk = 0; w.stunT = M.daze;
      }
      S.fx(G, { k: 'howl', x: m.x, y: m.y });
    } else if (k === 'hex') {
      const zn = { k: 'mud', life: M.life, slow: M.slow }, [x, y] = lead(p, M.wind), a0 = Math.random() * 6.28;
      T({ sh: 'c', x, y, r: M.r, zn });
      for (let i = 0; i < M.extra + (m.ph ? 1 : 0); i++) { const a = a0 + i * 2.1; T({ sh: 'c', x: p.x + Math.cos(a) * 115, y: p.y + Math.sin(a) * 115, r: M.r, dur: M.wind + 0.15, zn }); }
    } else if (k === 'blink') {
      S.fx(G, { k: 'blink', x: m.x, y: m.y });
      const h = heading(p);
      for (let i = 0; i < 20; i++) {
        const a = h === null ? Math.random() * 6.28 : h + (Math.random() - 0.5) * (0.4 + i * 0.3), x = p.x + Math.cos(a) * M.ahead, y = p.y + Math.sin(a) * M.ahead;
        if (AB.freeSpot(G.W, x, y, m.r)) { m.x = x; m.y = y; break; }
      }
      S.fx(G, { k: 'blink', x: m.x, y: m.y });
    } else if (k === 'cone') { const [x, y] = lead(p, M.wind); m.a = Math.atan2(y - m.y, x - m.x); T({ sh: 'k', x: m.x, y: m.y, a: m.a, len: M.len, w: M.angle / 2 * Math.PI / 180 }); }
    else if (k === 'quake') {
      const [x, y] = lead(p, M.wind + M.delay * 2), a = Math.atan2(y - m.y, x - m.x); m.a = a;
      for (const off of m.ph ? [-M.fan, 0, M.fan] : [0]) for (let i = 1; i <= M.n; i++)
        T({ sh: 'c', x: m.x + Math.cos(a + off) * M.step * i, y: m.y + Math.sin(a + off) * M.step * i, r: M.r, dur: M.wind + i * M.delay });
      act.dur = M.wind + M.n * M.delay + 0.2;
    } else if (k === 'pull') {
      zone(G, { k: 'pull', x: m.x, y: m.y, r: M.r, life: M.wind, own: m.id });
      T({ sh: 'c', x: m.x, y: m.y, r: M.stomp });
    }
    m.act = act;
  }

  H.boss = function (G, m, dt) {
    const C = cfg().boss, S = AB.Sim, K = C.kinds[m.type];
    track(G, dt);
    m.atk = Math.max(0, (m.atk || 0) - dt); m.ctT = (m.ctT || 0) - dt;
    if (!m.ph && m.hp <= m.maxHp * C.rage) {
      m.ph = 1; m.speed *= C.rageSpeed;
      S.msg(G, window.CONFIG.BOSSES[m.type].name + ' в ярости! Удары идут чаще', -1, '#ff6a5a'); S.fx(G, { k: 'howl', x: m.x, y: m.y });
    }
    if (m.act) {
      const a = m.act;
      a.t += dt; m.vx = m.vy = 0;
      if (a.dash && a.t >= a.wind) {
        const k = Math.min(1, (a.t - a.wind) / a.dash), W = G.W;
        m.x = AB.clamp(AB.lerp(a.sx, a.ex, k), m.r, W.size - m.r); m.y = AB.clamp(AB.lerp(a.sy, a.ey, k), m.r, W.size - m.r);
        if (k >= 1) { const r = AB.resolveCollision(W, m.x, m.y, m.r); m.x = r[0]; m.y = r[1]; }
      }
      if (a.t < a.dur) return;
      m.act = null;
      if (m.seq.length) return; // следующий приём цепочки - в следующем кадре
      m.atkCd = m.ph ? C.ragePause : C.pause;
      if (!(m.landed >= m.seqAt)) { m.rec = C.open; m.atkCd += C.open; if (!m.openMsg) { m.openMsg = 1; S.msg(G, 'Босс промахнулся и открыт: бей!', -1, '#89ffdd'); } }
      return;
    }
    if (m.rec > 0) { m.rec -= dt; m.vx = m.vy = 0; return; }
    let p = null, d = Infinity;
    for (const q of G.players) if (!q.dead && !q.left) { const e = AB.dist(q.x, q.y, m.x, m.y); if (e < d) { d = e; p = q; } }
    if (!p) { m.seq = []; m.vx = m.vy = 0; return; }
    if (m.seq && m.seq.length) { bossMove(G, m, m.seq.shift(), p); return; }
    m.a = Math.atan2(p.y - m.y, p.x - m.x);
    if (m.atkCd <= 0 && d < 400) {
      // топот и взмах хороши только вплотную, рывок и остальное - на любом расстоянии
      const fits = q => q[0] !== 'stomp' && q[0] !== 'cone' || d < 170, all = (m.ph ? K.one.concat(K.two) : K.one).filter(fits), other = all.filter(q => q !== m.last);
      const seq = m.last = (other.length ? other : all)[Math.floor(Math.random() * (other.length || all.length))];
      if (!m.tip) { m.tip = 1; S.msg(G, K.tip, -1, '#ffda82'); }
      m.seq = seq.slice(); m.seqAt = G.clock; bossMove(G, m, m.seq.shift(), p);
      return;
    }
    const sp = m.speed * (m.slowT > 0 ? 1 - Math.min(40, m.slowPct) / 100 : 1), ox = m.x, oy = m.y;
    if (d > m.r + 20) { const r = AB.resolveCollision(G.W, m.x + Math.cos(m.a) * sp * dt, m.y + Math.sin(m.a) * sp * dt, m.r * 0.6); m.x = r[0]; m.y = r[1]; }
    for (const s of G.structs) if (AB.dist2(m.x, m.y, s.x, s.y) < (m.r + s.r) ** 2) s.hp -= m.dmg * dt; // ломает постройки на пути
    m.vx = (m.x - ox) / Math.max(dt, 0.001); m.vy = (m.y - oy) / Math.max(dt, 0.001);
    if (d < m.r + window.CONFIG.PLAYER_RADIUS + 6 && m.ctT <= 0) { m.ctT = C.contactCd; m.atk = 0.2; S.damagePlayer(G, p, m.contact, m); }
  };
  // Удар по зоне оставляет след: t.zn = { k, life, slow }
  H.leave = (G, t) => zone(G, { k: t.zn.k, x: t.x, y: t.y, r: t.r || 0, a: t.a || 0, len: t.len || 0, w: t.w || 0, sh: t.sh, life: t.zn.life, slow: t.zn.slow, own: t.owner });
  H.zones = function (G, dt) {
    if (!G.hz || !G.hz.length) return;
    G.hz = G.hz.filter(z => (z.t += dt) < z.life && G.monsters.some(m => m.id === z.own && !m.dying));
    for (const z of G.hz) if (z.slow) for (const p of G.players)
      if (!p.dead && !(p.evadeEnd > G.clock) && AB.inShape(z, p.x, p.y, 0)) { p.slowPct = p.slowT > 0 ? Math.max(p.slowPct || 0, z.slow) : z.slow; p.slowT = Math.max(p.slowT || 0, 0.2); }
  };
  // Притяжение голема: двигает своего героя и у хоста, и у гостя
  H.drift = function (G, p, dt) {
    if (!p || p.dead || !G.hz) return;
    for (const z of G.hz) if (z.k === 'pull') {
      const d = AB.dist(p.x, p.y, z.x, z.y);
      if (d > z.r || d < 40) continue;
      const { a, moving } = p;
      AB.movePlayer(G.W, p, (z.x - p.x) / d, (z.y - p.y) / d, cfg().boss.pull.speed * dt / AB.playerSpeed(p));
      p.a = a; p.moving = moving;
    }
  };

  H.lamps = function (G) {
    const L = cfg().lamp;
    for (const d of G.W.lamps) {
      if (G.lit & d.bit) continue;
      if (!G.players.some(p => !p.dead && !p.left && AB.dist2(p.x, p.y, d.x, d.y) < L.reach ** 2)) continue;
      G.lit |= d.bit;
      for (const p of G.players) if (!p.dead && AB.dist2(p.x, p.y, d.x, d.y) < L.radius ** 2) p.hp = Math.min(p.mhp, p.hp + p.mhp * L.heal);
      for (const m of G.monsters) if (!m.dying && AB.dist2(m.x, m.y, d.x, d.y) < L.radius ** 2) {
        m.slowT = Math.max(L.duration, m.slowT || 0); m.slowPct = Math.max(m.slowPct || 0, L.slow);
      }
      AB.Sim.fx(G, { k: 'lamp', x: d.x, y: d.y, r: L.radius });
      AB.Sim.msg(G, 'Фонарь зажжён! Лечение и замедление врагов', -1, '#9df8e3');
    }
  };

  H.reward = function (G) {
    const C = cfg();
    G.hunt = (G.hunt || 0) + 1;
    if (G.hunt < C.kills) return;
    G.hunt = 0; G.store.planks += C.planks;
    const fed = AB.Sim.feedFire(G, G.fires.find(f => f.main), C.fuel);
    AB.Sim.msg(G, 'Охота! +' + C.planks + ' досок на склад' + (fed ? ' и топливо в костёр' : ''), -1, '#ffda82');
  };
})(window.AB);
