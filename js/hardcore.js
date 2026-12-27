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
