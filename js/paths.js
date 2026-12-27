/* Развитие героя в Хардкоре: направления, таланты, слияния, мана, заклинания, физика толчков и знамения ночей.
 * Числа - CONFIG.HARDCORE.build и CONFIG.HARDCORE.omen. Решения принимает хост, гость получает готовые поля. */
(function (AB) {
  const P = AB.Paths = {};
  const H = AB.Hardcore, TAU = Math.PI * 2, rnd = Math.random;
  const B = () => window.CONFIG.HARDCORE.build;
  const S = () => AB.Sim;
  P.ELS = ['steel', 'fire', 'frost', 'storm'];

  /* ======================= ОЧКИ И ВЫБОР ======================= */
  P.rank = (p, id) => (p.tal && p.tal[id]) || 0;
  P.has = (p, id) => !!p.fus && p.fus.includes(id);
  // Очки направлений: таланты + выбранное направление + навыки с меткой
  P.points = function (p) {
    const b = B(), o = {};
    for (const k in b.paths) o[k] = 0;
    for (const id in p.tal || {}) if (b.talents[id]) o[b.talents[id].path] += p.tal[id];
    for (const k of p.dirs || []) if (k in o) o[k] += b.pickPts;
    for (const a of p.ab || []) { const t = b.tags[a.id]; if (t) o[t]++; }
    return o;
  };
  P.mark = (p, path, i) => ((p._pp || (p._pp = P.points(p)))[path] || 0) >= B().marks[i];
  // Главная стихия героя - от неё заклинание R и окраска приёма Q
  P.element = function (p) {
    const pts = p._pp || (p._pp = P.points(p));
    let best = null;
    for (const k of P.ELS) if (pts[k] > 0 && (!best || pts[k] > pts[best] || (pts[k] === pts[best] && (p.dirs || [])[0] === k))) best = k;
    return best;
  };
  P.spell = function (p) { const e = P.element(p); return e && P.mark(p, e, 0) ? e : null; };
  P.init = function (p) {
    if (p.tal) return;
    p.tal = {}; p.dirs = []; p.fus = []; p.rsp = 0; p.mana = B().mana.max;
    p.bp = Math.floor(((p.xl || 1) - 1) / 3); // старое сохранение: часть уровней превращается в свободные очки
  };
  // Друг вошёл в середине игры: догоняет хозяина до 80% его уровня опыта
  P.catchUp = function (G, p) {
    const h = G.players.find(q => q.id === 0); if (!h) return;
    const to = Math.floor(h.xl * 0.8);
    while (p.xl < to) { p.xl++; p.aq++; }
    S().ensureAbOffers(G, p);
  };
  // Характеристики от талантов (вызывает Skills.recalc до расчёта здоровья)
  P.stats = function (p, st) {
    if (!H.on() || !p.tal) return;
    const b = B();
    p._pp = P.points(p);
    for (const id in p.tal) { const d = b.talents[id]; if (d && d.stats) for (const k in d.stats) st[k] = (st[k] || 0) + d.stats[k] * p.tal[id]; }
    for (const k of p.dirs) { const s = b.paths[k].base; for (const q in s || {}) st[q] = (st[q] || 0) + s[q]; }
    if (P.mark(p, 'far', 0)) st.range += 20;
    if (P.mark(p, 'far', 1)) st.proj += 1;
    if (P.mark(p, 'far', 2)) st.pierce += 1;
  };
  P.manaMax = (p) => B().mana.max + B().talents.well.v * P.rank(p, 'well') + (P.mark(p, 'arcana', 0) ? 25 : 0);
  P.manaRegen = (p) => B().mana.regen + B().talents.flow.v * P.rank(p, 'flow');

  // Какое направление пора выбрать: 0 - стихия, 1 - манера боя, -1 - всё выбрано
  P.due = function (p) {
    if (!H.on() || !p.tal) return -1;
    const b = B(), have = p.dirs || [];
    for (let i = 0; i < 2; i++) if (p.xl >= b.pickLv[i] && !have.some(k => b.paths[k].kind === (i ? 'st' : 'el'))) return i;
    return -1;
  };
  P.fuseReady = function (p) {
    const b = B(), pts = P.points(p);
    if ((p.fus || []).length >= b.fuseMax) return [];
    return Object.keys(b.fusions).filter(id => !P.has(p, id) && b.fusions[id].of.every(k => pts[k] >= b.fuseNeed));
  };
  // Предел ранга: свои направления - до конца, чужие - только в поддержку
  P.rankMax = (p, id) => ((p.dirs || []).includes(B().talents[id].path) ? B().maxRank : B().otherRank);
  P.canRank = (p, id) => !!B().talents[id] && P.rank(p, id) < P.rankMax(p, id);

  /* ======================= КНИГА СБОРОК ======================= */
  // Лучшая ночь каждой пары "стихия + манера" у этого игрока: { 'fire-far': 12 }
  P.book = function () { try { return JSON.parse(localStorage.getItem('avibro-builds')) || {}; } catch (e) { return {}; } };
  P.pair = function (p) { const d = p.dirs || [], b = B(); const e = d.find(k => b.paths[k].kind === 'el'), s = d.find(k => b.paths[k].kind === 'st'); return e && s ? e + '-' + s : null; };
  P.record = function (p, nights) {
    const k = P.pair(p), bk = P.book(); if (!k || !(nights > (bk[k] || 0))) return;
    bk[k] = nights; try { localStorage.setItem('avibro-builds', JSON.stringify(bk)); } catch (e) { /* */ }
  };
  P.pairs = function () { const b = B(), st = Object.keys(b.paths).filter(k => b.paths[k].kind === 'st'); return P.ELS.flatMap(e => st.map(s => e + '-' + s)); };
  P.pairName = (k) => k.split('-').map(q => B().paths[q].name).join(' + ');
  // Что попробовать в следующий раз: ещё не игранное, иначе самое слабое; по возможности другая стихия
  P.advice = function (p) {
    const bk = P.book(), now = p && P.pair(p), el = now && now.split('-')[0];
    const list = P.pairs().filter(k => k !== now).map(k => ({ k, w: (bk[k] || 0) + (k.split('-')[0] === el ? 0.5 : 0) + rnd() * 0.4 }));
    return list.sort((a, c) => a.w - c.w)[0].k;
  };

  const take = (list) => { let r = rnd() * list.reduce((a, c) => a + c.w, 0), k = 0; while (k < list.length - 1 && r > list[k].w) { r -= list[k].w; k++; } return list.splice(k, 1)[0]; };
  // Карты нового уровня. abCards - готовые варианты навыков { id, lv, iron, w }
  P.offers = function (G, p, abCards, n) {
    const b = B(), due = P.due(p), out = [];
    if (due >= 0) return Object.keys(b.paths).filter(k => b.paths[k].kind === (due ? 'st' : 'el')).map(id => ({ id, dir: 1 }));
    const dirs = p.dirs || [], pts = P.points(p);
    const tal = Object.keys(b.talents).filter(id => P.canRank(p, id)).map(id => {
      const path = b.talents[id].path;
      return { id, tal: 1, lv: P.rank(p, id) + 1, iron: 0, w: dirs.includes(path) ? b.focus : 0.5 + Math.min(1, pts[path] * 0.15) };
    });
    const fus = P.fuseReady(p).map(id => ({ id, fus: 1, iron: 0, w: 1 }));
    if (fus.length) out.push(take(fus)); // слияние всегда среди вариантов, пока не взято
    const own = tal.filter(c => dirs.includes(b.talents[c.id].path));
    if (own.length) { const c = take(own); tal.splice(tal.indexOf(c), 1); out.push(c); }
    const free = abCards.filter(c => c.iron <= S().ironOf(G, p));
    if (free.length && out.length < n) { const c = take(free); abCards.splice(abCards.indexOf(c), 1); out.push(c); }
    const pool = tal.concat(abCards);
    while (out.length < n && pool.length) out.push(take(pool));
    return out.map(o => { const c = Object.assign({}, o); delete c.w; return c; });
  };
  function learned(G, p, name, t) {
    AB.Skills.recalc(p);
    S().fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: name, t: t || 3 });
  }
  // Взять карту направления, таланта или слияния. true - обработано; spend - тратит ли выбор уровня
  P.take = function (G, p, o) {
    const b = B();
    if (o.dir) { if (p.dirs.includes(o.id)) return false; p.dirs.push(o.id); learned(G, p, b.paths[o.id].name, 4); return true; }
    if (o.tal) { if (!P.canRank(p, o.id)) return false; p.tal[o.id] = P.rank(p, o.id) + 1; learned(G, p, b.talents[o.id].name + ' ' + p.tal[o.id], 2); return true; }
    if (o.fus) {
      if (!P.fuseReady(p).includes(o.id)) return false;
      p.fus.push(o.id); learned(G, p, 'Слияние: ' + b.fusions[o.id].name, 4);
      S().fx(G, { k: 'fuse', x: p.x, y: p.y, c: b.fusions[o.id].of.map(k => b.paths[k].color) });
      return true;
    }
    return false;
  };
  P.respecCost = (p) => { const c = B().respec.cost; return c[Math.min(c.length - 1, p.rsp || 0)]; };
  P.atFire = function (G, p) { const f = G.fires.find(q => q.main); return !!f && AB.dist(p.x, p.y, f.x, f.y) <= B().respec.radius; };
  function payReset(G, p) {
    const cost = P.respecCost(p);
    if (!P.atFire(G, p)) { S().msg(G, 'Сброс - только у главного костра', p.id, '#ff9d7a'); return false; }
    if (G.coins < cost) { S().msg(G, 'Сброс стоит ' + cost + ' $, в казне ' + Math.floor(G.coins), p.id, '#ff9d7a'); return false; }
    G.coins -= cost; p.rsp = (p.rsp || 0) + 1;
    return true;
  }
  // Команды экрана "Развитие": вложить свободное очко, сбросить развитие, забыть навык
  P.command = function (G, p, c, x) {
    const b = B();
    if (c === 'auto') { // x = 'spell:1' - включить, 'spell:0' - выключить
      const [k, v] = String(x).split(':');
      if (k === 'dash' || k === 'moveSkill' || k === 'spell') p.auto = Object.assign({}, p.auto, { [k]: +v ? 1 : 0 });
      return;
    }
    if (c === 'talup' || c === 'fuseup') {
      if (!(p.bp > 0)) return;
      if (P.take(G, p, c === 'talup' ? { id: x, tal: 1 } : { id: x, fus: 1 })) { p.bp--; if (p.ao) { p.ao = null; S().ensureAbOffers(G, p); } }
    } else if (c === 'respec') {
      const n = Object.values(p.tal).reduce((a, v) => a + v, 0) + p.fus.length;
      if (!n && !p.dirs.length && !(p.gifts || []).length) { S().msg(G, 'Сбрасывать пока нечего', p.id); return; }
      if (!payReset(G, p)) return;
      p.bp = (p.bp || 0) + n; p.tal = {}; p.dirs = []; p.fus = []; p.gifts = []; p.ao = null;
      AB.Skills.recalc(p); p.mana = Math.min(p.mana, P.manaMax(p));
      S().msg(G, 'Развитие сброшено. Свободных очков: ' + p.bp + '. Выбери направление заново', p.id, '#8ef5e1');
      S().fx(G, { k: 'fuse', x: p.x, y: p.y, c: ['#8ef5e1', '#ffffff'] });
      S().ensureAbOffers(G, p);
    } else if (c === 'forget') {
      const a = p.ab.find(q => q.id === x), d = a && S().abDef(a.id);
      if (!a || d.start || !payReset(G, p)) return;
      p.ab = p.ab.filter(q => q !== a); p.aq += a.lv; p.ao = null;
      for (let lv = 1; lv <= a.lv; lv++) G.store.iron += S().abIron(lv); // железо возвращается на склад
      G.bots = G.bots.filter(q => q.owner !== p.id || q.ab !== a.id); G.mines = G.mines.filter(q => q.owner !== p.id || q.ab !== a.id);
      AB.Skills.recalc(p);
      S().msg(G, 'Забыт навык: ' + d.name + '. Выборов вернулось: ' + a.lv, p.id, '#8ef5e1');
      S().ensureAbOffers(G, p);
    }
  };

  /* ======================= МАНА И ЗАКЛИНАНИЯ ======================= */
  P.power = (p) => 1 + 0.07 * P.rank(p, 'well') + (P.mark(p, 'arcana', 2) ? 0.35 : 0);
  P.gain = function (p, n) { if (!p.dead) p.mana = Math.min(P.manaMax(p), (p.mana || 0) + n); };
  P.spend = function (G, p, n) {
    if (p.mana < n) { S().msg(G, 'Мало маны: нужно ' + n, p.id, '#7fc0ff'); return false; }
    p.mana -= n;
    if (P.has(p, 'iceward')) p.sh = Math.min(p.mhp * 0.6, (p.sh || 0) + n * B().fusions.iceward.power);
    if (P.has(p, 'runeblade')) p.runeT = G.clock + B().fusions.runeblade.t;
    return true;
  };
  function spellStrike(G, p, e, base) {
    const sp = B().spells[e], Sm = S();
    const hit = (m, o) => Sm.damageMonster(G, m, base, Object.assign({ p, src: 'weapon', noProc: true, sp: 1, el: e }, o));
    const around = (r) => G.monsters.filter(m => !m.dying && !m.dead && AB.dist2(p.x, p.y, m.x, m.y) < (r + m.r) ** 2);
    if (e === 'steel') {
      Sm.fx(G, { k: 'whirl', x: p.x, y: p.y, r: sp.r });
      for (const m of around(sp.r)) hit(m, { kb: sp.knock });
    } else if (e === 'frost') {
      Sm.fx(G, { k: 'icewave', x: p.x, y: p.y, r: sp.r });
      for (const m of around(sp.r)) { P.freeze(G, m, sp.stun); hit(m); }
    } else if (e === 'storm') {
      const list = around(sp.range).filter(m => AB.losClear(G, p.x, p.y, m.x, m.y)).sort((a, b) => AB.dist2(p.x, p.y, a.x, a.y) - AB.dist2(p.x, p.y, b.x, b.y)).slice(0, sp.n);
      for (const m of list) { Sm.fx(G, { k: 'skybolt', x: m.x, y: m.y, r: 34 }); hit(m, { bolt: 1 }); }
    } else {
      const list = around(sp.range).sort(() => rnd() - 0.5);
      for (let i = 0; i < sp.n; i++) {
        const m = list[i % Math.max(1, list.length)]; if (!m) break;
        const j = i < list.length ? 0 : 45, a = rnd() * TAU;
        G.tele.push({ id: G.nextId++, sh: 'c', x: m.x + (m.vx || 0) * 0.3 + Math.cos(a) * j, y: m.y + (m.vy || 0) * 0.3 + Math.sin(a) * j, r: sp.r, t: 0, dur: 0.45 + i * 0.1, dmg: base, fr: 1, pid: p.id, el: 'fire', lk: 'meteor' });
      }
    }
    return true;
  }
  P.cast = function (G, p) {
    const b = B(), e = P.spell(p);
    if (p.spellEnd > G.clock) return;
    if (!e) { S().msg(G, 'Заклинание откроется на ' + b.marks[0] + ' очках стихии', p.id, '#7fc0ff'); return; }
    const sp = b.spells[e], reach = (sp.range || sp.r) + 30;
    if (!G.monsters.some(m => !m.dying && AB.dist2(p.x, p.y, m.x, m.y) < reach * reach)) { S().msg(G, 'Подойди ближе к врагу', p.id, '#ffce88'); return; }
    if (!P.spend(G, p, b.mana.spellCost)) return;
    p.spellEnd = G.clock + 1;
    const base = H.weaponDamage(G, p) * sp.mult * P.power(p) * (1 + b.spellPts * p._pp[e]);
    S().fx(G, { k: 'cast', x: p.x, y: p.y, c: b.paths[e].color, s: sp.name });
    spellStrike(G, p, e, base);
    if (P.has(p, 'comet')) p.echo = { t: G.clock + b.fusions.comet.delay, e, base: base * b.fusions.comet.power };
  };

  /* ======================= АВТОМАТИЧЕСКИЙ РЕЖИМ ======================= */
  // Враги, по которым стоит бить: видимые, в радиусе, не спящая стража
  function foes(G, p, r) {
    return G.monsters.filter(m => !m.dead && !m.dying && (!m.guard || m.st === 'chase') && AB.dist2(p.x, p.y, m.x, m.y) <= (r + m.r) ** 2 && AB.losClear(G, p.x, p.y, m.x, m.y));
  }
  function worth(G, p, r, need) {
    const list = foes(G, p, r), big = H.weaponDamage(G, p) * B().auto.strong;
    return list.length >= need || list.some(m => m.boss || m.es || m.hp >= big);
  }
  // Направление уклонения, если прямо сейчас прилетит удар; иначе null
  function danger(G, p) {
    const C = window.CONFIG.HARDCORE, soon = B().auto.dodge;
    for (const m of G.monsters) {
      if (!(m.wu > 0 && m.wu <= soon) || m.dying || m.stunT > 0) continue;
      if (AB.inShape({ sh: 'k', x: m.x, y: m.y, a: m.a, len: m.r + C.reach, w: C.arc }, p.x, p.y, 0)) return Math.atan2(p.y - m.y, p.x - m.x);
    }
    for (const t of G.tele) if (!t.fr && !t.warn && t.dur - t.t <= soon && AB.inShape(t, p.x, p.y, 0)) return t.sh === 'c' ? Math.atan2(p.y - t.y, p.x - t.x) : t.a + Math.PI / 2;
    return null;
  }
  P.auto = function (G, p) {
    const a = p.auto; if (!a) return;
    const b = B(), M = b.mana, C = window.CONFIG.HARDCORE;
    if (a.dash && !(p.dashEnd > G.clock)) { const d = danger(G, p); if (d !== null) H.action(G, p, 'dash', d); }
    if (p.autoT > G.clock || !(a.spell || a.moveSkill)) return;
    p.autoT = G.clock + 0.12;
    let save = 0;
    if (a.spell) {
      const e = P.spell(p), sp = e && b.spells[e];
      if (sp && worth(G, p, sp.range || sp.r, b.auto.need.spell)) {
        if (p.mana >= M.spellCost) { if (!(p.spellEnd > G.clock)) P.cast(G, p); } else save = M.spellCost; // стая рядом: копим на заклинание, Q не съедает ману
      }
    }
    if (a.moveSkill && !save && p.mana >= M.qCost && !(p.moveEnd > G.clock)) {
      const v = C.moves[p.prof];
      if (worth(G, p, v.range + H.rank(p) * C.rangeBonus, b.auto.need[p.prof])) H.action(G, p, 'moveSkill');
    }
  };
  // Подсказка: когда приём срабатывает сам
  P.autoText = function (p, c) {
    const n = B().auto.need[c === 'spell' ? 'spell' : p.prof];
    return c === 'dash' ? 'Уклоняется сам перед самым ударом' : 'Бьёт сам: ' + (n > 1 ? `врагов рядом от ${n} или один сильный` : 'враг в радиусе действия');
  };

  /* ======================= УРОН ======================= */
  // Стихия удара: явная, по виду урона, иначе сталь (обычное оружие)
  const elOf = (o) => o.el || (o.src === 'burn' || o.src === 'fire' || o.src === 'aura' ? 'fire' : o.src === 'chain' ? 'storm' : 'steel');
  P.frozen = (G, m) => m.iceEnd > G.clock;
  P.mult = function (G, m, o) {
    let k = 1;
    const W = window.CONFIG.HARDCORE.omen;
    if (m.el) { const e = elOf(o); if (e === m.el) k *= W.same; else if (W.els[m.el].foe === e) k *= W.weak; }
    const p = o.p;
    if (!p || !p.tal || o.src === 'burn') return k; // поджог уже посчитан от усиленного удара
    const b = B(), T = b.talents, F = b.fusions, d = AB.dist(p.x, p.y, m.x, m.y) - m.r, r = (id) => P.rank(p, id) * T[id].v / 100;
    let add = 0;
    if (o.src === 'weapon' && !o.sp) add += r('edge') + (p.runeT > G.clock ? F.runeblade.power / 100 : 0);
    if (d < b.close) add += r('brawl') + (P.mark(p, 'close', 2) ? 0.25 : 0) + (P.has(p, 'berserk') && p.hp < p.mhp / 2 ? F.berserk.power / 100 : 0);
    else if (d > b.far) add += r('aim');
    if (m.burn) add += r('ember');
    if (m.slowT > 0 || P.frozen(G, m)) add += r('brittle');
    if (P.frozen(G, m) && P.mark(p, 'frost', 2)) add += 0.4;
    if (m.shockEnd > G.clock) add += F.super.power / 100;
    k *= 1 + add;
    if (o.bolt || o.src === 'chain') k *= (P.mark(p, 'storm', 2) ? 1.5 : 1) * (P.has(p, 'plasma') && m.burn ? 2 : 1);
    if (d > b.far && !o.sp && o.src === 'weapon' && P.has(p, 'hawk') && rnd() * 100 < F.hawk.power) { k *= 2; o.crit = true; }
    return k;
  };
  P.freeze = function (G, m, t) {
    if (m.boss) { m.slowT = Math.max(m.slowT || 0, t); m.slowPct = Math.max(m.slowPct || 0, 30); return; } // босса только замедляет
    m.stunT = Math.max(m.stunT || 0, t); m.iceEnd = Math.max(m.iceEnd || 0, G.clock + t); m.chill = 0;
  };
  const around = (G, m, r, skip) => G.monsters.filter(q => q !== skip && !q.dying && !q.dead && AB.dist2(m.x, m.y, q.x, q.y) < (r + q.r) ** 2);
  function blast(G, p, x, y, r, dmg, el, skip) {
    S().fx(G, { k: el === 'frost' ? 'shards' : 'boom', x, y, r });
    for (const q of around(G, { x, y }, r, skip)) S().damageMonster(G, q, dmg, { p, src: 'boom', noProc: true, el, ang: Math.atan2(q.y - y, q.x - x) });
  }
  // Молния по стае: от монстра m к соседям
  P.arc = function (G, p, m, dmg, from) {
    const cfg = window.CONFIG, n = cfg.CHAIN_TARGETS + (P.mark(p, 'storm', 1) ? 2 : 0), hit = new Set(from ? [] : [m]);
    const pts = from ? [[from.x, from.y]] : [[m.x, m.y]];
    let cur = from || m;
    for (let i = 0; i < n; i++) {
      let best = null, bd = cfg.CHAIN_RANGE ** 2;
      for (const q of G.monsters) { if (hit.has(q) || q.dying || q.dead) continue; const d = AB.dist2(cur.x, cur.y, q.x, q.y); if (d < bd) { bd = d; best = q; } }
      if (!best) break;
      hit.add(best); pts.push([best.x, best.y]); cur = best;
      S().damageMonster(G, best, dmg, { p, src: 'chain', noProc: true, bolt: 1 });
    }
    if (pts.length > 1) S().fx(G, { k: 'bolt', pts });
  };
  function heavy(G, p, m) {
    const b = B();
    if (P.has(p, 'magma')) blast(G, p, m.x, m.y, b.fusions.magma.r, H.weaponDamage(G, p) * b.fusions.magma.power, 'fire', m);
    if (P.has(p, 'thunder')) P.arc(G, p, m, H.weaponDamage(G, p) * b.fusions.thunder.power);
  }
  // После удара игрока. dmg - уже нанесённый урон
  P.onHit = function (G, m, dmg, o) {
    const p = o.p;
    if (!p || !p.tal) return;
    const b = B(), F = b.fusions, weapon = o.src === 'weapon' && !o.noProc, magic = !!o.sp, d = AB.dist(p.x, p.y, m.x, m.y) - m.r;
    const chilled = m.slowT > 0 || P.frozen(G, m);
    if (d < b.close && !p.dead && o.src !== 'burn') {
      const heal = (P.mark(p, 'close', 1) ? b.paths.close.leech : 0) + (P.has(p, 'berserk') && p.hp < p.mhp / 2 ? 3 : 0);
      if (heal) p.hp = Math.min(p.mhp, p.hp + dmg * heal / 100);
    }
    if (o.bolt || o.src === 'chain') {
      if (P.has(p, 'dynamo')) P.gain(p, F.dynamo.power);
      if (P.has(p, 'plasma')) S().applyBurn(m, dmg * 0.3, p.id);
      if (P.has(p, 'super') && chilled) { m.shockEnd = G.clock + F.super.t; if (!m.boss) m.stunT = Math.max(m.stunT || 0, F.super.stun); }
    }
    if (!weapon && !magic) return;
    // стихии: таланты действуют и на обычные удары, и на приёмы; заклинание несёт свою стихию даже без таланта
    const burn = P.rank(p, 'ignite') * b.talents.ignite.v / 100 + (o.el === 'fire' ? 0.2 : 0);
    if (burn) S().applyBurn(m, dmg * burn * (P.mark(p, 'fire', 2) ? 1.6 : 1), p.id);
    const chill = P.rank(p, 'chill') * b.talents.chill.v + (o.el === 'frost' ? 25 : 0);
    if (chill) {
      m.slowPct = Math.min(70, Math.max(m.slowT > 0 ? m.slowPct || 0 : 0, chill)); m.slowT = Math.max(m.slowT || 0, 1.6);
      if (P.mark(p, 'frost', 1) && !P.frozen(G, m) && !(m.chillCd > G.clock)) {
        m.chillCd = G.clock + 0.3; m.chill = (m.chill || 0) + 1;
        if (m.chill >= 5) { P.freeze(G, m, 1.3); m.chillCd = G.clock + 4; }
      }
    }
    if (P.has(p, 'steam') && m.burn && chilled && !(m.steamCd > G.clock)) { m.steamCd = G.clock + F.steam.cd; blast(G, p, m.x, m.y, F.steam.r, dmg * F.steam.power, 'fire'); }
    if (P.has(p, 'shatter') && P.frozen(G, m) && !(m.shatCd > G.clock)) { m.shatCd = G.clock + F.shatter.cd; blast(G, p, m.x, m.y, F.shatter.r, dmg * F.shatter.power, 'frost', m); }
    if (!weapon) { if (P.has(p, 'thunder') && !(p.thunCd > G.clock)) { p.thunCd = G.clock + 0.4; P.arc(G, p, m, dmg * F.thunder.power); } return; }
    if (rnd() * 100 < P.rank(p, 'arc') * b.talents.arc.v) P.arc(G, p, m, dmg * window.CONFIG.CHAIN_DMG);
    if (d > b.far) {
      if (P.has(p, 'blizzard')) for (const q of around(G, m, F.blizzard.r)) { q.slowT = Math.max(q.slowT || 0, 1.6); q.slowPct = Math.max(q.slowPct || 0, 35); }
      if (P.has(p, 'napalm') && rnd() * 100 < F.napalm.chance) blast(G, p, m.x, m.y, F.napalm.r, dmg * F.napalm.power, 'fire', m);
      if (P.has(p, 'skybolt') && rnd() * 100 < F.skybolt.chance) {
        S().fx(G, { k: 'skybolt', x: m.x, y: m.y, r: F.skybolt.r });
        for (const q of around(G, m, F.skybolt.r)) S().damageMonster(G, q, dmg * F.skybolt.power, { p, src: 'boom', noProc: true, el: 'storm', bolt: 1 });
      }
    }
    if (P.mark(p, 'steel', 1)) {
      p.hvy = (p.hvy || 0) + 1;
      if (p.hvy >= 6 && !m.dead && m.hp > 0) {
        p.hvy = 0; S().fx(G, { k: 'heavy', x: m.x, y: m.y });
        S().damageMonster(G, m, dmg * 1.5, { p, src: 'weapon', noProc: true, el: 'steel', crit: true, kb: 48, ang: Math.atan2(m.y - p.y, m.x - p.x) });
        heavy(G, p, m);
      }
    }
  };
  P.onKill = function (G, m, p) {
    if (p && p.tal) {
      P.gain(p, B().mana.kill);
      if (m.burn && P.mark(p, 'fire', 1)) blast(G, p, m.x, m.y, 78, m.maxHp * 0.22, 'fire', m);
    }
    if (m.el === 'fire') {
      const E = window.CONFIG.HARDCORE.omen.els.fire;
      G.tele.push({ id: G.nextId++, sh: 'c', x: m.x, y: m.y, r: E.boom, t: 0, dur: E.delay, dmg: m.dmg * E.dmg, fr: 0, lk: 'ember' });
    }
    if (m.boss) for (const q of G.players) if (q.tal) { q.bp += B().bossPts; S().msg(G, 'Свободное очко развития за босса! Клавиша L', q.id, '#8ef5e1'); }
  };
  P.early = function (G) { const h = window.CONFIG.HARDCORE; return Math.min(1, h.early + (1 - h.early) * (G.day - 1) / (h.earlyNights - 1)); };
  // Урон по герою с учётом направлений
  P.damageIn = function (p, dmg, src) {
    if (!p.tal || !src || !src.r) return dmg;
    const b = B();
    if (src.slowT > 0 && p.dirs.includes('frost')) dmg *= 1 - b.paths.frost.numb / 100;
    if (P.mark(p, 'close', 0) && AB.dist(p.x, p.y, src.x, src.y) < b.close) dmg *= 1 - b.paths.close.guard / 100;
    return dmg;
  };
  P.onHurt = function (G, p, src) {
    if (!p.tal) return;
    const F = B().fusions;
    if (P.has(p, 'icebody') && !(p.icebCd > G.clock)) {
      p.icebCd = G.clock + F.icebody.cd; S().fx(G, { k: 'icewave', x: p.x, y: p.y, r: F.icebody.r });
      for (const m of around(G, p, F.icebody.r)) P.freeze(G, m, F.icebody.stun);
    }
    if (P.has(p, 'staticb') && !(p.statCd > G.clock)) {
      p.statCd = G.clock + F.staticb.cd;
      for (const m of around(G, p, F.staticb.r).sort((a, b) => AB.dist2(p.x, p.y, a.x, a.y) - AB.dist2(p.x, p.y, b.x, b.y)).slice(0, 3)) {
        S().fx(G, { k: 'bolt', pts: [[p.x, p.y], [m.x, m.y]] });
        S().damageMonster(G, m, H.weaponDamage(G, p) * F.staticb.power, { p, src: 'chain', noProc: true, bolt: 1 });
      }
    }
    const E = src && src.el === 'frost' && window.CONFIG.HARDCORE.omen.els.frost;
    if (E) { p.slowT = E.slowT; p.slowPct = E.slow; }
  };

  /* ======================= ФИЗИКА ТОЛЧКОВ ======================= */
  P.push = function (m, ang, kb, dmg, p) {
    const q = B().push, mass = (q.mass[m.type] || 1) * (m.es ? 0.5 : 1) * (m.el === 'steel' ? 0.15 : 1);
    m.kx = (m.kx || 0) + Math.cos(ang) * kb * q.drag * mass; m.ky = (m.ky || 0) + Math.sin(ang) * kb * q.drag * mass;
    m.kd = dmg; m.kp = p ? p.id : undefined;
  };
  function slam(G, m, v, k) {
    const q = B().push, p = G.players.find(o => o.id === m.kp), x2 = p && p.tal && P.mark(p, 'steel', 2);
    const dmg = (m.kd || 0) * q.slam * Math.min(1.6, v / 220) * (x2 ? 2 : 1) * k;
    if (!m.boss) m.stunT = Math.max(m.stunT || 0, q.stun * (x2 ? 1.8 : 1));
    S().fx(G, { k: 'slam', x: m.x, y: m.y });
    S().damageMonster(G, m, dmg, { p, src: 'boom', noProc: true, el: 'steel' });
    if (p && p.tal && k === 1) heavy(G, p, m);
  }
  // Полёт отброшенного врага. Вызывает updateMonsters до оглушения
  P.fly = function (G, m, dt) {
    if (!m.kx && !m.ky) return;
    const q = B().push, v = Math.hypot(m.kx, m.ky);
    if (v < 12) { m.kx = m.ky = 0; return; }
    const wx = m.kx * dt, wy = m.ky * dt, r = AB.resolveCollision(G.W, m.x + wx, m.y + wy, m.r);
    const went = ((r[0] - m.x) * wx + (r[1] - m.y) * wy) / Math.hypot(wx, wy);
    m.x = r[0]; m.y = r[1];
    if (went < v * dt * 0.45 && v > q.slamSpeed) { m.kx = m.ky = 0; slam(G, m, v, 1); return; }
    if (v > q.slamSpeed) for (const o of G.monsters) {
      if (o === m || o.dying || o.dead || o.boss || AB.dist2(m.x, m.y, o.x, o.y) > (m.r + o.r) ** 2) continue;
      o.kx = m.kx * 0.6; o.ky = m.ky * 0.6; o.kd = (m.kd || 0) * 0.5; o.kp = m.kp; m.kx *= 0.25; m.ky *= 0.25;
      slam(G, o, v, 0.5); if (!m.dead) slam(G, m, v, 0.5);
      return;
    }
    const f = Math.exp(-q.drag * dt); m.kx *= f; m.ky *= f;
  };

  /* ======================= СТО ДНЕЙ ======================= */
  // Стихия ночи: одинаковая у хоста и гостя, считается из зерна мира
  P.omen = function (G, day) { const O = window.CONFIG.HARDCORE.omen, d = day || G.day; return d < O.from ? null : P.ELS[Math.floor(AB.hash2(d, G.seed % 9973, 41) * 4) % 4]; };
  // Вторая стихия поздних ночей - всегда другая
  P.omen2 = function (G) { const e = P.omen(G); return !e || G.day < window.CONFIG.HARDCORE.omen.second ? null : P.ELS[(P.ELS.indexOf(e) + 1 + Math.floor(AB.hash2(G.day, G.seed % 9973, 43) * 3)) % 4]; };
  P.spawned = function (G, m) {
    const O = window.CONFIG.HARDCORE.omen, e2 = P.omen2(G), e = e2 && rnd() < 0.5 ? e2 : P.omen(G);
    if (!e || m.boss || m.guard || m.sum !== undefined || !G.isNight) return;
    const late = Math.max(0, G.day - O.late), lk = 1 + O.lateHp * late;
    m.hp *= lk; m.maxHp *= lk; m.dmg *= 1 + O.lateDmg * late;
    if (m.es) return;
    if (rnd() > Math.min(O.chance[1], O.chance[0] + O.perNight * (G.day - O.from))) return;
    const E = O.els[e], k = O.hp * (E.hp || 1);
    m.el = e; m.hp *= k; m.maxHp *= k; m.speed *= E.speed || 1; m.xpk *= O.xp;
  };
  P.night = function (G) {
    const e = P.omen(G), O = window.CONFIG.HARDCORE.omen;
    for (const k of [e, P.omen2(G)]) if (k) S().msg(G, O.els[k].night + '! ' + O.els[k].note, -1, B().paths[k].color);
  };
  P.dawn = function (G, prev) {
    const b = B();
    if (prev % b.milestone) return;
    for (const p of G.players) if (p.tal) p.bp += b.milestonePts;
    S().msg(G, 'Рубеж ' + prev + ' ночей! +' + b.milestonePts + ' свободных очка развития (L)', -1, '#8ef5e1');
  };
  P.tick = function (G, dt) {
    const F = B().fusions;
    for (const p of G.players) {
      P.init(p);
      if (!p.ao && P.due(p) >= 0) S().ensureAbOffers(G, p); // старое сохранение или сброс: выбор направления
      if (p.dead) continue;
      P.gain(p, P.manaRegen(p) * dt);
      P.auto(G, p);
      if (p.echo && p.echo.t <= G.clock) { const c = p.echo; p.echo = null; spellStrike(G, p, c.e, c.base); }
      if (P.has(p, 'flamebody') && !(p.flameCd > G.clock)) {
        p.flameCd = G.clock + 0.5; const w = H.weaponDamage(G, p) * F.flamebody.power;
        for (const m of around(G, p, F.flamebody.r)) { S().damageMonster(G, m, w * 0.5, { p, src: 'aura', noProc: true }); if (!m.dead) S().applyBurn(m, w * 0.5, p.id); }
      }
    }
  };
  // Текст таланта для ранга n: числа в {} умножаются на ранг
  P.text = (d, n) => d.desc.replace(/\{([\d.]+)\}/g, (_, v) => '<b>' + Math.round(v * n * 100) / 100 + '</b>');
})(window.AB);
