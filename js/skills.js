// Развитие персонажа: характеристики, умения, профессии, выбор при повышении уровня.
(function (AB) {
  const C = () => window.CONFIG;
  const Sk = AB.Skills = {};

  // Все ключи характеристик
  Sk.statKeys = function () {
    if (Sk._keys) return Sk._keys;
    const set = new Set(Object.keys(C().STAT_LABELS));
    ['turretBuild', 'moduleBuild', 'structBuild', 'mark', 'shopBuild'].forEach(k => set.add(k));
    Sk._keys = Array.from(set);
    return Sk._keys;
  };
  Sk.find = function (id) {
    return C().SKILLS.find(s => s.id === id) || C().SUPER_SKILLS.find(s => s.id === id);
  };
  const val = (v, tier) => Array.isArray(v) ? (v[Math.max(0, Math.min(v.length - 1, tier - 1))] || 0) : v;
  Sk.value = val;

  // Пересчитать характеристики игрока
  Sk.recalc = function (p) {
    const cfg = C();
    const st = {};
    Sk.statKeys().forEach(k => st[k] = 0);
    const prof = cfg.PROFESSIONS[p.prof];
    if (prof) for (const k in prof.stats) st[k] = (st[k] || 0) + prof.stats[k];
    for (const s of p.skills) {
      const def = Sk.find(s.id);
      if (!def) continue;
      for (const k in def.stats) st[k] = (st[k] || 0) + val(def.stats[k], s.tier);
    }
    // мастерство (после того как все боевые навыки прокачаны)
    if (p.mast && cfg.MASTERY) for (const id in p.mast) { const d = cfg.MASTERY.find(q => q.id === id); if (d) for (const k in d.stats) st[k] = (st[k] || 0) + d.stats[k] * p.mast[id]; }
    if (AB.Paths) AB.Paths.stats(p, st); // направления развития (Хардкор)
    // надетая одежда
    if (p.eq) for (const k in p.eq) { const it = p.eq[k]; if (it && it.m) for (const q in it.m) st[q] = (st[q] || 0) + it.m[q]; }
    const oldM = p.mhp || cfg.PLAYER_MAX_HP;
    p.st = st;
    p.mhp = Math.max(20, cfg.PLAYER_MAX_HP + st.maxHp);
    if (p.mhp > oldM) p.hp += p.mhp - oldM;
    p.hp = Math.min(p.hp, p.mhp);
  };

  // Описание умения: строки «+12% Урон»
  Sk.lines = function (def, tier) {
    const L = C().STAT_LABELS, out = [];
    for (const k in def.stats) {
      const v = val(def.stats[k], tier);
      if (!v || !L[k]) continue;
      const num = Math.round(v * 100) / 100;
      out.push({ s: `${v > 0 ? '+' : ''}${num}${L[k][1] ? '%' : ''} ${L[k][0]}`, bad: v < 0 });
    }
    return out;
  };

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // Сгенерировать варианты для игрока. kind: 'n' — обычное, 's' — супер
  Sk.makeOffers = function (G, p, kind) {
    const cfg = C();
    const owned = new Set(p.skills.map(s => s.id));
    const n = cfg.SKILL_CHOICES;
    if (kind === 's') {
      const pool = shuffle(cfg.SUPER_SKILLS.filter(s => !owned.has(s.id)));
      if (pool.length) return pool.slice(0, n).map(s => ({ id: s.id, tier: 4, sup: 1 }));
    }
    const profs = new Set(G.players.map(q => q.prof));
    const pool = cfg.SKILLS.filter(s => (!s.prof || s.prof === p.prof) && (!s.partner || profs.has(s.partner)) && (!s.unique || !owned.has(s.id)));
    const base = kind === 's' ? 4 : Math.min(4, G.fireLevel);
    const out = [];
    for (let i = 0; i < n; i++) {
      let tier = base;
      if (tier < 4 && Math.random() * 100 < (p.st.luck || 0) * cfg.LUCK_TIER_UP) tier++;
      let cand = pool.filter(s => (s.min || 1) <= tier && !out.some(o => o.id === s.id));
      if (!cand.length) cand = pool.filter(s => !out.some(o => o.id === s.id));
      if (!cand.length) break;
      // умения профессий и синергии выпадают чуть чаще
      const weights = cand.map(s => s.partner ? 1.8 : s.prof ? 1.4 : 1);
      let r = Math.random() * weights.reduce((a, b) => a + b, 0), k = 0;
      while (r > weights[k]) { r -= weights[k]; k++; }
      const s = cand[Math.min(k, cand.length - 1)];
      out.push({ id: s.id, tier: Math.max(tier, s.min || 1), sup: 0 });
    }
    return out;
  };

  Sk.ensureOffers = function (G, p) {
    if (!p.offers && p.queue.length) p.offers = Sk.makeOffers(G, p, p.queue[0]);
  };

  Sk.pick = function (G, p, i) {
    if (!p.offers || !p.offers[i]) return;
    const o = p.offers[i];
    p.skills.push({ id: o.id, tier: o.tier, sup: o.sup });
    Sk.recalc(p);
    p.queue.shift(); p.offers = null; p.rr = 0;
    const def = Sk.find(o.id);
    AB.Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: def.name, t: o.tier, sup: o.sup });
    Sk.ensureOffers(G, p);
  };

  // Цена смены вариантов: 30 → 50 → 70 → 70 … (n — сколько раз уже меняли в этом выборе)
  Sk.rerollPrice = function (n) { const R = C().REROLL_COINS || [30, 50, 70]; return R[Math.min(R.length - 1, n || 0)]; };
  Sk.reroll = function (G, p) {
    if (!p.offers) return;
    const cost = Sk.rerollPrice(p.rr);
    if ((G.coins || 0) < cost) { AB.Sim.msg(G, `Сменить варианты: нужно ${cost} $ (в казне ${Math.floor(G.coins || 0)})`, p.id, '#ff9d7a'); return; }
    G.coins -= cost; p.rr = (p.rr || 0) + 1;
    p.offers = Sk.makeOffers(G, p, p.queue[0]);
    AB.Sim.msg(G, `Варианты умений сменены за ${cost} $`, p.id, '#ffd24a');
  };

  Sk.rerollCost = function (p) { return Sk.rerollPrice(p.rr); };

  // Сумма характеристики по всей команде (для синергий)
  Sk.team = function (G) {
    const t = {};
    for (const p of G.players) if (p.st) for (const k in p.st) if (p.st[k]) t[k] = (t[k] || 0) + p.st[k];
    return t;
  };
})(window.AB);
