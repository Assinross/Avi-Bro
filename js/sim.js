// Игровая логика. Выполняется у одиночного игрока и у ХОСТА (гость получает готовое состояние).
(function (AB) {
  const C = () => window.CONFIG;
  const TAU = Math.PI * 2;
  const MON_TYPES = ['wolf', 'ghoul', 'shade', 'brute', 'alpha', 'spider', 'spitter', 'skeleton', 'zombie', 'archer', 'lich', 'giant', 'packlord', 'witch', 'golem', 'bandit', 'robber', 'alien', 'bonewolf', 'crone', 'shroom', 'bear'];
  AB.MON_TYPES = MON_TYPES;
  const ITEM_KEYS = ['wood', 'meat', 'berry', 'carrot', 'pumpkin', 'cooked_meat', 'cooked_carrot', 'cooked_pumpkin', 'plank', 'hide', 'coal', 'seed_carrot', 'seed_pumpkin', 'iron', 'stone', 'coin'];
  AB.ITEM_KEYS = ITEM_KEYS;
  AB.monDef = (t) => C().MONSTERS[t] || C().BOSSES[t];
  AB.isBoss = (t) => !!C().BOSSES[t];
  // Радиус монстра с учётом MONSTER_SIZE / BOSS_SIZE (у хоста и гостя одинаково)
  AB.monRadius = (t) => AB.monDef(t).radius * (AB.isBoss(t) ? (C().BOSS_SIZE || 1) : (C().MONSTER_SIZE || 1));
  // элита лагеря строится из обычного монстра: поправка, чтобы её размер шёл от BOSS_SIZE
  const eliteK = () => (C().BOSS_SIZE || 1) / (C().MONSTER_SIZE || 1);
  const rnd = Math.random;

  const Sim = AB.Sim = {}, H = AB.Hardcore, PA = AB.Paths;

  Sim.create = function (seed, mode, wg) {
    const cfg = C();
    wg = wg || AB.WGEN;
    const W = AB.generateWorld(seed, wg);
    const G = {
      seed, wg, W, mode, clock: 0, day: 1, isNight: false, nightF: 0,
      players: [], monsters: [], projs: [], drops: [], eprojs: [], tele: [], structs: [], mines: [], bots: [],
      fires: W.fires.map((f, i) => ({ id: i, x: f.x, y: f.y, fuel: f.town !== undefined ? cfg.FIRE_FUEL_MAX : cfg.FIRE_FUEL_START, main: f.main, town: f.town, lvl: 1, mod: false, lm: 1 })),
      nextId: 1, spawnT: 2, fxOut: [], treeDirty: new Set(), bushDirty: new Set(),
      over: null, stats: { kills: 0 }, fireLevel: 1, nextBoss: cfg.BOSS_FIRST_NIGHT, bossCount: 0, team: {},
      store: { x: W.fires[0].x + cfg.STORAGE_OFFSET[0], y: W.fires[0].y + cfg.STORAGE_OFFSET[1], logs: 0, planks: cfg.MILL.startPlanks, coal: 0, iron: 0, stone: 0, hides: 0, lvl: 1, up: 0, saws: [], coalCnt: 0, feedT: 0, bmod: null },
      coins: cfg.START_COINS, fireUp: 0, debt: 0, upkeepLast: 0,
      crypto: { price: cfg.EXCHANGE.startPrice, hist: [cfg.EXCHANGE.startPrice], held: 0, t: 0 },
      merchant: null,
      kitchen: { x: W.fires[0].x + cfg.KITCHEN_OFFSET[0], y: W.fires[0].y + cfg.KITCHEN_OFFSET[1], slots: [], queue: [], lvl: 1, up: 0, bmod: null }, fireT: 0,
      wx: { id: 'clear', t: (cfg.WEATHER && cfg.WEATHER.firstClear) || 120 }, bolts: [], boltT: 3,
    };
    AB.WX = Sim.wxDef('clear');
    G.tstock = {}; if (mode !== 'guest') Sim.restockTowns(G);
    if (H.on()) {
      W.lamps = W.decor.filter(d => d.kind === 'torch');
      W.lamps.forEach((d, i) => d.bit = 1 << i);
      W.decor.push({ kind: 'hunt', x: W.camp.x + 113, y: W.camp.y - 42 });
      W.decor.push({ kind: 'pennant', x: W.camp.x + 102, y: W.camp.y + 105 });
      W.decor.push({ kind: 'pennant', x: W.camp.x - 113, y: W.camp.y + 125 });
      G.lit = 0;
    }
    W.G = G; // для столкновений со зданиями
    W.treeBase = W.trees.length; // деревья с id >= treeBase - выросшие побеги (их нет в мире из зерна)
    if (mode !== 'guest') Sim.spawnGuards(G);
    return G;
  };
  // Стража всех локаций - по текущему дню и уровню костра (новый мир и загрузка сохранения)
  Sim.spawnGuards = function (G) {
    G.W.sites.forEach((s) => {
      s.guards.forEach((type, k) => spawnGuard(G, s, type, (k / s.guards.length) * TAU, s.elite ? 0 : 55));
    });
  };

  // Страж локации. Одиночный босс лагеря (s.elite) — крупный, с именем и суммарным здоровьем группы.
  function spawnGuard(G, s, type, a, d) {
    const cfg = C();
    const m = Sim.spawnMonster(G, type, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d + (s.elite ? 40 : 0), true, 0, s.power || 1, Sim.monLevel(G, s.x, s.y, true)); // вся стража — уровня своей локации
    m.home = { x: s.x, y: s.y }; m.site = s.id;
    if (s.elite && type === s.elite.type && !G.monsters.some(q => q !== m && q.site === s.id && q.es)) {
      const E = cfg.ELITE, lv = G.fireLevel || 1, SG = cfg.SITE_GROW;
      const hk = s.elite.hp * (1 + SG.eliteHpPerLevel * (lv - 1));
      m.hp *= hk; m.maxHp *= hk; m.dmg *= s.elite.dmg; m.speed *= E.speed;
      m.es = E.scale + SG.eliteScalePerLevel * (lv - 1); m.r *= m.es * eliteK(); m.en = s.elite.name; m.xpk *= s.elite.n;
    }
    return m;
  }
  // Костёр получил уровень: локации растут — шире поляны, больше стражи, босс лагеря крупнее
  Sim.onFireLevel = function (G) {
    const cfg = C(), SG = cfg.SITE_GROW, lv = G.fireLevel;
    AB.growSites(G.W, lv);
    if (AB.Render && AB.Render.onSitesGrow) AB.Render.onSitesGrow(G.W);
    if (G.mode === 'guest' || !SG) return;
    for (const s of G.W.sites) {
      if (s.opened) continue;
      const alive = G.monsters.filter(m => m.site === s.id && !m.dying);
      if (!alive.length) continue; // локацию уже зачистили — новых стражей не будет
      const boss = alive.find(m => m.es);
      if (boss) {
        const k = (1 + SG.eliteHpPerLevel * (lv - 1)) / (1 + SG.eliteHpPerLevel * (lv - 2));
        boss.hp *= k; boss.maxHp *= k; boss.r = boss.r / boss.es * (boss.es + SG.eliteScalePerLevel); boss.es += SG.eliteScalePerLevel;
        continue;
      }
      const K = cfg.SITE_KINDS[s.kind] || cfg.SITE_KINDS.ruins, pool = K.packs[s.tier].flat();
      for (let i = 0; i < SG.guardsPerLevel; i++) spawnGuard(G, s, pool[Math.floor(rnd() * pool.length)], rnd() * TAU, 70 + rnd() * 40);
    }
    Sim.msg(G, 'Лесные локации разрослись: больше стражи, но и сундуки богаче', -1, '#c8e0a0');
    const R = Sim.fowRadius(G);
    Sim.msg(G, R < Infinity ? `Туман войны отступил! В новых землях монстры ${G.day + (cfg.ZONE_LEVEL || 0) * (lv - 1)}+ уровня` : 'Туман войны рассеялся — открыт весь мир и поселения сторон света!', -1, '#9fd3ff');
  };

  /* ======================= ПОСЕЛЕНИЯ И ТОРГОВЦЫ ======================= */
  // Прилавки обновляются каждый рассвет: вещи своих ячеек и товары поселения
  Sim.restockTowns = function (G) {
    const cfg = C(), TG = cfg.TOWN_GEAR;
    G.tstock = {};
    for (const town of (G.W.towns || [])) for (const tr of town.traders) {
      const def = cfg.TOWNS[town.key].traders.find(q => q.role === tr.role) || {};
      const st = { gear: [], goods: (def.goods || []).slice(), once: {} };
      const pseudo = { tier: TG.rarityTier, pwAdd: TG.powerDay * ((G.day || 1) - 1) };
      if (def.gear) for (let k = 0; k < TG.count; k++) { const it = Sim.makeItem(G, pseudo, def.gear, cfg.TOWNS[town.key].origin || ''); it.price = Math.round(Sim.scrapValue(it) * TG.priceMult); st.gear.push(it); }
      G.tstock[tr.id] = st;
    }
    G.tsDirty = true;
  };
  Sim.traderById = (G, id) => { for (const t of (G.W.towns || [])) for (const tr of t.traders) if (tr.id === id) return tr; return null; };
  function traderBuy(G, p, tid, what) {
    const cfg = C(), tr = Sim.traderById(G, tid), st = G.tstock[tid];
    if (!tr || !st) return;
    if (AB.dist(p.x, p.y, tr.x, tr.y) > cfg.TRADER_RADIUS * 1.6) { Sim.msg(G, 'Подойдите к торговцу', p.id, '#ff9d7a'); return; }
    if (typeof what === 'string' && what[0] === 'g') { // вещь
      const i = st.gear.findIndex(it => it.id === +what.slice(1)); if (i < 0) return;
      const it = st.gear[i];
      if (G.coins < it.price) { Sim.msg(G, `Нужно ${it.price} $ (в казне ${G.coins})`, p.id, '#ff9d7a'); return; }
      G.coins -= it.price; st.gear.splice(i, 1); const bought = Object.assign({}, it); delete bought.price;
      Sim.giveItem(G, p, bought); G.tsDirty = true;
      return;
    }
    const g = cfg.TOWN_GOODS[what]; if (!g || !st.goods.includes(what)) return;
    if (g.once && st.once[p.id + ':' + what]) { Sim.msg(G, 'Уже куплено — приходите завтра', p.id, '#ff9d7a'); return; }
    if (what === 'pickaxe' && p.pick) { Sim.msg(G, 'Кирка уже есть', p.id, '#ff9d7a'); return; }
    if (G.coins < g.price) { Sim.msg(G, `Нужно ${g.price} $ (в казне ${G.coins})`, p.id, '#ff9d7a'); return; }
    G.coins -= g.price;
    if (what === 'bag') p.bagUp = (p.bagUp || 0) + g.n;
    else if (what === 'pickaxe') p.pick = 1;
    else if (what === 'planks') G.store.planks += g.n;
    else if (what === 'iron' || what === 'stone' || what === 'coal') G.store[what] = (G.store[what] || 0) + g.n;
    else if (what === 'xp') Sim.dropItem(G, 'xp', g.n, p.x, p.y + 10, 10, p);
    else p.inv[what] = (p.inv[what] || 0) + g.n;
    if (g.once) st.once[p.id + ':' + what] = 1;
    G.tsDirty = true;
    Sim.fx(G, { k: 'sold', x: tr.x, y: tr.y - 20, n: -g.price });
    Sim.msg(G, `Куплено: ${g.name}${g.n > 1 ? ' ×' + g.n : ''}${['iron', 'stone', 'coal', 'planks'].includes(what) ? ' — на склад' : ''}`, p.id, '#ffd24a');
  }

  /* ======================= ПОГОДА ======================= */
  Sim.wxDef = function (id) {
    const W = C().WEATHER; const t = (W && W.types[id]) || { name: 'Ясно' };
    return Object.assign({ id, fireBurn: 1, hunger: 1, speed: 1, monSpeed: 1, vision: 1, sight: 1 }, t);
  };
  function pickWeather(G) {
    const WC = C().WEATHER, keys = Object.keys(WC.types).filter(k => k !== G.wx.id && !(WC.types[k].dayOnly && (G.isNight || G.nightF > 0.2)));
    let sum = keys.reduce((a, k) => a + WC.types[k].w, 0), x = rnd() * sum;
    for (const k of keys) { x -= WC.types[k].w; if (x <= 0) return k; }
    return 'clear';
  }
  function updateWeather(G, dt) {
    const WC = C().WEATHER;
    if (!WC) return;
    G.wx.t -= dt;
    const cur = Sim.wxDef(G.wx.id);
    if (G.wx.t <= 0 || (cur.dayOnly && G.isNight)) {
      const id = pickWeather(G);
      G.wx = { id, t: WC.changeEvery[0] + rnd() * (WC.changeEvery[1] - WC.changeEvery[0]) };
      const d = Sim.wxDef(id);
      Sim.msg(G, d.desc || `Погода: ${d.name}`, -1, d.color);
    }
    AB.WX = Sim.wxDef(G.wx.id);
    // гроза: молнии бьют рядом с игроками (светлый круг — предупреждение)
    const L = AB.WX.lightning;
    for (let i = G.bolts.length - 1; i >= 0; i--) {
      const b = G.bolts[i];
      b.t += dt;
      if (b.t < b.dur) continue;
      G.bolts.splice(i, 1);
      Sim.fx(G, { k: 'lightning', x: b.x, y: b.y, r: b.r });
      const LL = Sim.wxDef('storm').lightning;
      for (const p of G.players) if (!p.dead && AB.dist2(p.x, p.y, b.x, b.y) < (b.r + 6) ** 2) damagePlayer(G, p, p.mhp * LL.playerFrac, null);
      for (const m of G.monsters.slice()) if (!m.dying && AB.dist2(m.x, m.y, b.x, b.y) < (b.r + m.r) ** 2) damageMonster(G, m, m.maxHp * (m.boss ? LL.bossFrac : LL.monFrac), { src: 'fire', noProc: true, ang: Math.atan2(m.y - b.y, m.x - b.x) });
    }
    if (!L) return;
    G.boltT -= dt;
    if (G.boltT > 0) return;
    G.boltT = L.every[0] + rnd() * (L.every[1] - L.every[0]);
    const alive = G.players.filter(p => !p.dead);
    if (!alive.length) return;
    const p = alive[Math.floor(rnd() * alive.length)];
    const a = rnd() * TAU, d = 40 + rnd() * 260;
    G.bolts.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: L.radius, t: 0, dur: L.windup });
  }

  /* ======================= СНАРЯЖЕНИЕ ======================= */
  // Вещь: { s: ячейка, b: основа, r: редкость 0..3, pw: сила, m: {свойство: значение}, n: имя, id }
  const r2 = (v) => Math.round(v * 100) / 100;
  const nice = (v) => Math.abs(v) >= 3 ? Math.round(v) : Math.abs(v) >= 1 ? Math.round(v * 10) / 10 : r2(v); // красивые числа
  Sim.makeItem = function (G, site, slots, origin) {
    const cfg = C(), GR = cfg.GEAR, tier = site ? site.tier : 0;
    const SL = slots && slots.length ? slots : GR.slots;
    const slot = SL[Math.floor(rnd() * SL.length)];
    const bases = GR.bases[slot], base = bases[Math.floor(rnd() * bases.length)];
    let pw = 1 + (site && site.pwAdd || 0) + GR.powerTier * tier + GR.powerFire * ((G.fireLevel || 1) - 1) + (site && site.elite ? GR.powerElite : 0) + (site && site.hidden ? GR.powerElite : 0);
    pw = Math.round(pw * (0.92 + rnd() * 0.16) * 10) / 10;
    const ws = GR.rarity.map(q => q.w[Math.min(3, tier + (site && (site.elite || site.hidden) ? 1 : 0))]);
    let x = rnd() * ws.reduce((a, b) => a + b, 0), rar = 0;
    while (x > ws[rar] && rar < ws.length - 1) { x -= ws[rar]; rar++; }
    const R = GR.rarity[rar], m = {};
    for (const k in base.base) m[k] = nice(base.base[k] * pw * R.mult);
    const keys = Object.keys(GR.affixes).filter(k => !(k in m));
    for (let i = 0; i < R.mods && keys.length; i++) {
      const k = keys.splice(Math.floor(rnd() * keys.length), 1)[0], A = GR.affixes[k];
      m[k] = nice((A[0] + rnd() * (A[1] - A[0])) * pw * R.mult);
    }
    const org = origin ? ' ' + origin : site && GR.origin[site.kind] ? ' ' + GR.origin[site.kind] : '';
    return { id: G.nextId++, s: slot, b: base.id, r: rar, pw, m, n: base.name + org };
  };
  Sim.itemBase = (it) => (C().GEAR.bases[it.s] || []).find(b => b.id === it.b) || {};
  Sim.itemScore = (it) => { if (!it) return 0; let v = 0; for (const k in it.m) v += it.m[k] * ({ maxHp: 0.25, armor: 2.5, regen: 8, thorns: 0.8 }[k] || 1); return v; };
  Sim.scrapValue = (it) => Math.max(1, Math.round(C().GEAR.scrapCoins * (it.r + 1) * it.pw));
  // Отдать вещь игроку: пустая ячейка — надеть сразу; иначе в сундук героя; нет места — разобрать на монеты
  Sim.giveItem = function (G, p, it) {
    const cfg = C(), GR = cfg.GEAR, R = GR.rarity[it.r];
    p.eq = p.eq || {}; p.wd = p.wd || [];
    Sim.fx(G, { k: 'gear', x: p.x, y: p.y, pid: p.id, s: it.n, c: R.color });
    if (!p.eq[it.s]) { p.eq[it.s] = it; AB.Skills.recalc(p); Sim.msg(G, `Надето: ${it.n} (${R.name.toLowerCase()})`, p.id, R.color); return; }
    if (p.wd.length < GR.wardrobe) { p.wd.push(it); Sim.msg(G, `Найдено: ${it.n} (${R.name.toLowerCase()}) — откройте снаряжение (I)`, p.id, R.color); return; }
    const c = Sim.scrapValue(it); G.coins += c;
    Sim.msg(G, `Сундук героя полон: «${it.n}» разобрана на ${c} $`, p.id, '#ffd24a');
  };
  function gearCommand(G, p, c, x) {
    const GR = C().GEAR;
    p.eq = p.eq || {}; p.wd = p.wd || [];
    if (c === 'equip') { // надеть вещь из сундука героя (надетая уходит на её место)
      const it = p.wd[x | 0]; if (!it) return;
      const old = p.eq[it.s];
      p.eq[it.s] = it; p.wd.splice(x | 0, 1); if (old) p.wd.splice(x | 0, 0, old);
    } else if (c === 'unequip') {
      const slot = GR.slots[x | 0], it = p.eq[slot]; if (!it) return;
      if (p.wd.length >= GR.wardrobe) { Sim.msg(G, 'Сундук героя полон — сначала разберите что-нибудь', p.id, '#ff9d7a'); return; }
      p.eq[slot] = null; p.wd.push(it);
    } else if (c === 'scrap') {
      const it = p.wd[x | 0]; if (!it) return;
      p.wd.splice(x | 0, 1); const v = Sim.scrapValue(it); G.coins += v;
      Sim.msg(G, `Разобрано: ${it.n} → +${v} $`, p.id, '#ffd24a');
    }
    AB.Skills.recalc(p);
  }

  Sim.addPlayer = function (G, id, name, prof) {
    const cfg = C();
    prof = cfg.PROFESSIONS[prof] ? prof : 'hunter';
    const pd = cfg.PROFESSIONS[prof];
    const p = {
      id, name, prof, x: G.W.camp.x + (id ? 28 : -28), y: G.W.camp.y + 100, a: 0,
      hp: cfg.PLAYER_MAX_HP, mhp: cfg.PLAYER_MAX_HP, food: cfg.PLAYER_MAX_FOOD, dead: false, rs: 0,
      inv: {}, ab: [], abT: {}, xp: 0, xl: 1, aq: 0, ao: null, sh: 0,
      atkCd: 0, chopCd: 0, feedCd: 0, sw: 0, sk: 'axe', sa: 0, tp: 0, hurt: 0,
      level: 1, queue: [], offers: null, skills: [], rr: 0, st: {}, swl: 0, wl: {}, axe: 1,
      adrenT: 0, mineT: 0, meteorT: 0, lightT: 0, auraT: 0, droneCd: [], repT: 0,
      pick: 0, pickCd: 0, ap: !!cfg.AUTO_PICKUP, eq: {}, wd: [],
    };
    ITEM_KEYS.forEach(k => p.inv[k] = cfg.START_ITEMS[k] || 0);
    // начальное оружие профессии — уже полученный боевой навык 1-го уровня
    const start = cfg.ABILITIES.find(d => d.start && d.prof === prof);
    if (start) p.ab.push({ id: start.id, lv: 1 });
    if (H.on()) PA.init(p);
    AB.Skills.recalc(p);
    p.hp = p.mhp; p.swl = p.st.secondWind;
    G.players.push(p);
    return p;
  };

  Sim.fx = function (G, ev) { G.fxOut.push(ev); if (AB.FX) AB.FX.play(ev); };
  Sim.msg = function (G, text, pid, color) { Sim.fx(G, { k: 'msg', s: text, p: pid === undefined ? -1 : pid, c: color || '#ffe7a8' }); };

  // Рост монстров с номером ночи
  Sim.hpMult = (d) => { const c = C(), n = d - 1; return 1 + c.MONSTER_HP_GROWTH * n + c.MONSTER_HP_GROWTH_SQ * n * n; };
  Sim.dmgMult = (d) => { const c = C(), n = d - 1; return 1 + c.MONSTER_DMG_GROWTH * n + c.MONSTER_DMG_GROWTH_SQ * n * n; };

  // Глубина леса 0..1 (0 — у границы территории, 1 — у края карты)
  Sim.territory = (G) => { const T = C().TERRITORY_RADIUS; return T[Math.min(T.length - 1, (G.fireLevel || 1) - 1)]; };
  // Туман войны: радиус открытой земли вокруг лагеря (Infinity — открыт весь мир)
  Sim.fowRadius = (G) => { const R = C().FOW_RADIUS || []; const i = (G.fireLevel || 1) - 1; return i < R.length ? R[i] : Infinity; };
  // Зона 1..5: в каком кольце тумана войны стоит точка
  Sim.zoneAt = function (G, x, y) {
    const R = C().FOW_RADIUS || [], d = AB.dist(x, y, G.W.camp.x, G.W.camp.y);
    let z = 1; for (const r of R) if (d > r) z++;
    return z;
  };
  // Уровень монстра: ночь + надбавка зоны. Стража сундуков растёт с ночами медленнее.
  Sim.monLevel = function (G, x, y, guard) {
    const cfg = C(), nightPart = guard ? 1 + (G.day - 1) * (cfg.GUARD_NIGHT_LEVEL || 0.5) : G.day;
    return Math.max(1, Math.round(nightPart + (cfg.ZONE_LEVEL || 0) * (Sim.zoneAt(G, x, y) - 1)));
  };
  Sim.depth = function (G, x, y) {
    const W = G.W, d = AB.dist(x, y, W.camp.x, W.camp.y), t = Sim.territory(G);
    const core = (W.core || W.N) * W.T / 2; // 1 — край лесного ядра; дальше, в землях сторон света, ещё глубже
    return AB.clamp((d - t) / (core - t), 0, C().DEPTH_MAX || 1);
  };
  Sim.spawnMonster = function (G, type, x, y, guard, depth, power, lv) {
    const cfg = C(), def = AB.monDef(type);
    power = power || 1;
    // сила по уровню: монстр N-го уровня как монстр N-й ночи (уровень = ночь + надбавка зоны тумана войны)
    lv = lv || Sim.monLevel(G, x, y, guard);
    const hm = Sim.hpMult(lv) * power, dm = Sim.dmgMult(lv) * Math.sqrt(power);
    const m = {
      id: G.nextId++, type, x, y, a: rnd() * TAU, hp: def.hp * hm, maxHp: def.hp * hm,
      dmg: def.damage * dm, speed: def.speed * cfg.MOVE_SPEED_MULT * cfg.MONSTER_SPEED_MULT * (0.92 + rnd() * 0.16), r: AB.monRadius(type),
      hd: rnd() * TAU, cs: 0, phase: rnd() * TAU, sp: null, spCd: 1 + rnd() * 2, chaseT: 0, pause: 0, lostT: 0,
      st: 'idle', guard: !!guard, hunter: false, home: { x, y }, atkCd: 0, hurt: 0,
      wT: rnd() * 3, wx: x, wy: y, stuck: 0, side: rnd() < 0.5 ? 1 : -1, vx: 0, vy: 0,
      dying: 0, mark: 0, burn: null, slowT: 0, slowPct: 0, bladeT: 0, shotCd: 1 + rnd(), act: null, obT: {},
      xpk: (guard ? cfg.GUARD_XP_MULT : 1) * Math.max(1, Math.sqrt(power)), pw: power, lv,
    };
    if (AB.isBoss(type)) { m.boss = true; m.hunter = true; m.contact = def.contact * dm; m.st = 'chase'; if (H.on()) { const B = cfg.HARDCORE.boss; m.hp *= B.hp[type]; m.maxHp *= B.hp[type]; m.speed *= B.speed; } }
    if (AB.Survival.on(G)) AB.Survival.affixSpawn(G, m); // Выживание: случайные аффиксы элиты
    G.monsters.push(m);
    return m;
  };

  // ---------- Время суток ----------
  Sim.timeInfo = function (clock) {
    const cfg = C();
    const cyc = cfg.DAY_LENGTH + cfg.NIGHT_LENGTH;
    const day = Math.floor(clock / cyc) + 1;
    const ph = clock % cyc;
    const isNight = ph >= cfg.DAY_LENGTH;
    let nightF = 0;
    if (!isNight) {
      if (ph > cfg.DAY_LENGTH - cfg.DUSK_LENGTH) nightF = AB.smooth((ph - (cfg.DAY_LENGTH - cfg.DUSK_LENGTH)) / cfg.DUSK_LENGTH);
    } else {
      const nt = ph - cfg.DAY_LENGTH;
      nightF = nt > cfg.NIGHT_LENGTH - cfg.DAWN_LENGTH ? 1 - AB.smooth((nt - (cfg.NIGHT_LENGTH - cfg.DAWN_LENGTH)) / cfg.DAWN_LENGTH) : 1;
    }
    const phaseLeft = isNight ? cyc - ph : cfg.DAY_LENGTH - ph;
    const phaseFrac = isNight ? (ph - cfg.DAY_LENGTH) / cfg.NIGHT_LENGTH : ph / cfg.DAY_LENGTH;
    return { day, isNight, nightF, phaseLeft, phaseFrac };
  };

  AB.visionRadius = function (w, h, nightF) {
    const cfg = C();
    const cover = AB.lerp(cfg.FOG_DAY_COVER, cfg.FOG_NIGHT_COVER, nightF);
    return Math.sqrt(((1 - cover) * w * h) / Math.PI);
  };

  AB.playerSpeed = function (p) {
    const cfg = C();
    const s = (p.st && p.st.speed) || 0;
    const slow = p.slowT > 0 ? 1 - (p.slowPct || 0) / 100 : 1;
    return cfg.PLAYER_SPEED * (H.on() ? cfg.HARDCORE.speed : 1) * cfg.MOVE_SPEED_MULT * Math.max(0.4, 1 + s / 100) * slow * (AB.WX ? AB.WX.speed : 1) * (p.run ? (cfg.RUN_SPEED_MULT || 1) : 1);
  };
  AB.movePlayer = function (W, p, dx, dy, dt) {
    if (p.dead) return;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) { p.moving = false; return; }
    const sp = AB.playerSpeed(p);
    const r = AB.resolveCollision(W, p.x + (dx / len) * sp * dt, p.y + (dy / len) * sp * dt, C().PLAYER_RADIUS);
    // туман войны: дальше открытой земли не пройти
    const G = W.G, R = G ? Sim.fowRadius(G) : Infinity;
    if (R < Infinity) {
      const cx = W.camp.x, cy = W.camp.y, ex = r[0] - cx, ey = r[1] - cy, d = Math.hypot(ex, ey), lim = R - C().PLAYER_RADIUS;
      if (d > lim) { r[0] = cx + ex / d * lim; r[1] = cy + ey / d * lim; p.fowHit = G.clock; }
    }
    p.x = r[0]; p.y = r[1]; p.moving = true;
  };

  // Позиции дронов и клинков (одинаково считаются у хоста и гостя)
  AB.dronePos = function (p, i, n, clock) {
    const a = clock * 1.6 + (i / n) * TAU, o = C().DRONE.orbit;
    return { x: p.x + Math.cos(a) * o, y: p.y - 22 + Math.sin(a) * o * 0.6 };
  };
  AB.bladePos = function (p, i, n, clock) {
    const b = C().BLADE, a = clock * b.speed + (i / n) * TAU;
    return { x: p.x + Math.cos(a) * b.radius, y: p.y - 4 + Math.sin(a) * b.radius, a };
  };

  // ---------- Основное обновление ----------
  Sim.update = function (G, dt) {
    if (G.over) return;
    const cfg = C();
    const prevNight = G.isNight, prevDay = G.day;
    G.clock += dt;
    const ti = Sim.timeInfo(G.clock);
    G.day = ti.day; G.isNight = ti.isNight; G.nightF = ti.nightF;
    G.team = AB.Skills.team(G);
    if (ti.isNight && !prevNight) onNight(G);
    if (!ti.isNight && prevNight) {
      if (prevDay >= cfg.NIGHTS_TO_WIN && !H.on()) { G.over = 'win'; Sim.fx(G, { k: 'over', s: 'win' }); return; }
      onDawn(G, prevDay);
      dailyEconomy(G);
      if (H.on() && prevDay >= cfg.NIGHTS_TO_WIN && !G.won) { G.won = 1; G.over = 'win'; Sim.fx(G, { k: 'over', s: 'win' }); return; } // победа, но забег можно продолжить
    }
    updateWeather(G, dt);
    updatePlayers(G, dt);
    if (H.on()) PA.tick(G, dt);
    if (H.on() && G.isNight) H.lamps(G);
    updateStructs(G, dt);
    updateMonsters(G, dt);
    updateDeer(G, dt);
    updateTele(G, dt); if (H.on()) H.zones(G, dt);
    updateProjectiles(G, dt);
    updateEnemyShots(G, dt);
    updateDrops(G, dt);
    updateWorld(G, dt);
    spawnLogic(G, dt);
    updateEconomy(G, dt);
    if (G.players.length && G.players.every(p => p.dead)) { G.over = 'lose'; Sim.fx(G, { k: 'over', s: 'lose' }); }
  };

  function onNight(G) {
    const cfg = C();
    if (G.merchant) { G.merchant = null; G.players.forEach(p => p.mo = []); Sim.msg(G, 'Торговец ушёл до следующего визита', -1, '#c8b890'); }
    if (H.on()) {
      G.lit = 0; G.waveEnd = 0;
      Sim.msg(G, 'Ночь ' + G.day + '. Подойди к голубому фонарю за лечением!', -1, '#9fdcff');
      PA.night(G);
    } else Sim.msg(G, `Ночь ${G.day}. Держитесь у костра!`, -1, '#9fb8ff');
    Sim.fx(G, { k: 'snd', s: 'night' });
    G.monsters.forEach(m => { if (!m.guard) m.hunter = true; });
    G.players.forEach(p => { p.swl = p.st.secondWind || 0; });
    if (G.day >= G.nextBoss) {
      if (G.monsters.some(m => m.boss)) G.nextBoss = G.day + 1;
      else { spawnBoss(G); G.nextBoss = G.day + cfg.BOSS_EVERY_MIN + Math.floor(rnd() * (cfg.BOSS_EVERY_MAX - cfg.BOSS_EVERY_MIN + 1)); }
    }
  }

  function onDawn(G, prevDay) {
    const cfg = C();
    G.saveReq = true; // автосохранение на рассвете (делает main.js)
    if ((prevDay + 1) % cfg.MERCHANT.every === 0) {
      const f = G.fires.find(q => q.main);
      G.merchant = { x: f.x + cfg.MERCHANT.offset[0], y: f.y + cfg.MERCHANT.offset[1] };
      for (const p of G.players) p.mgBought = {};
      for (const p of G.players) p.mo = (!cfg.MERCHANT.onlyHunter || p.st.shopBuild > 0) ? merchantOffers(G, p) : [];
      Sim.msg(G, 'К лагерю пришёл торговец! Он уйдёт с наступлением ночи', -1, '#ffd24a');
    }
    Sim.msg(G, `Рассвет! Пережито ночей: ${prevDay}` + (prevDay > cfg.NIGHTS_TO_WIN ? '' : ` из ${cfg.NIGHTS_TO_WIN}`), -1, '#ffd98a');
    if (G.W.towns && G.W.towns.length) Sim.restockTowns(G);
    G.monsters.forEach(m => { if (!m.boss) m.hunter = false; if (m.type === 'shade') m.dying = 1.2; });
    if (AB.Survival.on(G)) AB.Survival.dawn(G); // Выживание: непобеждённый босс уходит, бросок обвала биржи
    if (H.on()) PA.dawn(G, prevDay);
    // все живые монстры дорастают до новой ночи
    if (cfg.MONSTER_DAWN_LEVEL) {
      let up = 0;
      for (const m of G.monsters) {
        if (m.dying > 0 || !m.lv) continue;
        let to = m.lv + cfg.MONSTER_DAWN_LEVEL;
        if (m.guard && m.home) to = Math.max(m.lv, Sim.monLevel(G, m.home.x, m.home.y, true)); // стража — по своей локации
        if (to <= m.lv) continue;
        const kh = Sim.hpMult(to) / Sim.hpMult(m.lv), kd = Sim.dmgMult(to) / Sim.dmgMult(m.lv);
        m.hp *= kh; m.maxHp *= kh; m.dmg *= kd; if (m.contact) m.contact *= kd;
        m.lv = to; up++;
      }
      if (up) Sim.msg(G, 'Монстры окрепли: +1 уровень всем, кто пережил ночь', -1, '#ff9d7a');
    }
    for (const p of G.players) {
      p.level++;
      p.queue.push(p.level % cfg.SUPER_EVERY === 0 ? 's' : 'n');
      if (p.st.harvest > 0) {
        const room = Math.max(0, cfg.MILL.queueMax - G.store.logs);
        const add = Math.min(room, Math.round(p.st.harvest));
        if (add > 0) { G.store.logs += add; Sim.msg(G, `Собиратель: +${add} бревен на лесопилку`, p.id, '#c8f0a0'); }
      }
      AB.Skills.ensureOffers(G, p);
      Sim.fx(G, { k: 'lvl', x: p.x, y: p.y, pid: p.id, n: p.level, sup: p.level % cfg.SUPER_EVERY === 0 ? 1 : 0 });
    }
  }

  function merchantOffers(G, p) {
    const cfg = C(), M = cfg.MERCHANT;
    const out = [];
    for (let i = 0; i < M.offers; i++) {
      const o = AB.Skills.makeOffers(G, p, 'n')[0];
      if (o && !out.some(q => q.id === o.id)) out.push({ id: o.id, tier: o.tier, price: M.prices[o.tier - 1], sold: 0 });
    }
    return out;
  }
  Sim.upgradePrice = (tier) => C().MERCHANT.upgradePrices[tier] || null;

  function spawnBoss(G) {
    const cfg = C();
    const alive = G.players.filter(p => !p.dead);
    if (!alive.length) return;
    const type = cfg.BOSS_ORDER[G.bossCount % cfg.BOSS_ORDER.length];
    const p = alive[Math.floor(rnd() * alive.length)];
    for (let t = 0; t < 40; t++) {
      const a = rnd() * TAU, d = 420 + rnd() * 150;
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (x < 200 || y < 200 || x > G.W.size - 200 || y > G.W.size - 200) continue;
      if (!AB.freeSpot(G.W, x, y, 30) && t < 35) continue;
      if (AB.dist(x, y, G.W.camp.x, G.W.camp.y) > Sim.fowRadius(G) - 60 && t < 38) continue;
      const m = Sim.spawnMonster(G, type, x, y, false, 0, 1, G.day); // босс — по номеру ночи
      const k = (Sim.activeCount(G) > 1 ? cfg.BOSS_COOP_HP : 1) * (AB.Survival.on(G) ? AB.Survival.bossHpK(G.day) : 1); // Выживание: босс первых ночей слабее
      m.hp *= k; m.maxHp *= k;
      G.bossCount++;
      Sim.msg(G, `Приближается босс: ${cfg.BOSSES[type].name}! Уходите из красных зон!`, -1, '#ff6a5a');
      Sim.fx(G, { k: 'snd', s: 'boss' });
      return;
    }
  }

  function nearestPlayer(G, x, y) {
    let best = null, bd = Infinity;
    for (const p of G.players) { if (p.dead || p.left) continue; const d = AB.dist2(x, y, p.x, p.y); if (d < bd) { bd = d; best = p; } }
    return best ? { p: best, d: Math.sqrt(bd) } : null;
  }
  // игроков на связи (ушедший гость не считается)
  Sim.activeCount = (G) => G.players.filter(p => !p.left).length;

  function giveItem(G, p, k, n) {
    if (k === 'coin') { G.coins += n; return true; }
    if (k === 'xp') { Sim.gainXp(G, p, n); return true; }
    if (Sim.bagItem(k) && Sim.bagUsed(p) + n > Sim.bagCap(p)) return false;
    p.inv[k] = (p.inv[k] || 0) + n;
    return true;
  }
  // Порядок ячеек рюкзака на панели; для замены выпадает крайний правый предмет другого вида
  Sim.BAG_ORDER = ['wood', 'hide', 'coal', 'iron', 'stone'];
  Sim.bagRightmost = (p, not) => Sim.BAG_ORDER.slice().reverse().find(k => k !== not && (p.inv[k] || 0) > 0) || null;
  // Рюкзак: дерево и еда занимают место
  Sim.bagItem = (k) => k === 'wood' || k === 'hide' || k === 'coal' || k === 'iron' || k === 'stone';
  Sim.bagUsed = (p) => { let n = 0; for (const k in p.inv) if (Sim.bagItem(k)) n += p.inv[k] || 0; return n; };
  Sim.bagCap = (p) => C().BACKPACK_START + ((p.st && p.st.bag) || 0) + (p.bagUp || 0);
  // Доски: из рюкзака + с лесопилки
  Sim.woodOf = (G, p) => ((p && p.inv.plank) || 0) + ((G.store && G.store.planks) || 0);
  Sim.spendWood = function (G, p, n) {
    const a = Math.min(p.inv.plank || 0, n);
    p.inv.plank -= a; G.store.planks = Math.max(0, G.store.planks - (n - a));
  };
  // Железо: из рюкзака + со склада
  Sim.ironOf = (G, p) => ((p && p.inv.iron) || 0) + ((G.store && G.store.iron) || 0);
  Sim.spendIron = function (G, p, n) {
    const a = Math.min(p.inv.iron || 0, n);
    p.inv.iron -= a; G.store.iron = Math.max(0, G.store.iron - (n - a));
  };
  // Железо для улучшения грани здания key до уровня lvl
  Sim.ironFor = function (key, lvl) {
    const U = C().IRON_UPGRADE; if (!U || U[key] === undefined) return 0;
    return Math.max(0, lvl - U[key] + 1) * (U.perLevel || 1);
  };
  // Камень: из рюкзака + со склада
  Sim.stoneOf = (G, p) => ((p && p.inv.stone) || 0) + ((G.store && G.store.stone) || 0);
  Sim.spendStone = function (G, p, n) {
    const a = Math.min(p.inv.stone || 0, n);
    p.inv.stone -= a; G.store.stone = Math.max(0, G.store.stone - (n - a));
  };
  Sim.stoneFor = function (key, lvl) {
    const U = C().STONE_UPGRADE; if (!U || U[key] === undefined) return 0;
    return Math.max(0, lvl - U[key] + 1) * (U.perLevel || 1);
  };
  // Отдать в костёр все бревна из рюкзака разом (правый клик по костру)
  function dumpFire(G, p, ref) {
    const cfg = C();
    const id = typeof ref === 'string' && ref[0] === 'f' ? +ref.slice(1) : -1;
    const f = G.fires.find(q => q.id === id);
    if (!f || p.dead) return;
    if (AB.dist(p.x, p.y, f.x, f.y) > (cfg.FIRE_DUMP_RANGE || 110) + 30) { Sim.msg(G, 'Подойдите к костру', p.id, '#ff9d7a'); return; }
    const have = p.inv.wood || 0;
    if (!have) { Sim.msg(G, 'В рюкзаке нет бревен', p.id, '#ffb36b'); return; }
    let n = 0; const lv0 = G.fireLevel;
    while (n < have && Sim.feedFire(G, f, cfg.FUEL_VALUES.wood)) n++;
    if (!n) { Sim.msg(G, 'Костёр полон', p.id, '#ffb36b'); return; }
    p.inv.wood -= n;
    for (let i = 0; i < Math.min(4, n); i++) Sim.fx(G, { k: 'feed', x: f.x + (rnd() - 0.5) * 16, y: f.y });
    const cap = Sim.fireCap(G, f);
    Sim.msg(G, `В костёр: бревна ×${n} · шкала ${Math.floor(f.fuel)}/${cap}${G.fireLevel > lv0 ? '' : f.main && G.fireLevel < Sim.fireMaxLevel() ? ` (до ур. ${G.fireLevel + 1}: ещё ${Math.ceil(cap - f.fuel)})` : ''}`, p.id, '#ffc46b');
  }
  // Кладовая: правый клик по лесопилке со шкурами в рюкзаке — сдать все шкуры на склад (лавка продаёт их сама)
  function dumpHide(G, p) {
    const cfg = C(), S = G.store;
    if (!S || p.dead) return;
    if (AB.dist(p.x, p.y, S.x, S.y) > (cfg.MILL.radius || 55) + 30) { Sim.msg(G, 'Подойдите к лесопилке', p.id, '#ff9d7a'); return; }
    const have = p.inv.hide || 0;
    if (!have) { Sim.msg(G, 'В рюкзаке нет шкур', p.id, '#ffb36b'); return; }
    S.hides = (S.hides || 0) + have;
    p.inv.hide = 0;
    Sim.fx(G, { k: 'rustle', x: S.x, y: S.y });
    Sim.msg(G, `В кладовую: шкуры ×${have} (всего ${S.hides})`, p.id, '#ffd24a');
  }
  // Кирка: мастерская максимального уровня
  function craftPick(G, p) {
    const cfg = C(), PC = cfg.PICKAXE_CRAFT;
    if (p.pick) { Sim.msg(G, 'Кирка уже есть', p.id); return; }
    const ws = G.structs.find(s => s.kind === 'workshop' && AB.dist2(p.x, p.y, s.x, s.y) < 90 * 90);
    if (!ws) { Sim.msg(G, 'Кирку делают в мастерской инженера', p.id, '#ff9d7a'); return; }
    if (Sim.bl(ws) < PC.workshopLevel) { Sim.msg(G, `Кирка: нужна мастерская ур. ${PC.workshopLevel}`, p.id, '#ff9d7a'); return; }
    if (G.coins < PC.coins || Sim.woodOf(G, p) < PC.planks || Sim.ironOf(G, p) < PC.iron) { Sim.msg(G, `Кирка: нужно ${PC.coins} $, ${PC.planks} досок и ${PC.iron} железа`, p.id, '#ff9d7a'); return; }
    G.coins -= PC.coins; Sim.spendWood(G, p, PC.planks); Sim.spendIron(G, p, PC.iron);
    p.pick = 1;
    Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: 'Кирка! Добывайте камень и железо в глубине леса', t: 3 });
  }
  // Шкала костра: сумма ступеней до текущего уровня
  Sim.fireCap = (G, f) => {
    const cfg = C();
    if (!f.main) return cfg.FIRE_FUEL_MAX;
    let s2 = 0; for (let i = 0; i < G.fireLevel; i++) s2 += cfg.FIRE_LEVEL_STEPS[i] || 0;
    return s2;
  };
  Sim.fireMaxLevel = () => C().FIRE_LEVEL_STEPS.length;
  // Подбросить единицу топлива; возвращает false, если костёр полон
  // Топливо пойдёт в дело: главный костёр ещё растёт по уровням (излишек поднимает уровень) или влезает в шкалу без остатка
  Sim.fuelFits = (G, f, val) => (f.main && G.fireLevel < Sim.fireMaxLevel()) || f.fuel + val <= Sim.fireCap(G, f);
  Sim.feedFire = function (G, f, val) {
    const cfg = C();
    let cap = Sim.fireCap(G, f);
    if (f.fuel >= cap && !(f.main && G.fireLevel < Sim.fireMaxLevel())) return false;
    f.fuel += val;
    while (f.main && f.fuel >= cap && G.fireLevel < Sim.fireMaxLevel()) {
      G.fireLevel++;
      cap = Sim.fireCap(G, f);
      Sim.msg(G, `Костёр ур. ${G.fireLevel}! Шкала выросла до ${cap}. Территория шире, умения «${cfg.TIER_NAMES[Math.min(3, G.fireLevel - 1)]}»`, -1, cfg.TIER_COLORS[Math.min(3, G.fireLevel - 1)]);
      Sim.fx(G, { k: 'fireup', x: f.x, y: f.y });
      Sim.onFireLevel(G);
    }
    f.fuel = Math.min(cap, f.fuel);
    f.cap = cap;
    return true;
  };
  // Цена улучшения топора до уровня lv+1 (скидка «Кузни»)
  Sim.axeCost = (G, lv) => { const A = C().AXE_UPGRADE; return { coins: Math.round((A.coins[lv] || 0) * (G && Sim.anyStructMod(G, 'workshop', 'forge') ? 0.7 : 1)), planks: A.planks[lv] || 0, iron: (A.iron || [])[lv] || 0 }; };
  Sim.axeHits = (lv) => { const H = C().AXE_HITS; return H[Math.max(0, Math.min(H.length, lv || 1) - 1)]; };
  Sim.axeMax = () => C().AXE_HITS.length;
  Sim.axeDmg = (p, G) => C().TREE_HP / Sim.axeHits(p.axe) * (G && Sim.anyStructMod(G, 'workshop', 'axes') ? 1.3 : 1);
  Sim.saplingTime = () => C().SAPLING_GROW_DAYS * (C().DAY_LENGTH + C().NIGHT_LENGTH);
  Sim.millLines = (S) => C().MILL.linesPerLevel * (S.lvl || 1);
  Sim.millCap = () => Infinity;
  // Модификация здания и проверки
  // модификации копятся списком; старые сохранения хранят одну строкой
  Sim.hasMod = (o, id) => !!o && !!o.bmod && (Array.isArray(o.bmod) ? o.bmod.includes(id) : o.bmod === id);
  Sim.anyStructMod = (G, kind, id) => G.structs.some(s => s.kind === kind && Sim.hasMod(s, id));

  // Опыт, монеты и еда не падают на землю, а сразу у добытчика p (нет его - у ближайшего живого игрока).
  // Остальное (дерево, шкуры, руда...) - на землю, как раньше; и еда тоже, если живых игроков нет
  Sim.dropItem = function (G, k, n, x, y, spread, p) {
    if (k === 'xp' || k === 'coin' || C().FOOD[k]) {
      const to = p && !p.dead && !p.left ? p : (nearestPlayer(G, x, y) || {}).p;
      if (to && giveItem(G, to, k, n)) { Sim.fx(G, { k: 'pick', x: to.x, y: to.y - 20, it: k, pid: to.id }); return; }
    }
    if (k === 'xp') return dropXp(G, n, x, y, spread);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, s = (spread || 18) * (0.4 + rnd());
      G.drops.push({ id: G.nextId++, k, x: x + Math.cos(a) * s, y: y + Math.sin(a) * s, t: 0, age: 0 });
    }
  };

  // Шарики опыта: крупные по 5, мелкие по 1
  function dropXp(G, n, x, y, spread) {
    n = Math.round(n);
    while (n > 0) {
      const v = n >= 10 ? 5 : 1; n -= v;
      const a = rnd() * TAU, s = (spread || 18) * (0.4 + rnd());
      G.drops.push({ id: G.nextId++, k: 'xp', v, x: x + Math.cos(a) * s, y: y + Math.sin(a) * s, t: 0, age: 0 });
    }
  }
  // Опыт: шкала уровня опыта, при заполнении — выбор боевого навыка
  Sim.xpNeed = (l) => { const X = C().XP_NEED, n = (l || 1) - 1; return Math.round(Math.min(X.cap || Infinity, X.base + X.lin * n + X.sq * n * n)); };
  Sim.gainXp = function (G, p, v, noShare) {
    p.xp = (p.xp || 0) + v;
    if (!noShare && Sim.activeCount(G) > 1) for (const o of G.players) if (o !== p && !o.left) Sim.gainXp(G, o, v * C().XP_SHARE, true);
    while (p.xp >= Sim.xpNeed(p.xl)) {
      p.xp -= Sim.xpNeed(p.xl); p.xl++;
      if (H.on() && C().HARDCORE.ranks.includes(p.xl)) Sim.msg(G, C().HARDCORE.moves[p.prof].name + ': растут урон и дальность!', p.id, '#8ef5e1');
      if (Sim.abCanGrow(p)) { p.aq++; Sim.fx(G, { k: 'xplvl', x: p.x, y: p.y, pid: p.id, n: p.xl, m: Sim.abMaxed(p) ? 1 : 0 }); }
    }
    Sim.ensureAbOffers(G, p);
  };

  /* ======================= УРОН ======================= */
  function markMult(G, m, src) {
    if (!(m.mark > 0)) return 1;
    const cfg = C(), T = G.team;
    let b = cfg.MARK_BONUS + (T.markBonus || 0) + (T.syn_thermal || 0);
    if (src === 'turret' || src === 'cannon' || src === 'mine') b += T.syn_bait || 0;
    if (src === 'drone' || src === 'laser' || src === 'scope') b += T.syn_scope || 0;
    return 1 + b / 100;
  }

  // opts: { p — игрок-источник, src — вид урона, ang — направление, crit, noProc }
  function damageMonster(G, m, dmg, o) {
    if (m.dying || m.dead) return;
    const cfg = C();
    o = o || {};
    dmg *= markMult(G, m, o.mk || o.src) * (cfg.PLAYER_DAMAGE_MULT || 1);
    // промах по движущейся цели: смещающийся монстр может уйти от удара/снаряда
    if (H.on()) { if (m.rec > 0 && o.p) { dmg *= cfg.HARDCORE.counter; o.crit = true; } dmg *= PA.mult(G, m, o); }
    if (!H.on() && !o.noProc && o.p && (o.src === 'weapon' || o.src === 'meteor' || o.src === 'turret' || o.src === 'cannon' || o.src === 'drone')) {
      const MM = cfg.MISS_MOVE, sp = Math.hypot(m.vx || 0, m.vy || 0);
      if (sp > MM.from && rnd() * 100 < Math.min(MM.cap, (sp - MM.from) / MM.div * 100)) { Sim.fx(G, { k: 'miss', x: m.x, y: m.y - m.r }); return; }
    }
    if (AB.Survival.on(G)) dmg = AB.Survival.monsterDamageIn(G, m, dmg); // Выживание: броня и щит элит
    m.hp -= dmg; m.hurt = 0.12;
    if (!m.hunter && m.st !== 'return') m.st = 'chase';
    const p = o.p;
    const st = p ? p.st : null;
    const ang = o.ang !== undefined ? o.ang : (p ? Math.atan2(m.y - p.y, m.x - p.x) : 0);
    let kb = (o.src === 'weapon' ? 7 : 2) + (st && o.src === 'weapon' ? st.knock : 0) + (o.kb || 0);
    if (H.on() && !m.boss && kb >= cfg.HARDCORE.build.push.min) { PA.push(m, ang, kb, dmg, p); kb = 0; } // сильный толчок - полёт по инерции
    if (m.boss) kb *= 0.1; else if (m.type === 'brute') kb *= 0.35;
    if (kb > 0.5) { const r = AB.resolveCollision(G.W, m.x + Math.cos(ang) * kb, m.y + Math.sin(ang) * kb, m.r); m.x = r[0]; m.y = r[1]; }
    Sim.fx(G, { k: 'hit', x: m.x, y: m.y, n: Math.round(dmg), t: m.type, c: o.crit ? 1 : 0, s: o.src });
    if (p && o.src === 'weapon' && !o.noProc) {
      if (st.mark > 0) { m.mark = cfg.MARK_TIME; }
      if (st.lifesteal > 0 && !p.dead) p.hp = Math.min(p.mhp, p.hp + dmg * st.lifesteal / 100);
      if (st.elem > 0) applyBurn(m, st.elem * (1 + dmgPctOf(G, p) / 100), p.id);
      if (st.slow > 0) { m.slowT = cfg.SLOW_TIME; m.slowPct = Math.min(70, Math.max(m.slowPct || 0, st.slow)); }
      if (st.explode > 0 && rnd() * 100 < st.explode) explode(G, m.x, m.y, cfg.EXPLODE_RADIUS, dmg * cfg.EXPLODE_DMG, p, m);
      if (st.chain > 0 && rnd() * 100 < st.chain) chain(G, m, dmg * cfg.CHAIN_DMG, p);
    }
    if (H.on() && p) { PA.onHit(G, m, dmg, o); if (m.dead) return; } // цепочка эффектов могла добить цель
    if (m.hp <= 0) killMonster(G, m, p);
  }
  Sim.damageMonster = damageMonster;
  Sim.damagePlayer = damagePlayer; // нужен хуку замаха в js/survival.js (function declaration поднимается)
  // Поджог/яд: не затирает более сильный, только обновляет время
  function applyBurn(m, dps, pid) {
    const T = C().BURN_TIME;
    if (!m.burn || !(m.burn.t > 0) || (m.burn.dps || 0) <= dps) m.burn = { dps, t: T, p: pid, tick: m.burn && m.burn.tick > 0 ? m.burn.tick : 0.5 };
    else m.burn.t = T;
  }
  Sim.applyBurn = applyBurn;

  function explode(G, x, y, r, dmg, p, skip, src) {
    Sim.fx(G, { k: 'boom', x, y, r });
    for (const o of G.monsters.slice()) {
      if (o === skip || o.dying) continue;
      if (AB.dist2(x, y, o.x, o.y) < (r + o.r) * (r + o.r)) damageMonster(G, o, dmg, { p, src: src || 'boom', noProc: true, ang: Math.atan2(o.y - y, o.x - x) });
    }
  }
  function chain(G, m, dmg, p) {
    const cfg = C();
    const pts = [[m.x, m.y]];
    let cur = m;
    const hit = new Set([m.id]);
    for (let i = 0; i < cfg.CHAIN_TARGETS; i++) {
      let best = null, bd = cfg.CHAIN_RANGE * cfg.CHAIN_RANGE;
      for (const o of G.monsters) { if (hit.has(o.id) || o.dying) continue; const d = AB.dist2(cur.x, cur.y, o.x, o.y); if (d < bd) { bd = d; best = o; } }
      if (!best) break;
      hit.add(best.id); pts.push([best.x, best.y]); cur = best;
      damageMonster(G, best, dmg, { p, src: 'chain', noProc: true });
    }
    if (pts.length > 1) Sim.fx(G, { k: 'bolt', pts });
  }

  function killMonster(G, m, p) {
    const cfg = C(), def = AB.monDef(m.type);
    m.dead = true;
    const i = G.monsters.indexOf(m);
    if (i >= 0) G.monsters.splice(i, 1);
    Sim.fx(G, { k: 'die', x: m.x, y: m.y, t: m.type });
    if (AB.Survival.on(G) && m.aff && m.aff.indexOf('explosive') >= 0) { // Выживание: ВЗРЫВНОЙ бьёт героев рядом при смерти
      for (const p of G.players) if (!p.dead && AB.dist2(m.x, m.y, p.x, p.y) < (m.r + 74) ** 2) damagePlayer(G, p, 15 + 3 * (G.day || 1), m);
      Sim.fx(G, { k: 'boom', x: m.x, y: m.y, r: 70 });
    }
    if (!m.boss) G.tele = G.tele.filter(t => t.owner !== m.id);
    G.stats.kills++;
    if (H.on()) { PA.onKill(G, m, p); if (!m.nodrop && m.sum === undefined) H.reward(G); }
    if (m.boss) { bossReward(G, m); return; }
    if (m.nodrop) { if (p && p.st.killHeal > 0 && !p.dead) p.hp = Math.min(p.mhp, p.hp + p.st.killHeal); return; } // подмога босса: без добычи
    const luck = p ? p.st.luck : 0;
    let meat = def.meat[0] + Math.floor(rnd() * (def.meat[1] - def.meat[0] + 1));
    const mb = p ? p.st.meatBonus : (G.team.meatBonus || 0) / Math.max(1, G.players.length);
    // мяса выпадает меньше: каждый кусок остаётся с вероятностью MEAT_DROP_MULT
    let kept = 0; for (let i = 0; i < meat; i++) if (rnd() < (cfg.MEAT_DROP_MULT !== undefined ? cfg.MEAT_DROP_MULT : 1)) kept++;
    // бонус охотника — после мульта: гарантированный доп. кусок с шансом meatBonus (раньше съедался ×0.2)
    if (mb > 0 && rnd() * 100 < mb) kept++;
    if (cfg.MEAT_MIN_ONE && kept === 0 && def.meat[0] > 0) kept = 1; // волк без мяса - слишком голодно
    if (kept > 0) Sim.dropItem(G, 'meat', kept, m.x, m.y, 12, p);
    const depth = Sim.depth(G, m.x, m.y);
    // опыт растёт с ночью (G.day = номер дня, ночь N идёт в день N): ночь 1 ≈ ×1.0
    const xv = (cfg.XP_DROP[m.type] || 1) * (m.xpk || 1) * (1 + (cfg.DEPTH_XP || 0) * depth) * (1 + (cfg.XP_NIGHT_GROWTH || 0) * (G.day - 1));
    Sim.dropItem(G, 'xp', Math.max(1, Math.round(xv * (0.8 + rnd() * 0.4))), m.x, m.y, 14, p);
    if (m.type === 'brute' && depth > 0.5 && rnd() < (cfg.IRON.bruteChance || 0) * (1 + luck / 100)) { Sim.dropItem(G, 'iron', 1, m.x, m.y, 12); Sim.msg(G, 'Громила обронил железо!', -1, '#c8d4e0'); }
    if (def.hide && rnd() < def.hide * (1 + luck / 100)) Sim.dropItem(G, 'hide', 1, m.x, m.y, 12);
    dropCoins(G, m);
    if (m.es) { // босс лагеря: монеты за всю группу и гарантированная шкура
      const E = C().ELITE; for (let k = 1; k < E.coinsMult; k++) dropCoins(G, m);
      if (def.hide) Sim.dropItem(G, 'hide', 1, m.x, m.y, 14);
      Sim.msg(G, `${m.en || def.name} повержен!`, -1, '#ffd24a');
    }
    if (p && p.st.killHeal > 0 && !p.dead) p.hp = Math.min(p.mhp, p.hp + p.st.killHeal);
  }

  function dropCoins(G, m) {
    const cfg = C(), cd = cfg.COIN_DROP[m.boss ? 'boss' : m.type];
    if (!cd) return;
    const depth = Sim.depth(G, m.x, m.y);
    let n = cd[0] + Math.floor(rnd() * (cd[1] - cd[0] + 1));
    n = Math.round(n * (1 + (cfg.DEPTH_COINS - 1) * depth));
    if (n > 0) Sim.dropItem(G, 'coin', n, m.x, m.y, 16);
  }

  function bossReward(G, m) {
    const cfg = C(), R = cfg.BOSS_REWARD;
    // добыча растёт с каждым боссом: 1-й ×1.0, дальше +50% (иначе поздно награда — 12 дерева за 60k HP)
    const mult = 1 + 0.5 * Math.max(0, (G.bossCount || 1) - 1);
    Sim.dropItem(G, 'meat', Math.max(1, Math.round(R.meat * mult)), m.x, m.y, 40);
    dropCoins(G, m);
    if (AB.Survival.on(G)) AB.Survival.bossPayout(G, m); // Выживание: монеты только с босса, сразу в казну
    if (mult > 1) Sim.dropItem(G, 'coin', Math.round(25 * (mult - 1)), m.x, m.y, 30);
    Sim.dropItem(G, 'wood', Math.round(R.wood * mult), m.x, m.y, 40);
    if (R.hides) Sim.dropItem(G, 'hide', Math.max(1, Math.round(R.hides * mult)), m.x, m.y, 30);
    if (R.coal) Sim.dropItem(G, 'coal', Math.max(1, Math.round(R.coal * mult)), m.x, m.y, 30);
    if (R.iron) Sim.dropItem(G, 'iron', Math.max(1, Math.round(R.iron * mult)), m.x, m.y, 30);
    Sim.dropItem(G, 'xp', Math.max(1, Math.round((cfg.XP_DROP.boss || 40) * mult)), m.x, m.y, 40);
    Sim.msg(G, `Босс «${cfg.BOSSES[m.type].name}» повержен! Бонусное умение каждому`, -1, '#ffd24a');
    G.tele = G.tele.filter(t => t.owner !== m.id);
    for (const p of G.players) { for (let i = 0; i < R.bonusLevel; i++) p.queue.push('n'); AB.Skills.ensureOffers(G, p); }
    Sim.fx(G, { k: 'snd', s: 'chest' });
  }

  function damagePlayer(G, p, dmg, src, pure) { // pure - урон мимо брони, уклонения, щита и множителя сложности (олень)
    if (p.dead) return;
    const cfg = C(), st = p.st;
    if (H.on() && p.hp > 0 && (p.evadeEnd > G.clock || p.graceEnd > G.clock)) return;
    if (!pure) {
    if (st.dodge > 0 && rnd() * 100 < Math.min(cfg.DODGE_CAP, st.dodge)) { Sim.fx(G, { k: 'dodge', x: p.x, y: p.y }); return; }
    const a = st.armor || 0;
    dmg *= cfg.MONSTER_DAMAGE_MULT || 1;
    dmg *= a >= 0 ? cfg.ARMOR_K / (cfg.ARMOR_K + a) : (cfg.ARMOR_K - a) / cfg.ARMOR_K;
    if (p.sh > 0) { const ab = Math.min(p.sh, dmg); p.sh -= ab; dmg -= ab; if (dmg <= 0.01) { Sim.fx(G, { k: 'block', x: p.x, y: p.y }); return; } }
    }
    if (H.on()) {
      dmg = Math.min(PA.damageIn(p, dmg, src) * PA.early(G), p.mhp * (src && src.boss ? cfg.HARDCORE.boss.hit : cfg.HARDCORE.hitLimit));
      p.graceEnd = G.clock + cfg.HARDCORE.grace;
    }
    p.hp -= dmg;
    if (AB.Survival.on(G)) AB.Survival.onPlayerHit(G, p, dmg, src); // Выживание: вампир лечится, ледяной замедляет
    p.hurt = 0.3; Sim.fx(G, { k: 'phit', x: p.x, y: p.y, pid: p.id, n: Math.round(dmg) });
    if (H.on()) PA.onHurt(G, p, src);
    if (st.adren > 0) p.adrenT = 2;
    if (src && src.hp !== undefined && st.thorns > 0 && !src.dying) damageMonster(G, src, st.thorns, { p, src: 'thorns', noProc: true });
    if (p.hp <= 0) {
      if (p.swl > 0) {
        p.swl--; p.hp = p.mhp * 0.5;
        Sim.fx(G, { k: 'revive', x: p.x, y: p.y, pid: p.id });
        Sim.msg(G, 'Второе дыхание!', p.id, '#8fe0ff');
        return;
      }
      p.hp = 0; p.dead = true; p.rs = cfg.RESPAWN_TIME;
      Sim.fx(G, { k: 'pdie', x: p.x, y: p.y, pid: p.id });
      if (G.players.length > 1 && G.players.some(o => !o.dead)) Sim.msg(G, `${p.name} погиб! Возрождение через ${cfg.RESPAWN_TIME} с`, -1, '#ff8a8a');
    }
  }

  // Олень: ночной бессмертный дух леса (не монстр - в G.monsters его нет, навыки и турели его не видят).
  // Бродит по лесу; гонится только за героями вне безопасных зон (территория лагеря и поселения),
  // сам в эти зоны не заходит - скользит вдоль пунктирной границы.
  Sim.safeZones = (G) => [[G.W.camp.x, G.W.camp.y, Sim.territory(G)]].concat((G.W.towns || []).map(tn => [tn.x, tn.y, tn.r]));
  function updateDeer(G, dt) {
    const cfg = C(), D = cfg.DEER;
    if (!D || !G.isNight || G.day < D.from) { G.deer = null; return; }
    const zones = Sim.safeZones(G);
    const inZone = (x, y, pad) => zones.some(z => AB.dist(x, y, z[0], z[1]) < z[2] + (pad || 0));
    const pushOut = (x, y) => { // точку внутри зоны - на её границу (с запасом)
      for (const z of zones) { const r = AB.dist(x, y, z[0], z[1]), R = z[2] + D.zonePad; if (r < R) { const a = r > 0.1 ? Math.atan2(y - z[1], x - z[0]) : rnd() * TAU; x = z[0] + Math.cos(a) * R; y = z[1] + Math.sin(a) * R; } }
      return [x, y];
    };
    const alive = G.players.filter(p => !p.dead && !p.left);
    if (!alive.length) return;
    let d = G.deer;
    if (!d) { // появляется раз за ночь в лесу, вне безопасных зон
      if (G.deerNight === G.day) return;
      const p = alive[Math.floor(rnd() * alive.length)];
      for (let i = 0; i < 40; i++) {
        const a = rnd() * TAU, r = AB.lerp(D.spawnDist[0], D.spawnDist[1], rnd()), x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
        if (x < 200 || y < 200 || x > G.W.size - 200 || y > G.W.size - 200 || inZone(x, y, D.zonePad)) continue;
        d = G.deer = { x, y, a: 0, wu: 0, cd: 0, mv: 0, tid: null, wx: x, wy: y };
        G.deerNight = G.day;
        Sim.msg(G, 'В лесу бродит олень. Его не убить: за пунктирной границей лагеря он вас не тронет', -1, '#ff8a8a');
        break;
      }
      if (!d) return;
    }
    d.cd -= dt; d.mv = 0;
    const spd = D.speed * (AB.WX ? AB.WX.speed : 1);
    // цель: ближайший герой вне безопасных зон; вернулся в зону или ушёл далеко - теряет
    let t = d.tid != null ? alive.find(p => p.id === d.tid) : null; // id героя бывает и строкой
    if (t && (AB.dist(t.x, t.y, d.x, d.y) > D.lose || inZone(t.x, t.y))) t = null;
    if (!t) { let bd = D.sight; for (const p of alive) { const r = AB.dist(p.x, p.y, d.x, d.y); if (r < bd && !inZone(p.x, p.y)) { bd = r; t = p; } } }
    d.tid = t ? t.id : null;
    if (d.wu > 0) { // замах на бегу: удар, если герой всё ещё рядом и не в зоне
      d.wu -= dt;
      if (d.wu <= 0) {
        d.cd = D.attackCd;
        if (t && AB.dist(t.x, t.y, d.x, d.y) <= D.reach * 1.3 && !inZone(t.x, t.y)) damagePlayer(G, t, t.mhp / D.hits * 1.08, null, true); // с запасом на реген между ударами
      }
    }
    let tx, ty;
    if (t) {
      const r = AB.dist(t.x, t.y, d.x, d.y);
      if (r <= D.reach && d.cd <= 0 && !(d.wu > 0)) { d.wu = D.windup; d.a = Math.atan2(t.y - d.y, t.x - d.x); Sim.fx(G, { k: 'snd', s: 'growl' }); return; }
      tx = t.x; ty = t.y;
    } else { // бродит по лесу неподалёку от героев
      const near = alive.reduce((b, p) => (AB.dist2(p.x, p.y, d.x, d.y) < AB.dist2(b.x, b.y, d.x, d.y) ? p : b), alive[0]);
      if (AB.dist(d.x, d.y, d.wx, d.wy) < 12 || AB.dist(near.x, near.y, d.wx, d.wy) > D.roam[1] + 300) {
        const a = rnd() * TAU, r = AB.lerp(D.roam[0], D.roam[1], rnd());
        [d.wx, d.wy] = pushOut(AB.clamp(near.x + Math.cos(a) * r, 150, G.W.size - 150), AB.clamp(near.y + Math.sin(a) * r, 150, G.W.size - 150));
      }
      tx = d.wx; ty = d.wy;
    }
    const r = AB.dist(tx, ty, d.x, d.y);
    if (r < 1) return;
    const k = Math.min(r, spd * (t ? 1 : 0.45) * dt) / r;
    d.a = Math.atan2(ty - d.y, tx - d.x);
    const [nx, ny] = pushOut(d.x + (tx - d.x) * k, d.y + (ty - d.y) * k); // границу зоны не пересекает - скользит вдоль неё
    const rc = AB.resolveCollision(G.W, AB.clamp(nx, 100, G.W.size - 100), AB.clamp(ny, 100, G.W.size - 100), cfg.PLAYER_RADIUS); // деревья и камни мешают, как герою
    if (inZone(rc[0], rc[1], D.zonePad - 1)) return; // препятствие вытолкнуло в зону - стоит на границе
    d.mv = AB.dist(rc[0], rc[1], d.x, d.y) > 0.05 ? 1 : 0; d.x = rc[0]; d.y = rc[1];
    if (!t && !d.mv) { d.wx = d.x; d.wy = d.y; } // упёрся при блуждании - выберет новую точку
  }

  /* ======================= ИГРОКИ ======================= */
  function updatePlayers(G, dt) {
    const cfg = C();
    const main = G.fires.find(f => f.main);
    for (const p of G.players) {
      p.sw = Math.max(0, p.sw - dt);
      p.hurt = Math.max(0, p.hurt - dt);
      p.adrenT = Math.max(0, p.adrenT - dt);
      p.slowT = Math.max(0, (p.slowT || 0) - dt);
      if (p.dead) {
        if (G.players.some(o => !o.dead)) {
          p.rs -= dt;
          if (p.rs <= 0) {
            p.dead = false; p.hp = Math.min(p.mhp, cfg.RESPAWN_HP); p.food = Math.max(p.food, 40);
            p.x = main.x + 20; p.y = main.y + 40; p.tp++;
            Sim.msg(G, `${p.name} вернулся в лагерь`, -1);
          }
        }
        continue;
      }
      const st = p.st;
      p.food = Math.max(0, p.food - cfg.FOOD_DRAIN * (1 - Math.min(cfg.HUNGER_CAP, st.hunger) / 100) * dt * (AB.WX ? AB.WX.hunger : 1) * (p.run && p.moving ? (cfg.RUN_FOOD_MULT || 1) : 1));
      // голод 10% и есть еда — едим сами
      p._aeT = (p._aeT || 0) - dt;
      if (p.food <= cfg.PLAYER_MAX_FOOD * (cfg.AUTO_EAT_AT || 0) && p._aeT <= 0 && Object.keys(cfg.FOOD).some(k => p.inv[k] > 0)) {
        p._aeT = 1.5; const f0 = p.food; eatFood(G, p, null);
        if (p.food > f0) Sim.msg(G, 'Голод! Герой перекусил сам', p.id, '#ffc46b');
      }
      if (p.food <= 0) { p.hp -= cfg.STARVE_DAMAGE * dt; if (p.hp <= 0) damagePlayer(G, p, 1); }
      else if (p.food > cfg.REGEN_FOOD_MIN) p.hp = Math.min(p.mhp, p.hp + cfg.HP_REGEN * dt);
      if (st.regen > 0) p.hp = Math.min(p.mhp, p.hp + st.regen * dt);
      if (p.food < 20 && !p._hungryWarn) { p._hungryWarn = true; Sim.msg(G, 'Вы голодны! Нажмите E, чтобы поесть', p.id, '#ffb36b'); }
      if (p.food > 30) p._hungryWarn = false;

      p.feedCd -= dt;
      for (const f of G.fires) {
        const d = AB.dist(p.x, p.y, f.x, f.y);
        if (f.fuel > 0 && d < cfg.FIRE_HEAL_RADIUS) {
          const lv = f.main ? G.fireLevel : 1;
          p.hp = Math.min(p.mhp, p.hp + cfg.FIRE_HEAL * (1 + cfg.FIRE_LEVEL_HEAL * (lv - 1)) * (1 + st.fireHeal / 100) * (Sim.hasMod(f, 'hearth') ? 2 : 1) * dt);
        }
        if (f.town === undefined && d < cfg.FIRE_FEED_RADIUS && p.feedCd <= 0) {
          // подошёл к костру - сразу отдаёт весь уголь, потом все бревна (сколько влезет без потерь)
          let n = 0;
          for (const k of ['coal', 'wood']) while ((p.inv[k] || 0) > 0 && Sim.fuelFits(G, f, cfg.FUEL_VALUES[k]) && Sim.feedFire(G, f, cfg.FUEL_VALUES[k])) { p.inv[k]--; n++; }
          if (n) {
            p.feedCd = cfg.FIRE_FEED_INTERVAL;
            for (let i = 0; i < Math.min(4, n); i++) Sim.fx(G, { k: 'feed', x: f.x + (rnd() - 0.5) * 16, y: f.y });
            if (n > 1) Sim.msg(G, `В костёр: ×${n} · шкала ${Math.floor(f.fuel)}/${Sim.fireCap(G, f)}`, p.id, '#ffb36b');
          }
        }
      }
      autoActions(G, p, dt);
      extras(G, p, dt);
      abilities(G, p, dt);
      // архитектор чинит свои постройки
      if (st.structBuild > 0) {
        for (const s of G.structs) if (s.hp < s.mhp && AB.dist2(p.x, p.y, s.x, s.y) < cfg.STRUCT_REPAIR_RADIUS ** 2) s.hp = Math.min(s.mhp, s.hp + cfg.STRUCT_REPAIR_RATE * dt);
      }
    }
  }

  function nearStruct(G, x, y, r, kinds) {
    for (const s of G.structs) if ((!kinds || kinds.includes(s.kind)) && AB.dist2(x, y, s.x, s.y) < r * r) return s;
    return null;
  }

  // Общий бонус урона игрока (сила, берсерк, синергии, бойница)
  function dmgPctOf(G, p) {
    const st = p.st;
    const missing = 1 - p.hp / p.mhp;
    let dmgPct = st.dmgPct + st.berserk * Math.floor(missing * 10);
    if (st.syn_nest > 0 && nearStruct(G, p.x, p.y, 80, ['tower'])) dmgPct += st.syn_nest;
    if (G.structs.some(s => s.kind === 'tower' && Sim.hasMod(s, 'loop') && AB.dist2(s.x, s.y, p.x, p.y) < 100 * 100)) dmgPct += 20;
    return dmgPct;
  }
  const atkSpdOf = (p) => Math.max(0.5, 1 + (p.st.atkSpd + (p.adrenT > 0 ? p.st.adren : 0)) / 100);

  // Попадание киркой по залежи и топором по дереву
  function mineHit(G, p, ore, power) {
    const cfg = C(), W = G.W;
    ore.hp -= power; ore.shake = 0.3;
    (G.oreDirty || (G.oreDirty = new Set())).add(ore.id);
    Sim.fx(G, { k: 'mine', x: ore.x, y: ore.y - 10, o: ore.ore });
    if (ore.hp <= 0) {
      const O = cfg.ORES[ore.ore];
      ore.dead = true; ore.hp = 0; ore.regrow = (cfg.ORE_REGROW_DAYS || 3) * (cfg.DAY_LENGTH + cfg.NIGHT_LENGTH);
      W.solid[ore.ty * W.N + ore.tx] = AB.S_NONE;
      const n = O.drop[0] + Math.floor(rnd() * (O.drop[1] - O.drop[0] + 1));
      Sim.dropItem(G, ore.ore, n, ore.x, ore.y, 20);
      Sim.fx(G, { k: 'orebreak', x: ore.x, y: ore.y, o: ore.ore });
      Sim.msg(G, `${O.name} разбита: ${AB.itemName(ore.ore).toLowerCase()} ×${n}`, p.id, ore.ore === 'iron' ? '#c8d4e0' : '#d8d0c0');
    }
  }
  function chopHit(G, p, tree, power) {
    const cfg = C();
    tree.hp -= Sim.axeDmg(p, G) * power; tree.shake = 0.35; if (G.W.treeAct) G.W.treeAct.add(tree);
    G.treeDirty.add(tree.id);
    Sim.fx(G, { k: 'chop', x: tree.x, y: tree.y - 10, id: tree.id });
    if (tree.hp <= 1e-6) {
      tree.dead = true; tree.hp = 0; tree.sap = -1; tree.regrow = cfg.STUMP_TO_SAPLING; tree.sg = 0;
      Sim.dropItem(G, 'wood', cfg.WOOD_PER_TREE, tree.x, tree.y, 16);
      Sim.fx(G, { k: 'fell', x: tree.x, y: tree.y, v: tree.v });
    }
  }
  function autoActions(G, p, dt) {
    const cfg = C(), W = G.W;
    // Хардкор: один весомый удар - замах, попадание через SW.hit секунд, пауза
    const SW = H.on() ? cfg.HARDCORE.swing : null;
    if (p.cut && (p.cut.t -= dt) <= 0) {
      const c = p.cut, o = c.o !== undefined ? (W.ores || [])[c.o] : W.trees[c.w]; p.cut = null;
      if (SW && o && !o.dead && AB.dist(p.x, p.y, o.x, o.y) < cfg.PLAYER_RADIUS + cfg.PICK_RANGE + 40) (c.o !== undefined ? mineHit : chopHit)(G, p, o, c.o !== undefined ? SW.pick : SW.axe);
    }
    p.chopCd -= dt; p.pickCd = (p.pickCd || 0) - dt;
    const T = W.T, tx = Math.floor(p.x / T), ty = Math.floor(p.y / T);
    // КИРКА: сама бьёт залежь камня или железа рядом (если кирка есть)
    let mined = false;
    if (p.pick && p.pickCd <= 0 && !(SW && p.cut)) {
      let ore = null, bd = Infinity;
      for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) {
        if (x < 0 || y < 0 || x >= W.N || y >= W.N) continue;
        const ri = W.rockAt[y * W.N + x];
        if (ri < 0) continue;
        const o = W.rocks[ri];
        if (o.kind !== 'ore' || o.dead) continue;
        const d = AB.dist(p.x, p.y, o.x, o.y) - cfg.PLAYER_RADIUS - 14;
        if (d < cfg.PICK_RANGE && d < bd) { bd = d; ore = o; }
      }
      if (ore) {
        mined = true;
        p.pickCd = cfg.PICK_COOLDOWN;
        p.sw = 0.3; p.sk = 'pick'; p.sa = Math.atan2(ore.y - p.y, ore.x - p.x);
        if (SW) { p.pickCd = SW.every; p.sw = SW.dur; p.cut = { o: ore.id, t: SW.hit }; }
        else mineHit(G, p, ore, 1);
      }
    }
    // ТОПОР: только рубит деревья (монстров не бьёт)
    if (!mined && p.chopCd <= 0 && !(SW && p.cut)) {
      let tree = null, bd = Infinity;
      for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) {
        if (x < 0 || y < 0 || x >= W.N || y >= W.N) continue;
        const ti = W.treeAt[y * W.N + x];
        if (ti < 0) continue;
        const t = W.trees[ti];
        if (t.dead) continue;
        const d = AB.dist(p.x, p.y, t.x, t.y) - cfg.PLAYER_RADIUS - 9 * t.s;
        if (d < cfg.AXE_RANGE && d < bd) { bd = d; tree = t; }
      }
      if (tree) {
        p.chopCd = cfg.AXE_COOLDOWN;
        p.sw = 0.3; p.sk = 'axe'; p.sa = Math.atan2(tree.y - p.y, tree.x - p.x);
        if (SW) { p.chopCd = SW.every; p.sw = SW.dur; p.cut = { w: tree.id, t: SW.hit }; }
        else chopHit(G, p, tree, 1);
      }
    }
    // ягоды
    for (const b of W.bushes) {
      if (b.berries > 0 && AB.dist2(p.x, p.y, b.x, b.y) < 900) {
        b.berries = 0; b.t = cfg.BERRY_REGROW_TIME; G.bushDirty.add(b.id);
        Sim.dropItem(G, 'berry', cfg.BERRIES_PER_BUSH, b.x, b.y, 14, p);
        Sim.fx(G, { k: 'rustle', x: b.x, y: b.y });
      }
    }
    // сундуки
    for (const s of W.sites) {
      if (s.opened || AB.dist2(p.x, p.y, s.x, s.y) > cfg.CHEST_OPEN_RADIUS ** 2) continue;
      // сундук заперт, пока жива его стража
      const left = G.monsters.filter(m => m.site === s.id && !m.dying && !m.dead).length;
      if (left) {
        if (!(s.lockMsg > G.clock)) { s.lockMsg = G.clock + 3; Sim.msg(G, `Сундук заперт: сначала победите стражу (осталось ${left})`, p.id, '#ff9d7a'); }
        continue;
      }
      s.opened = true;
      Sim.fx(G, { k: 'chest', x: s.x, y: s.y, id: s.id });
      const found = [];
      const lm = 1 + ((cfg.SITE_GROW && cfg.SITE_GROW.lootPerLevel) || 0) * ((G.fireLevel || 1) - 1); // локация выросла — сундук богаче
      for (const k in s.loot) {
        const v = ['coin', 'xp', 'coal', 'meat', 'hide'].includes(k) ? Math.round(s.loot[k] * lm) : s.loot[k];
        if (!v) continue;
        if (k === 'gear') { for (let i = 0; i < v; i++) { const it = Sim.makeItem(G, s); found.push(`«${it.n}»`); Sim.giveItem(G, p, it); } continue; }
        if (k === 'bag') { p.bagUp = (p.bagUp || 0) + v; found.push(`рюкзак +${v}`); Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: `Рюкзак: ${Sim.bagCap(p)} мест`, t: 2 }); continue; }
        Sim.dropItem(G, k, v, s.x, s.y + 14, 26, p);
        found.push(k === 'xp' ? `опыт ×${v}` : k === 'coin' ? `${v} $` : `${AB.itemName(k).toLowerCase()} ×${v}`);
      }
      if (s.loot.iron) Sim.msg(G, `Найдено железо ×${s.loot.iron}! Отнесите его на склад (лесопилка)`, -1, '#c8d4e0');
      Sim.msg(G, `Сундук открыт: ${found.join(', ')}`, -1, '#ffd24a');
    }
  }

  // Прямая видимость: лес, камни и постройки перекрывают линию (атака только по видимой цели)
  AB.losClear = function (G, x0, y0, x1, y1) {
    const W = G.W, T = W.T || 32;
    const dx = x1 - x0, dy = y1 - y0;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 14));
    for (let i = 1; i < steps; i++) {
      const x = x0 + dx * i / steps, y = y0 + dy * i / steps;
      const s = AB.tileSolid(W, x / T | 0, y / T | 0);
      if (s === AB.S_TREE || s === AB.S_ROCK) return false;
      let blocked = false;
      for (const st of G.structs) if (st.hp > 0 && AB.dist2(x, y, st.x, st.y) < (st.r + 4) ** 2) { blocked = true; break; }
      if (!blocked && G.kitchen && AB.dist2(x, y, G.kitchen.x, G.kitchen.y) < 28 * 28) blocked = true;
      if (!blocked && G.store && AB.dist2(x, y, G.store.x, G.store.y) < 30 * 30) blocked = true;
      if (blocked) return false;
    }
    return true;
  };

  function nearestMonster(G, x, y, range, preferMarked) {
    const cands = [];
    for (const m of G.monsters) {
      if (m.dying) continue;
      const d = AB.dist2(x, y, m.x, m.y);
      if (d > range * range) continue;
      if (H.on() && m.guard && m.st !== 'chase' && d > C().HARDCORE.sight ** 2) continue;
      cands.push({ m, d, mk: !!(preferMarked && m.mark > 0) });
    }
    cands.sort((a, b) => a.mk !== b.mk ? (a.mk ? -1 : 1) : a.d - b.d);
    for (let i = 0; i < cands.length && i < 5; i++) {
      const c = cands[i];
      if (i && c.mk !== cands[0].mk) break; // помеченные - приоритет, но только если по ним есть вид
      if (AB.losClear(G, x, y, c.m.x, c.m.y)) return c.m;
    }
    return null; // цели в прямой видимости нет - навык не бьёт сквозь лес и постройки
  }
  function shoot(G, x, y, t, speed, dmg, k, src, extra) {
    const d = AB.dist(x, y, t.x, t.y), tt = d / speed;
    const a = Math.atan2(t.y + t.vy * tt - y, t.x + t.vx * tt - x);
    G.projs.push(Object.assign({ id: G.nextId++, k, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, dmg, life: (d * 1.4 + 60) / speed, pierce: 1, hit: [], src, d0: d }, extra || {}));
  }

  // Дроны, мины, аура, клинки, метеориты, молнии
  function extras(G, p, dt) {
    const cfg = C(), st = p.st, T = G.team;
    // дроны (от умений и от боевых навыков)
    const dl = AB.droneList(p);
    if (dl.length) {
      const D = cfg.DRONE;
      for (let i = 0; i < dl.length; i++) {
        p.droneCd[i] = (p.droneCd[i] || rnd()) - dt;
        if (p.droneCd[i] > 0) continue;
        const pos = AB.dronePos(p, i, dl.length, G.clock);
        const dr = dl[i];
        let range = D.range, dmg = (D.damage + st.eng * D.engScale) * (1 + dmgPctOf(G, p) / 100), cd = D.cooldown, abId, S2 = null, def = null;
        if (dr.ab) { def = Sim.abDef(dr.ab); S2 = Sim.abStats(G, p, def, dr.lv); range = S2.range; dmg = S2.dmg; cd = S2.cd; abId = dr.ab; }
        range *= 1 + (T.syn_targeting || 0) / 100;
        const t = nearestMonster(G, pos.x, pos.y, range, T.syn_scope > 0);
        if (!t) { p.droneCd[i] = 0.2; continue; }
        p.droneCd[i] = cd / (1 + st.droneSpd / 100);
        if (dr.look === 'bird' && S2) { hitAb(G, t, dmg, p, def, S2, Math.atan2(t.y - pos.y, t.x - pos.x)); Sim.fx(G, { k: 'dive', x: pos.x, y: pos.y, tx: t.x, ty: t.y }); }
        else shoot(G, pos.x, pos.y + 10, t, D.projSpeed, dmg, 'drone', abId ? 'weapon' : 'drone', abId ? { owner: p.id, crit: S2.crit, cm: S2.critMult, ab: abId, bm: S2.mult } : null);
      }
    }
    // мины
    if (st.mines > 0) {
      p.mineT += dt;
      const M = cfg.MINE;
      if (p.mineT >= M.interval / st.mines) {
        p.mineT = 0;
        G.mines.push({ id: G.nextId++, x: p.x, y: p.y + 6, owner: p.id, dmg: (M.damage + st.eng * M.engScale) * (1 + dmgPctOf(G, p) / 100), arm: 0.8 });
        const mine = G.mines.filter(m => m.owner === p.id);
        if (mine.length > M.maxPerStack * st.mines) G.mines.splice(G.mines.indexOf(mine[0]), 1);
      }
    }
    // аура
    if (st.aura > 0) {
      p.auraT -= dt;
      if (p.auraT <= 0) {
        p.auraT = 0.5;
        for (const m of G.monsters.slice()) if (!m.dying && AB.dist2(p.x, p.y, m.x, m.y) < (cfg.AURA_RADIUS + m.r) ** 2) damageMonster(G, m, st.aura * 0.5 * (1 + dmgPctOf(G, p) / 100), { p, src: 'aura', noProc: true });
      }
    }
    // клинки
    const nb = Math.floor(st.blades);
    if (nb > 0) {
      const B = cfg.BLADE, dmg = (B.damage + st.melee) * (1 + st.dmgPct / 100);
      for (let i = 0; i < nb; i++) {
        const bp = AB.bladePos(p, i, nb, G.clock);
        for (const m of G.monsters.slice()) {
          if (m.dying || m.bladeT > 0) continue;
          if (AB.dist2(bp.x, bp.y, m.x, m.y) < (m.r + 12) ** 2) { m.bladeT = B.hitCd; damageMonster(G, m, dmg, { p, src: 'blade', noProc: true }); }
        }
      }
    }
    // метеориты
    if (st.meteor > 0) {
      p.meteorT += dt;
      const M = cfg.METEOR;
      if (p.meteorT >= M.interval / st.meteor) {
        const t = nearestMonster(G, p.x, p.y, 420, false);
        if (t) {
          p.meteorT = 0;
          const tx = t.x + (rnd() - 0.5) * 40, ty = t.y + (rnd() - 0.5) * 40;
          const dmg = M.damage * (1 + st.dmgPct / 100) * (1 + p.level * M.levelScale);
          G.tele.push({ id: G.nextId++, sh: 'c', x: tx, y: ty, r: M.radius, t: 0, dur: M.windup, dmg, fr: 1, pid: p.id });
        }
      }
    }
    // молнии
    if (st.lightning > 0) {
      p.lightT += dt;
      const L = cfg.LIGHTNING;
      if (p.lightT >= L.interval / st.lightning) {
        p.lightT = 0;
        const cands = G.monsters.filter(m => !m.dying && AB.dist2(p.x, p.y, m.x, m.y) < L.range * L.range);
        const dmg = (L.damage * (1 + st.dmgPct / 100) + st.elem * L.elemScale) * (1 + p.level * L.levelScale);
        for (let i = 0; i < L.targets && cands.length; i++) {
          const m = cands.splice(Math.floor(rnd() * cands.length), 1)[0];
          Sim.fx(G, { k: 'bolt', pts: [[m.x + 20, m.y - 260], [m.x, m.y]] });
          damageMonster(G, m, dmg, { p, src: 'lightning', noProc: true });
        }
      }
    }
  }

  /* ======================= БОЕВЫЕ НАВЫКИ ======================= */
  Sim.abDef = (id) => { const L = C().ABILITIES; if (!Sim._abMap) { Sim._abMap = {}; L.forEach(d => Sim._abMap[d.id] = d); } return Sim._abMap[id]; };
  AB.abExtra = (lv) => C().ABILITY_LEVEL.countAt.filter(x => (lv || 1) >= x).length;
  AB.abCount = (def, lv) => (def.n || 1) + AB.abExtra(lv);
  // Список дронов игрока: [{ ab, lv, look }]
  AB.droneList = function (p) {
    const out = [];
    for (let i = 0; i < Math.floor((p.st && p.st.drones) || 0); i++) out.push({ ab: null, look: 'drone' });
    for (const a of (p.ab || [])) {
      const def = Sim.abDef(a.id);
      if (def && def.kind === 'drone') for (let i = 0; i < AB.abCount(def, a.lv); i++) out.push({ ab: a.id, lv: a.lv, look: def.look || 'drone' });
    }
    return out;
  };
  // Позиция вращающегося предмета навыка orbit
  AB.orbitPos = function (p, i, n, clock, def) {
    const a = clock * (def.speed || 2.5) + (i / n) * TAU;
    return { x: p.x + Math.cos(a) * def.radius, y: p.y - 4 + Math.sin(a) * def.radius * 0.8, a };
  };
  // Характеристики навыка с учётом уровня и умений игрока
  Sim.abStats = function (G, p, def, lv) {
    const cfg = C(), st = p.st, L = cfg.ABILITY_LEVEL;
    lv = lv || 1;
    const melee = !!def.melee || def.kind === 'melee';
    const ws = G.structs.filter(s => s.kind === 'workshop');
    const wsK = ws.length ? 1 + cfg.BUILD_UPGRADES.workshop.abDmg * (Math.max(...ws.map(Sim.bl)) - 1) : 1;
    const whet = Sim.anyStructMod(G, 'workshop', 'whet') ? 1.1 : 1;
    const spd = def.kind === 'turret' || def.kind === 'shield' ? 1 : atkSpdOf(p);
    const cdK = Math.pow(1 - L.cd, lv - 1);
    const cd = (def.cd || 1) * cdK / spd;
    // Сколько «Меткости»/«Мощи клинка» получает один удар: так, чтобы +1 характеристики ≈ +1 урона в секунду навыку
    let fk = def.fk;
    if (fk === undefined) {
      if (def.kind === 'turret') fk = def.fireCd || 1;
      else if (def.kind === 'aura') fk = 1;
      else fk = (def.cd || 1) / (def.kind === 'shot' || def.kind === 'strike' ? (def.n || 1) : 1);
      if (def.ret) fk /= 2; // бумеранг бьёт дважды
      fk = AB.clamp(fk, 0.1, 3);
    }
    const flat = def.kind === 'shield' ? 0 : (melee ? st.melee : st.ranged) * fk;
    // Рост с уровнем одинаков для всех навыков: общая сила ×(1 + dmg·(ур−1)). Часть роста дают скорость
    // и число снарядов/дронов, остальное — урон удара (поэтому у навыков с доп. снарядами урон растёт меньше).
    const n1 = def.n || 1, nl = AB.abCount(def, lv);
    let countK = 1;
    if (def.kind === 'shot') countK = def.spread ? (n1 + 0.6 * (nl - n1)) / n1 : nl / n1;
    else if (def.kind === 'drone') countK = nl / n1;
    else if (def.kind === 'turret') countK = Math.min(nl, def.life / (def.cd * cdK)) / Math.min(n1, def.life / def.cd);
    const rateK = def.kind === 'aura' ? 1 : 1 / cdK;
    const growth = 1 + (def.grow !== undefined ? def.grow : L.dmg) * (lv - 1);
    const lvK = Math.max(1, growth / (rateK * countK));
    const mult = (1 + dmgPctOf(G, p) / 100) * lvK * wsK * whet;
    let dmg = Math.max(0.5, (def.dmg + flat) * mult);
    let range = def.range ? def.range + (melee ? st.range * 0.4 : st.range) : 0;
    let crit = st.crit + (def.crit || 0);
    // синергия «Бойницы»: охотник рядом с постройками бьёт дальше и чаще критует
    if (p.prof === 'hunter' && G.team.syn_loophole > 0 && range && nearStruct(G, p.x, p.y, 110)) { range *= 1 + G.team.syn_loophole / 100; crit += G.team.syn_loophole / 2; }
    if (range && def.range >= 120) range *= cfg.ABILITY_RANGE_MULT || 1; // навыки бьют ближе: помехи и увороты делают дальний бой честнее
    const radius = def.radius ? def.radius * (1 + (L.radius || 0) * (lv - 1)) + (def.kind === 'orbit' || def.kind === 'shield' ? 0 : st.range * 0.25) : 0;
    let n = AB.abCount(def, lv);
    if (def.kind === 'shot') n += st.proj || 0;
    const fireCd = def.fireCd ? def.fireCd * cdK / atkSpdOf(p) : 0;
    // mult — множитель для яда/огня навыка: весь рост уровня (поджог не складывается от числа снарядов и скорости)
    if (melee) dmg *= cfg.MELEE_BONUS || 1; // ближний бой сильнее - плата за риск работать вплотную к монстру
    const S = { dmg, cd, range, radius, n, melee, mult: (1 + dmgPctOf(G, p) / 100) * growth * wsK * whet, fireCd, pierce: (def.pierce || 1) + (def.kind === 'shot' ? st.pierce : 0), crit, critMult: cfg.CRIT_MULT + st.critMult, lv };
    if (AB.Survival.on(G)) { const a = (p.ab || []).find(q => q.id === def.id); if (a && (a.mods || a.pwBonus)) AB.Survival.applyMods(S, a, p); } // Выживание: карты-модификаторы навыка
    return S;
  };
  // Примерный урон в секунду по одной цели (для карточек навыков)
  Sim.abDps = function (G, p, def, S) {
    const k = def.kind, burn = (def.burn || 0) * S.mult * (1 + (p.st.elem || 0) / 5);
    const critK = 1 + Math.min(100, S.crit) / 100 * (S.critMult - 1);
    let v;
    if (k === 'shot') v = S.dmg * (def.spread ? Math.max(1, S.n * 0.6) : S.n) * (def.ret ? 2 : 1) / S.cd;
    else if (k === 'drone') v = S.dmg * S.n / (S.cd / (1 + (p.st.droneSpd || 0) / 100));
    else if (k === 'turret') v = S.dmg / S.fireCd * Math.min(S.n, def.life / S.cd);
    else if (k === 'aura') v = S.dmg;
    else if (k === 'shield') v = 0;
    else v = S.dmg / S.cd;
    return (v * critK + burn) * (k === 'aura' ? 1 : 1);
  };
  // Эффекты навыка при попадании
  function abHitFx(G, m, def, dmg, p, mult) {
    if (!def || m.dead || m.dying) return;
    const cfg = C();
    if (def.burn) applyBurn(m, def.burn * (mult || 1) * (1 + (p ? (p.st.elem || 0) / 5 : 0)), p ? p.id : undefined);
    if (def.slow) { m.slowT = Math.max(m.slowT || 0, def.slowT || 1.5); m.slowPct = Math.min(90, Math.max(m.slowT > 0 ? (m.slowPct || 0) : 0, def.slow)); }
    if (def.mark) m.mark = cfg.MARK_TIME;
  }
  Sim.abHitFx = abHitFx;
  function hitAb(G, m, dmg, p, def, S, ang) {
    const c = rnd() * 100 < S.crit;
    damageMonster(G, m, dmg * (c ? S.critMult : 1), { p, src: 'weapon', ang, crit: c, kb: (def.knock || 0) + (S._kb || 0), mk: def.kind === 'drone' || def.kind === 'beam' ? 'scope' : null });
    if (AB.Survival.on(G) && S._cards) AB.Survival.hitMods(G, m, dmg * (c ? S.critMult : 1), p, S); // Выживание: proc-эффекты карт
    abHitFx(G, m, def, dmg, p, S.mult);
  }
  // Сколько навыков взято (начальное оружие не считается)
  Sim.abLearned = (p) => (p.ab || []).filter(a => { const d = Sim.abDef(a.id); return !(d && d.start); }).length;
  Sim.abMaxed = (p) => !(Sim.abLearned(p) < C().ABILITY_MAX ? C().ABILITIES.some(d => !d.start && d.prof === p.prof && !(p.ab || []).some(a => a.id === d.id)) || (p.ab || []).some(a => a.lv < C().ABILITY_MAX_LEVEL) : (p.ab || []).some(a => a.lv < C().ABILITY_MAX_LEVEL));
  Sim.abCanGrow = (p) => (C().MASTERY && C().MASTERY.length) ? true : Sim.abLearned(p) < C().ABILITY_MAX ? C().ABILITIES.some(d => !d.start && d.prof === p.prof && !(p.ab || []).some(a => a.id === d.id)) || (p.ab || []).some(a => a.lv < C().ABILITY_MAX_LEVEL) : (p.ab || []).some(a => a.lv < C().ABILITY_MAX_LEVEL);
  Sim.abIron = (lv) => (C().ABILITY_IRON || [])[lv - 1] || 0;
  // Варианты при повышении уровня опыта: новые навыки (пока их меньше ABILITY_MAX) и улучшения взятых
  Sim.makeAbOffers = function (G, p) {
    const cfg = C(), out = [];
    if (H.on() && PA.due(p) < 0) {
      const have = p.gifts || [];
      if (cfg.HARDCORE.gifts.filter(lv => lv <= p.xl).length > have.length)
        return Object.keys(cfg.HARDCORE.paths).filter(id => !have.includes(id)).map(id => ({ id, gift: 1 }));
    }
    const cand = [];
    if (Sim.abLearned(p) < cfg.ABILITY_MAX) cfg.ABILITIES.filter(d => !d.start && d.prof === p.prof && !p.ab.some(a => a.id === d.id)).forEach(d => cand.push({ id: d.id, lv: 1, iron: 0, w: 1 }));
    p.ab.forEach(a => { if (a.lv < cfg.ABILITY_MAX_LEVEL) cand.push({ id: a.id, lv: a.lv + 1, iron: Sim.abIron(a.lv + 1), w: 2.2 }); });
    const pickW = (list) => { let r = rnd() * list.reduce((s2, c) => s2 + c.w, 0), k = 0; while (k < list.length - 1 && r > list[k].w) { r -= list[k].w; k++; } return list.splice(k, 1)[0]; };
    if (H.on() && p.tal) { const o = PA.offers(G, p, cand, cfg.ABILITY_CHOICES); if (o.length) return o; }
    // всё взято и прокачано — бонусы мастерства (бесконечная прокачка)
    if (!cand.length && cfg.MASTERY) {
      const pool = cfg.MASTERY.slice();
      while (out.length < cfg.ABILITY_CHOICES && pool.length) { const d = pool.splice(Math.floor(rnd() * pool.length), 1)[0]; out.push({ id: d.id, lv: ((p.mast || {})[d.id] || 0) + 1, iron: 0, mast: 1 }); }
      return out;
    }
    while (out.length < cfg.ABILITY_CHOICES && cand.length) out.push(pickW(cand));
    if (AB.Survival.on(G)) out.forEach(o => AB.Survival.rollCard(G, p, o)); // Выживание: карта-эффект к каждому офферу
    // хотя бы один вариант без железа, если такой есть
    if (out.length && out.every(o => o.iron > Sim.ironOf(G, p))) { const free = cand.find(c => !c.iron); if (free) out[out.length - 1] = free; }
    return out.map(o => ({ id: o.id, lv: o.lv, iron: o.iron, card: o.card }));
  };
  Sim.ensureAbOffers = function (G, p) {
    if (p.ao || (!(p.aq > 0) && PA.due(p) < 0)) return;
    const o = Sim.makeAbOffers(G, p);
    if (!o.length) { p.aq = 0; return; }
    p.ao = o;
  };
  // Сменить варианты боевого навыка за монеты (цена как у умений: 30 → 50 → 70)
  function rerollAbility(G, p) {
    if (!p.ao || p.ao.some(o => o.gift || o.dir)) return;
    const cost = AB.Skills.rerollPrice(p.arr);
    if ((G.coins || 0) < cost) { Sim.msg(G, `Сменить варианты: нужно ${cost} $ (в казне ${Math.floor(G.coins || 0)})`, p.id, '#ff9d7a'); return; }
    const old = JSON.stringify(p.ao);
    let o = Sim.makeAbOffers(G, p);
    for (let k = 0; k < 6 && JSON.stringify(o) === old; k++) o = Sim.makeAbOffers(G, p); // постараться дать другой набор
    G.coins -= cost; p.arr = (p.arr || 0) + 1; p.ao = o;
    Sim.msg(G, `Варианты навыков сменены за ${cost} $`, p.id, '#ffd24a');
  }
  function pickAbility(G, p, i) {
    const o = p.ao && p.ao[i];
    if (!o) return;
    if (o.gift && H.on()) {
      p.gifts = (p.gifts || []).concat(o.id);
      p.ao = null;
      Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: C().HARDCORE.paths[o.id].name, t: 3 });
      Sim.ensureAbOffers(G, p); // дополнительный выбор не тратит обычный
      return;
    }
    if (H.on() && (o.dir || o.tal || o.fus)) { // направление, талант или слияние
      const ok = PA.take(G, p, o);
      if (ok && !o.dir) { p.aq = Math.max(0, p.aq - 1); p.arr = 0; } // выбор направления не тратит уровень
      p.ao = null; Sim.ensureAbOffers(G, p);
      return;
    }
    if (o.mast) { // бонус мастерства
      const d = (C().MASTERY || []).find(q => q.id === o.id); if (!d) return;
      p.mast = p.mast || {}; p.mast[o.id] = (p.mast[o.id] || 0) + 1;
      AB.Skills.recalc(p);
      p.aq = Math.max(0, p.aq - 1); p.ao = null; p.arr = 0;
      Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: `Мастерство: ${d.name} ×${p.mast[o.id]}`, t: 4 });
      Sim.ensureAbOffers(G, p);
      return;
    }
    if (o.iron > Sim.ironOf(G, p)) { Sim.msg(G, `Нужно железа: ${o.iron} (у вас ${Sim.ironOf(G, p)}). Железо — в дальних и скрытых логовах`, p.id, '#ff9d7a'); return; }
    if (o.iron) Sim.spendIron(G, p, o.iron);
    const cur = p.ab.find(a => a.id === o.id);
    // устаревший вариант (уровень навыка уже изменился) — не понижаем, а предлагаем заново
    if (cur && o.lv <= cur.lv) { p.ao = null; Sim.ensureAbOffers(G, p); return; }
    if (cur) cur.lv = Math.min(C().ABILITY_MAX_LEVEL, o.lv); else if (Sim.abLearned(p) < C().ABILITY_MAX) p.ab.push({ id: o.id, lv: 1 });
    if (AB.Survival.on(G)) AB.Survival.takeCard(G, p, o); // Выживание: применить карту оффера
    p.aq = Math.max(0, p.aq - 1); p.ao = null; p.arr = 0;
    if (H.on()) AB.Skills.recalc(p); // навык добавил очко своему направлению
    const def = Sim.abDef(o.id);
    Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: `${def.name}${o.lv > 1 ? ' ур. ' + o.lv : ''}`, t: Math.min(4, o.lv) });
    Sim.ensureAbOffers(G, p);
  }

  function abilities(G, p, dt) {
    if (!p.ab || !p.ab.length) return;
    const cfg = C();
    p.abT = p.abT || {};
    for (const a of p.ab) {
      const def = Sim.abDef(a.id);
      if (!def || def.kind === 'drone') continue;
      const S = Sim.abStats(G, p, def, a.lv);
      if (def.kind === 'orbit') {
        const n = S.n;
        for (let i = 0; i < n; i++) {
          const op = AB.orbitPos(p, i, n, G.clock, def);
          for (const m of G.monsters.slice()) {
            if (m.dying) continue;
            if (AB.dist2(op.x, op.y, m.x, m.y) > (m.r + 12) ** 2) continue;
            m.obT = m.obT || {};
            if ((m.obT[a.id] || 0) > G.clock) continue;
            m.obT[a.id] = G.clock + S.cd;
            hitAb(G, m, S.dmg, p, def, S, Math.atan2(m.y - p.y, m.x - p.x));
          }
        }
        continue;
      }
      if (def.kind === 'aura') {
        p.abT[a.id] = (p.abT[a.id] || 0) - dt;
        if (p.abT[a.id] > 0) continue;
        p.abT[a.id] = 0.5;
        for (const m of G.monsters.slice()) if (!m.dying && AB.dist2(p.x, p.y, m.x, m.y) < (S.radius + m.r) ** 2) { damageMonster(G, m, S.dmg * 0.5, { p, src: 'aura', noProc: true }); abHitFx(G, m, def, 0, p, S.mult); }
        continue;
      }
      let t = (p.abT[a.id] || 0) - dt;
      if (t > 0) { p.abT[a.id] = t; continue; }
      p.abT[a.id] = fireAbility(G, p, def, S, a) ? S.cd : 0.2;
    }
  }

  function fireAbility(G, p, def, S, a) {
    const cfg = C();
    const k = def.kind;
    if (k === 'shield') {
      let any = false;
      for (const q of G.players) {
        if (q.dead || AB.dist2(q.x, q.y, p.x, p.y) > def.radius ** 2) continue;
        const amt = def.amount * (1 + 0.5 * (S.lv - 1)) * (1 + (p.st.structHp || 0) / 200);
        if ((q.sh || 0) < amt * 0.5) any = true;
        q.sh = Math.min(amt * 1.5, (q.sh || 0) + amt);
      }
      if (any) Sim.fx(G, { k: 'shield', x: p.x, y: p.y, r: def.radius });
      return true;
    }
    if (k === 'mine') {
      if (!nearestMonster(G, p.x, p.y, 380, false)) return false;
      G.mines.push({ id: G.nextId++, x: p.x + (rnd() - 0.5) * 20, y: p.y + 8, owner: p.id, dmg: S.dmg, arm: 0.6, r: S.radius, ab: def.id, look: def.look || 'mine', bm: S.mult });
      const mine = G.mines.filter(m => m.owner === p.id && m.ab === def.id);
      if (mine.length > S.n) G.mines.splice(G.mines.indexOf(mine[0]), 1);
      return true;
    }
    if (k === 'turret') {
      if (!nearestMonster(G, p.x, p.y, S.range + 60, false)) return false;
      const own = G.bots.filter(b => b.owner === p.id && b.ab === def.id);
      if (own.length >= S.n) { own.sort((x, y) => x.life - y.life); G.bots.splice(G.bots.indexOf(own[0]), 1); }
      let bx = p.x, by = p.y;
      for (let i = 0; i < 10; i++) { const an = rnd() * TAU, x = p.x + Math.cos(an) * 34, y = p.y + Math.sin(an) * 34; if (AB.freeSpot(G.W, x, y, 12)) { bx = x; by = y; break; } }
      G.bots.push({ id: G.nextId++, x: bx, y: by, owner: p.id, ab: def.id, lv: S.lv, life: def.life, max: def.life, cd: 0.4, a: 0 });
      Sim.fx(G, { k: 'build', x: bx, y: by });
      return true;
    }
    const target = nearestMonster(G, p.x, p.y, k === 'nova' ? S.radius + 20 : k === 'melee' ? S.range + 25 : S.range, false);
    if (!target) return false;
    const ang = Math.atan2(target.y - p.y, target.x - p.x);
    if (!H.on()) p.sa = ang; // в Хардкоре оружие целится само, а замах топора не сбивается
    else if (k !== 'nova' && k !== 'shot') H.aim(G, p, ang);
    if (k === 'shot') {
      const speed = def.speed || 500;
      const d = AB.dist(p.x, p.y, target.x, target.y), tt = d / speed;
      const a0 = def.home ? ang : Math.atan2(target.y + target.vy * tt - p.y, target.x + target.vx * tt - p.x);
      if (H.on()) H.aim(G, p, a0);
      for (let i = 0; i < S.n; i++) {
        const a2 = a0 + (i - (S.n - 1) / 2) * (def.spread || 0.13);
        const life = (S.range * (def.ret ? 1 : 1.3)) / speed;
        G.projs.push({ id: G.nextId++, k: def.pk || 'arrow', x: p.x + Math.cos(a2) * 14, y: p.y + Math.sin(a2) * 14, vx: Math.cos(a2) * speed, vy: Math.sin(a2) * speed,
          dmg: S.dmg, life, life0: life, d0: d, pierce: S.pierce, hit: [], owner: p.id, src: 'weapon', crit: S.crit, cm: S.critMult, ab: def.id, bm: S.mult, home: AB.Survival.on(G) && S._cards && S._cards.home ? 1 : 0 });
      }
      Sim.fx(G, { k: 'shoot', x: p.x, y: p.y, a: a0, w: def.pk });
      return true;
    }
    if (k === 'melee') {
      const half = (def.arc * Math.PI / 180) / 2;
      for (const m of G.monsters.slice()) {
        if (m.dying) continue;
        const d = AB.dist(p.x, p.y, m.x, m.y) - m.r;
        if (d > S.range) continue;
        const am = Math.atan2(m.y - p.y, m.x - p.x);
        if (m === target || Math.abs(AB.angDiff(ang, am)) < half) hitAb(G, m, S.dmg, p, def, S, am);
      }
      Sim.fx(G, { k: 'slash', x: p.x, y: p.y, a: ang, r: S.range, arc: def.arc, look: def.look || '' });
      return true;
    }
    if (k === 'nova') {
      for (const m of G.monsters.slice()) if (!m.dying && AB.dist2(p.x, p.y, m.x, m.y) < (S.radius + m.r) ** 2) hitAb(G, m, S.dmg, p, def, S, Math.atan2(m.y - p.y, m.x - p.x));
      Sim.fx(G, { k: 'nova', x: p.x, y: p.y, r: S.radius, id: def.id });
      return true;
    }
    if (k === 'strike') {
      const dur = def.windup || 0.7;
      if (def.line) {
        for (let i = 1; i <= S.n; i++) G.tele.push({ id: G.nextId++, sh: 'c', x: p.x + Math.cos(ang) * def.line * i, y: p.y + Math.sin(ang) * def.line * i, r: S.radius, t: 0, dur: dur + i * 0.08, dmg: S.dmg, fr: 1, pid: p.id, ab: def.id, crit: S.crit, cm: S.critMult, bm: S.mult, lk: def.lk || 0 });
      } else {
        const cands = G.monsters.filter(m => !m.dying && AB.dist2(p.x, p.y, m.x, m.y) < S.range * S.range);
        for (let i = 0; i < S.n && cands.length; i++) {
          const m = cands.splice(Math.floor(rnd() * cands.length), 1)[0];
          G.tele.push({ id: G.nextId++, sh: 'c', x: m.x + m.vx * dur * 0.6, y: m.y + m.vy * dur * 0.6, r: S.radius, t: 0, dur: dur + i * 0.12, dmg: S.dmg, fr: 1, pid: p.id, ab: def.id, crit: S.crit, cm: S.critMult, bm: S.mult, lk: def.lk || 0 });
        }
      }
      return true;
    }
    if (k === 'chain') {
      const pts = [[p.x, p.y - 10]];
      let cur = target, dmg = S.dmg;
      const hit = new Set();
      for (let i = 0; i <= S.n && cur; i++) {
        hit.add(cur.id); pts.push([cur.x, cur.y]);
        hitAb(G, cur, dmg, p, def, S, Math.atan2(cur.y - p.y, cur.x - p.x));
        dmg *= 0.85;
        let best = null, bd = 150 * 150;
        for (const o of G.monsters) { if (hit.has(o.id) || o.dying) continue; const d2 = AB.dist2(cur.x, cur.y, o.x, o.y); if (d2 < bd) { bd = d2; best = o; } }
        cur = best;
      }
      Sim.fx(G, { k: 'bolt', pts, c: def.look === 'virus' ? 1 : 0, pid: p.id });
      return true;
    }
    if (k === 'beam') {
      const ex = p.x + Math.cos(ang) * S.range, ey = p.y + Math.sin(ang) * S.range;
      for (const m of G.monsters.slice()) {
        if (m.dying) continue;
        const dx = m.x - p.x, dy = m.y - p.y;
        const along = dx * Math.cos(ang) + dy * Math.sin(ang), perp = Math.abs(-dx * Math.sin(ang) + dy * Math.cos(ang));
        if (along > 0 && along < S.range && perp < def.width / 2 + m.r) hitAb(G, m, S.dmg, p, def, S, ang);
      }
      Sim.fx(G, { k: 'beam', x: p.x, y: p.y - 12, x2: ex, y2: ey - 12, w: def.width, look: def.look || 'laser', pid: p.id });
      return true;
    }
    return false;
  }

  // Временные турели и боты навыков
  function updateBots(G, dt) {
    for (let i = G.bots.length - 1; i >= 0; i--) {
      const b = G.bots[i];
      b.life -= dt;
      const p = G.players.find(q => q.id === b.owner);
      if (b.life <= 0 || !p) { G.bots.splice(i, 1); Sim.fx(G, { k: 'sbreak', x: b.x, y: b.y }); continue; }
      b.cd -= dt;
      if (b.cd > 0) continue;
      const def = Sim.abDef(b.ab), S = Sim.abStats(G, p, def, b.lv);
      const t = nearestMonster(G, b.x, b.y - 14, S.range, false);
      if (!t) { b.cd = 0.25; continue; }
      b.cd = S.fireCd || def.fireCd; b.a = Math.atan2(t.y - b.y, t.x - b.x);
      if (def.look === 'bot') {
        hitAb(G, t, S.dmg, p, def, S, b.a);
        Sim.fx(G, { k: 'beam', x: b.x, y: b.y - 18, x2: t.x, y2: t.y - 10, w: 4, look: 'laser' });
      } else {
        shoot(G, b.x, b.y - 14, t, def.look === 'ballista' ? 760 : 620, S.dmg, def.look === 'ballista' ? 'bolt' : 'turret', 'weapon', { owner: p.id, crit: S.crit, cm: S.critMult, ab: b.ab, pierce: def.pierce || 1, bm: S.mult });
        Sim.fx(G, { k: 'shoot', x: b.x, y: b.y, a: b.a, w: 'turret' });
      }
    }
  }

  /* ======================= ПОСТРОЙКИ ======================= */
  function modMult(G, s) { return s && (s.kind === 'wall' || s.kind === 'tower') ? 1 + (G.team.syn_modular || 0) / 100 : 1; }

  function updateStructs(G, dt) {
    const cfg = C(), T = G.team;
    updateBots(G, dt);
    for (let i = G.structs.length - 1; i >= 0; i--) {
      const s = G.structs[i];
      if (s.hp <= 0) { G.structs.splice(i, 1); Sim.fx(G, { k: 'sbreak', x: s.x, y: s.y }); continue; }
      s.cd -= dt;
      const owner = G.players.find(p => p.id === s.owner) || { st: {} };
      if (s.kind === 'shop') { updateShop(G, s, dt); continue; }
      if (s.kind === 'exchange') {
        if (G.debt > 0 || AB.Survival.on(G)) continue; // в Выживании биржа - контракт, не майнит
        s.mineT = (s.mineT || 0) + dt;
        if (s.mineT >= Sim.exRate(s)) {
          s.mineT = 0;
          const n = Sim.exMine(G, s);
          Sim.dropItem(G, 'coin', n, s.x, s.y + s.r + 24, 10);
          Sim.fx(G, { k: 'sold', x: s.x, y: s.y, n });
        }
        continue;
      }
      if (s.kind === 'kiln') { updateKiln(G, s, dt); continue; }
      if (s.kind === 'workshop' || s.kind === 'townhall') continue;
      const modLv = 1 + cfg.MODULE_LEVELS.mult * ((s.ml || 1) - 1);
      if (G.debt > 0) continue;
      if (s.kind === 'turret' || (s.kind === 'tower' && (s.armed || s.mod))) {
        let range, dmg, cdv, speed, src, extra = {};
        if (s.kind === 'turret') {
          const Tt = cfg.TURRET, eng = owner.st.eng || 0;
          range = Tt.range; dmg = Tt.damage + eng * Tt.engScale; cdv = Tt.cooldown; speed = Tt.projSpeed; src = 'turret';
          dmg *= 1 + (owner.st.turretDmg || 0) / 100;
          dmg *= 1 + cfg.CANNON_LEVELS.dmg * ((s.cl || 1) - 1);
          if (s.mod) { dmg *= 1 + cfg.MODULES.turret.dmg * modLv / 100; range *= 1 + cfg.MODULES.turret.range * modLv / 100; cdv /= 1 + (T.syn_compat || 0) / 100; }
          if (owner.st.syn_caliber > 0 && G.structs.some(o => o !== s && o.kind !== 'turret' && AB.dist2(o.x, o.y, s.x, s.y) < 150 * 150)) dmg *= 1 + owner.st.syn_caliber / 100;
        } else if (s.armed) {
          const Cn = cfg.CANNON, eng = (G.players.find(p => p.id === s.armedBy) || owner).st.eng || 0;
          range = Cn.range; dmg = (Cn.damage + eng * Cn.engScale) * (1 + (T.syn_mount || 0) / 100); cdv = Cn.cooldown; speed = Cn.projSpeed; src = 'cannon';
          extra.splash = Cn.splash;
          dmg *= 1 + cfg.CANNON_LEVELS.dmg * ((s.cl || 1) - 1);
          if (s.mod) { dmg *= 1 + cfg.MODULES.turret.dmg * modMult(G, s) * modLv / 100; range *= 1 + cfg.MODULES.turret.range * modLv / 100; cdv /= 1 + (T.syn_compat || 0) / 100; }
        } else {
          const Lz = cfg.MODULES.tower, prog = G.players.find(p => p.id === s.modBy) || owner;
          range = Lz.range; dmg = (Lz.damage + (prog.st.eng || 0) * Lz.engScale) * modMult(G, s) * modLv; cdv = Lz.cooldown; speed = 900; src = 'laser';
        }
        if (s.kind === 'tower') range *= 1 + cfg.TOWER_LEVELS.range * ((s.tl || 1) - 1);
        if (s.kind === 'turret') {
          if (Sim.hasMod(s, 'rapid')) { cdv /= 1.5; dmg *= 0.75; }
          if (Sim.hasMod(s, 'heavy')) { dmg *= 1.8; cdv *= 1.3; }
          if (Sim.hasMod(s, 'inc')) extra.ign = 6 * (1 + cfg.STRUCT_DMG_PER_NIGHT * (G.day - 1));
        }
        if (G.structs.some(o => o !== s && o.kind === 'tower' && Sim.hasMod(o, 'look') && AB.dist2(o.x, o.y, s.x, s.y) < 180 * 180)) range *= 1.25;
        dmg *= 1 + cfg.STRUCT_DMG_PER_NIGHT * (G.day - 1);
        range *= 1 + (T.syn_targeting || 0) / 100;
        if (s.cd <= 0) {
          const t = nearestMonster(G, s.x, s.y - 20, range, src === 'laser' && T.syn_scope > 0);
          if (t) {
            s.cd = cdv; s.a = Math.atan2(t.y - s.y, t.x - s.x);
            const crit = rnd() * 100 < (T.syn_targeting || 0) / 2;
            shoot(G, s.x, s.y - (s.kind === 'tower' ? 34 : 14), t, speed, dmg * (crit ? 2 : 1), src, src, Object.assign(extra, { crit: 0 }));
            Sim.fx(G, { k: 'shoot', x: s.x, y: s.y, a: s.a, w: src });
          } else s.cd = 0.25;
        }
      }
    }
    // мины
    for (let i = G.mines.length - 1; i >= 0; i--) {
      const mn = G.mines[i];
      mn.arm -= dt;
      if (mn.arm > 0) continue;
      const trig = G.monsters.find(m => !m.dying && AB.dist2(mn.x, mn.y, m.x, m.y) < (C().MINE.trigger + m.r) ** 2);
      if (trig) {
        G.mines.splice(i, 1);
        const own = G.players.find(p => p.id === mn.owner), def = mn.ab ? Sim.abDef(mn.ab) : null;
        if (def && def.look === 'trap') {
          // капкан: урон и остановка одному врагу
          damageMonster(G, trig, mn.dmg, { p: own, src: 'weapon', noProc: false });
          abHitFx(G, trig, def, mn.dmg, own, mn.bm);
          Sim.fx(G, { k: 'trap', x: mn.x, y: mn.y });
        } else explode(G, mn.x, mn.y, mn.r || C().MINE.radius, mn.dmg, own, null, 'mine');
      }
    }
  }

  // Лавка: принимает товары, медленно продаёт, выдаёт монеты владельцу
  function updateShop(G, s, dt) {
    const cfg = C(), SH = cfg.SHOP;
    if (AB.Survival.on(G)) return; // в Выживании лавка - контракт: не принимает и не продаёт товары
    s.stock = s.stock || []; s.sellT = s.sellT || 0;
    // шкуры из кладовой лавка забирает сама, без игрока рядом (их сдают у лесопилки)
    if (SH.prices.hide && (G.store.hides || 0) > 0 && s === G.structs.find(q => q.kind === 'shop')) {
      const nh = G.store.hides; G.store.hides = 0;
      for (let i = 0; i < nh; i++) s.stock.push('hide');
      Sim.msg(G, `Лавка забрала шкуры из кладовой: ×${nh}`, -1, '#ffd24a');
    }
    for (const p of G.players) {
      if (p.dead || AB.dist2(p.x, p.y, s.x, s.y) > SH.depositRadius ** 2) continue;
      const got = [];
      let foodLeft = Object.keys(SH.prices).filter(k => cfg.FOOD[k]).reduce((a, k) => a + (p.inv[k] || 0), 0);
      for (const k in SH.prices) {
        let n = p.inv[k] || 0;
        if (cfg.FOOD[k]) n = Math.max(0, Math.min(n, foodLeft - SH.keepFood));
        if (n <= 0) continue;
        if (cfg.FOOD[k]) foodLeft -= n;
        for (let i = 0; i < n; i++) s.stock.push(k);
        p.inv[k] -= n;
        got.push(`${AB.itemName(k).toLowerCase()} ×${n}`);
      }
      if (got.length) { Sim.msg(G, `В лавку: ${got.join(', ')}`, p.id, '#ffd24a'); Sim.fx(G, { k: 'rustle', x: s.x, y: s.y }); }
    }
    if (!s.stock.length) { s.sellT = 0; return; }
    s.sellT += dt;
    if (s.sellT >= Sim.shopSellTime(s)) {
      s.sellT = 0;
      const it = s.stock.shift(), n = Sim.shopPrice(s, it);
      for (let i = 0; i < n; i++) { const a = rnd() * TAU, r = 10 + rnd() * 14; G.drops.push({ id: G.nextId++, k: 'coin', x: s.x + Math.cos(a) * r, y: s.y + s.r + 22 + Math.sin(a) * r * 0.4, t: 0, age: 0 }); }
      Sim.fx(G, { k: 'sold', x: s.x, y: s.y, n });
    }
  }

  /* ======================= МОНСТРЫ ======================= */
  function updateMonsters(G, dt) {
    const cfg = C(), W = G.W, T = G.team;
    const list = G.monsters;
    // сетка для расталкивания: раньше каждый монстр сверялся со всеми (O(n²) - треть времени шага).
    // Ячейка - два наибольших радиуса + запас на движение за шаг, поэтому соседи из 3x3 ячеек - все, кто может касаться
    let maxR = 0; for (const m of list) if (m.r > maxR) maxR = m.r;
    const cell = maxR * 2 + 40, grid = new Map();
    for (const m of list) { const k = Math.floor(m.x / cell) * 4096 + Math.floor(m.y / cell); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(m); }
    const fenceDps = T.syn_fence || 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      if (!m) continue;
      const def = AB.monDef(m.type);
      m.hurt = Math.max(0, m.hurt - dt);
      m.atkCd -= dt; m.bladeT -= dt; m.mark = Math.max(0, m.mark - dt); m.slowT -= dt;
      if (m.dying) { m.dying -= dt; if (m.dying <= 0) { list.splice(i, 1); Sim.fx(G, { k: 'die', x: m.x, y: m.y, t: m.type }); } continue; }
      if (m.burn) {
        m.burn.t -= dt; m.burn.tick -= dt;
        if (m.burn.tick <= 0) { m.burn.tick = 0.5; damageMonster(G, m, m.burn.dps * 0.5, { p: G.players.find(p => p.id === m.burn.p), src: 'burn', noProc: true }); if (m.dead) continue; }
        if (m.burn && m.burn.t <= 0) m.burn = null;
      }
      if (AB.Survival.on(G)) { AB.Survival.affixTick(G, m, dt); if (m.dead) continue; } // тик аффиксов элиты
      if (H.on() && m.kx) { PA.fly(G, m, dt); if (m.dead) continue; }
      if (m.stunT > 0) { m.stunT -= dt; m.vx = 0; m.vy = 0; continue; } // оглушение (карта навыка)
      if (m.sum !== undefined) { // подмога: живёт недолго и уходит вместе со своим боссом
        m.life -= dt;
        if (m.life <= 0 || !list.some(q => q.id === m.sum && !q.dying)) { m.dying = 0.8; continue; }
      }
      if (m.boss || m.es) summonTick(G, m, dt);
      if (m.boss) { if (H.on()) H.boss(G, m, dt); else bossAI(G, m, dt); continue; }
      const np = nearestPlayer(G, m.x, m.y);
      m.spCd -= dt;
      if (H.on() && (m.wu > 0 || m.rec > 0)) { H.melee(G, m, dt); continue; }
      if (m.sp) { specialStep(G, m, dt); continue; }
      const frozen = AB.Survival.on(G) && (m.wu > 0 || m.rec > 0); // Выживание: замах/восстановление - монстр стоит
      let tx = null, ty = null, sp = m.speed * (m.slowT > 0 ? 1 - m.slowPct / 100 : 1) * (AB.WX ? AB.WX.speed * AB.WX.monSpeed : 1) * (frozen ? 0 : 1);
      const sp0 = sp;
      let march = null; // строй группы (Хардкор)
      let sight = def.sight * (G.isNight ? 1.3 : 1) * (AB.WX ? AB.WX.sight : 1);
      if (m.hunter) sight = 1200;
      if (H.on() && m.guard && m.st !== 'chase') sight = Math.min(sight, cfg.HARDCORE.sight);
      if (m.guard) {
        const hd = AB.dist(m.x, m.y, m.home.x, m.home.y);
        if (m.st === 'return') { if (hd < 60) m.st = 'idle'; }
        else if (hd > cfg.GUARD_LEASH) m.st = 'return';
      }
      if (m.st !== 'return' && np) {
        if (np.d < sight) { m.st = 'chase'; m.lostT = 0; }
        else if (m.st === 'chase' && np.d > sight * 1.7) {
          if (m.lostT <= 0) m.lostT = cfg.GUARD_HUNT_TIME;
          m.lostT -= dt;
          if (m.lostT <= 0) m.st = 'idle';
        }
      } else if (!np && m.st === 'chase') m.st = 'idle';

      if (m.st === 'chase' && np) {
        tx = np.p.x; ty = np.p.y;
        if (def.ranged) {
          const R = def.ranged;
          m.shotCd -= dt;
          if (np.d < R.range * 0.55) { tx = m.x + (m.x - np.p.x); ty = m.y + (m.y - np.p.y); sp *= 0.8; }
          else if (np.d < R.range) { tx = null; m.a = Math.atan2(np.p.y - m.y, np.p.x - m.x); }
          if (np.d < R.range && m.shotCd <= 0 && AB.losClear(G, m.x, m.y, np.p.x, np.p.y)) {
            m.shotCd = R.cd; m.atk = 0.3;
            const a = Math.atan2(np.p.y - m.y, np.p.x - m.x);
            G.eprojs.push({ x: m.x, y: m.y - 10, vx: Math.cos(a) * R.speed, vy: Math.sin(a) * R.speed, dmg: m.dmg, life: R.range * 1.4 / R.speed, src: m.id, lk: R.look || 0 });
          }
        }
      } else if (m.st === 'return') { tx = m.home.x; ty = m.home.y; sp *= 1.1; }
      else {
        // бродит: идёт к точке, останавливается, осматривается
        m.wT -= dt;
        if (m.pause > 0) { m.pause -= dt; if (rnd() < dt * 0.8) m.hd += (rnd() - 0.5) * 1.2; }
        else if (m.wT <= 0 || AB.dist2(m.x, m.y, m.wx, m.wy) < 200) {
          if (m.wT > -50 && AB.dist2(m.x, m.y, m.wx, m.wy) < 200) { const P = cfg.MONSTER_IDLE_PAUSE; m.pause = P[0] + rnd() * (P[1] - P[0]); }
          m.wT = 4 + rnd() * 4;
          const a = m.hd + (rnd() - 0.5) * 2.4, d = 60 + rnd() * (m.guard ? 100 : 180);
          m.wx = (m.guard ? m.home.x : m.x) + Math.cos(a) * d; m.wy = (m.guard ? m.home.y : m.y) + Math.sin(a) * d;
        }
        if (m.pause <= 0) { tx = m.wx; ty = m.wy; sp *= 0.38; }
      }
      if (H.on() && m.sq && m.st !== 'return') {
        march = H.march(G, m, np, def.ranged ? def.ranged.range : 0);
        if (march) { if (march.x !== undefined) { tx = march.x; ty = march.y; sp = sp0 * march.k; } else sp *= march.k; }
      }
      // суперудар монстра (с подсказкой на земле)
      const SP = cfg.MONSTER_SPECIALS[m.type];
      if (SP && m.st === 'chase' && np) {
        if (np.d > m.r + cfg.PLAYER_RADIUS + 10) m.chaseT += dt; else m.chaseT = 0;
        if (m.spCd <= 0 && !frozen && m.chaseT >= (SP.chaseTime || 0) && np.d >= SP.minDist && np.d <= SP.maxDist) { startSpecial(G, m, np.p, SP); continue; } // в замах особый приём не начинается
      } else m.chaseT = 0;
      if (def.fearFire) {
        for (const f of G.fires) {
          if (f.fuel <= 0) continue;
          const lr = AB.fireLight(f) * 0.85, d = AB.dist(m.x, m.y, f.x, f.y);
          if (d < lr) {
            tx = m.x + (m.x - f.x); ty = m.y + (m.y - f.y); sp = m.speed * 1.2;
            if (f.mod) damageMonster(G, m, cfg.MODULES.fire.shadeDps * dt, { src: 'burn', noProc: true });
            break;
          }
        }
        if (m.dead) continue;
      }
      if (frozen) sp = 0; // замах сильнее страха огня и прочих смен направления
      // плавное движение: поворот с ограниченной скоростью, разгон, вилянье, обход препятствий
      let want = 0, da = m.hd;
      if (tx !== null) {
        const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy);
        const slot = march && march.x !== undefined;
        const stopD = slot ? 3 : m.st === 'chase' ? m.r + cfg.PLAYER_RADIUS + 2 : 4;
        da = Math.atan2(dy, dx);
        if (d > stopD) {
          const weave = (march ? 0 : cfg.MONSTER_WEAVE) * (m.st === 'chase' ? Math.min(1, d / 150) : 1.5);
          da += Math.sin(G.clock * 2.3 + m.phase) * weave;
          if (m.stuck > 0) { da += m.side * 1.1; m.stuck -= dt; }
          da = avoid(G, m, da);
          want = sp;
        }
      }
      const diff = AB.angDiff(m.hd, da), maxT = cfg.MONSTER_TURN_RATE * dt * (def.speed > 120 ? 1.3 : 1);
      m.hd += AB.clamp(diff, -maxT, maxT);
      const turnK = 1 - Math.min(0.6, Math.abs(diff) / Math.PI * 0.8);
      m.cs += (want * turnK - m.cs) * Math.min(1, cfg.MONSTER_ACCEL * dt);
      let mvx = Math.cos(m.hd) * m.cs * dt, mvy = Math.sin(m.hd) * m.cs * dt;
      m.a = m.hd;
      separate(m, grid, cell, (dx, dy) => { mvx += dx; mvy += dy; });
      const ox = m.x, oy = m.y;
      const r = AB.resolveCollision(W, m.x + mvx, m.y + mvy, m.r);
      m.x = r[0]; m.y = r[1];
      // постройки не пускают монстров; упёршись — ломают
      for (const s of G.structs) {
        const dx = m.x - s.x, dy = m.y - s.y, rr = m.r + s.r, d = Math.hypot(dx, dy);
        if (d < rr + 4 && d > 0.01) {
          if (d < rr) { m.x = s.x + dx / d * rr; m.y = s.y + dy / d * rr; }
          if (s.kind === 'wall' && (Sim.hasMod(s, 'spikes') || Sim.hasMod(s, 'wire'))) {
            m.spikeT = (m.spikeT || 0) - dt;
            if (m.spikeT <= 0) {
              m.spikeT = 0.5;
              if (Sim.hasMod(s, 'wire')) { m.slowT = 1; m.slowPct = Math.max(m.slowPct || 0, 40); }
              else damageMonster(G, m, 5 * (1 + cfg.STRUCT_DMG_PER_NIGHT * (G.day - 1)), { src: 'fence', noProc: true });
            }
          }
          if (s.kind === 'wall' && (s.mod || fenceDps > 0)) {
            const own = G.players.find(p => p.id === s.modBy) || { st: {} };
            const dps = (s.mod ? (cfg.MODULES.wall.damage + (own.st.eng || 0) * cfg.MODULES.wall.engScale) * modMult(G, s) * (1 + cfg.MODULE_LEVELS.mult * ((s.ml || 1) - 1)) : 0) + fenceDps;
            m.fenceT = (m.fenceT || 0) - dt;
            if (m.fenceT <= 0) { m.fenceT = 0.5; m.slowT = 1; m.slowPct = Math.max(m.slowPct || 0, cfg.MODULES.wall.slow); damageMonster(G, m, dps * 0.5, { src: 'fence', noProc: true }); Sim.fx(G, { k: 'zap', x: (m.x + s.x) / 2, y: (m.y + s.y) / 2 }); }
          }
          if (m.st === 'chase' && m.atkCd <= 0 && (!np || np.d > m.r + cfg.PLAYER_RADIUS + 10)) { m.atkCd = def.attackCd; m.atk = 0.25; s.hp -= m.dmg; Sim.fx(G, { k: 'shit', x: s.x, y: s.y }); }
        }
      }
      if (m.dead) continue;
      const moved = Math.hypot(m.x - ox, m.y - oy), wantMv = Math.hypot(mvx, mvy);
      if (wantMv > 0.5 && moved < wantMv * 0.35 && m.stuck <= 0) { m.stuck = 0.6; m.side = rnd() < 0.5 ? 1 : -1; }
      m.vx = (m.x - ox) / Math.max(dt, 0.001); m.vy = (m.y - oy) / Math.max(dt, 0.001);
      if (np && m.st === 'chase' && !def.ranged) {
        if (AB.Survival.on(G)) AB.Survival.tryAttack(G, m, np, dt); // Выживание: замах, удар по позе (js/survival.js)
        else if (np.d < m.r + cfg.PLAYER_RADIUS + 8 && m.atkCd <= 0) {
          if (H.on()) {
            m.hd = m.a = Math.atan2(np.p.y - m.y, np.p.x - m.x);
            m.wu = m.wuMax = m.es || m.type === 'brute' || m.type === 'bear' ? cfg.HARDCORE.heavyWind : cfg.HARDCORE.wind;
          } else {
            m.atkCd = def.attackCd; m.atk = 0.25; m.chaseT = 0;
            damagePlayer(G, np.p, m.dmg, m);
          }
        }
        if (m.dead) continue;
      }
      m.atk = Math.max(0, (m.atk || 0) - dt);
      if (!m.guard) {
        let far = true;
        for (const p of G.players) if (AB.dist2(m.x, m.y, p.x, p.y) < cfg.DESPAWN_DIST ** 2) { far = false; break; }
        if (far) list.splice(i, 1);
      }
    }
  }

  // Поиск свободного направления (обход деревьев, камней, воды, построек)
  function blockedAt(G, x, y, r) {
    if (!AB.freeSpot(G.W, x, y, r)) return true;
    for (const s of G.structs) if (AB.dist2(x, y, s.x, s.y) < (s.r + r) ** 2) return true;
    return false;
  }
  function avoid(G, m, a) {
    const look = m.r + 18;
    const ok = (ang) => !blockedAt(G, m.x + Math.cos(ang) * look, m.y + Math.sin(ang) * look, m.r * 0.7);
    if (ok(a)) return a;
    for (const off of [0.5, 1.0, 1.5, 2.1]) {
      if (ok(a + off * m.side)) return a + off * m.side;
      if (ok(a - off * m.side)) { m.side = -m.side; return a + off * m.side; }
    }
    return a;
  }

  // ---------- Суперудары монстров ----------
  function startSpecial(G, m, target, S) {
    const a = Math.atan2(target.y - m.y, target.x - m.x);
    m.sp = { ph: 'wind', t: 0, a, S, hit: false };
    m.act = { k: S.kind }; m.hd = a; m.a = a; m.cs = 0; m.vx = 0; m.vy = 0;
    const dmg = m.dmg * S.dmgMult;
    const T = (o) => G.tele.push(Object.assign({ id: G.nextId++, t: 0, dur: S.windup, owner: m.id, dmg, fr: 0 }, o));
    if (S.kind === 'lunge') T({ sh: 'l', x: m.x, y: m.y, a, len: S.distance + m.r, w: S.width, warn: 1, dmg: 0 });
    else if (S.kind === 'cone') T({ sh: 'k', x: m.x, y: m.y, a, len: S.length + m.r, w: (S.angle / 2) * Math.PI / 180 });
    else if (S.kind === 'nova') T({ sh: 'c', x: m.x, y: m.y, r: S.radius, slow: S.slow, slowTime: S.slowTime, sn: S.name });
    else if (S.kind === 'smash') T({ sh: 'c', x: m.x + Math.cos(a) * (m.r + S.radius * 0.55), y: m.y + Math.sin(a) * (m.r + S.radius * 0.55), r: S.radius });
    else if (S.kind === 'target') T({ sh: 'c', x: target.x, y: target.y, r: S.radius, slow: S.slow, slowTime: S.slowTime, sn: S.name });
    else if (S.kind === 'volley') {
      for (let i = 0; i < S.count; i++) {
        const ang = rnd() * TAU, off = i === 0 ? 0 : S.spread * (0.5 + rnd() * 0.5);
        T({ sh: 'c', x: target.x + Math.cos(ang) * off, y: target.y + Math.sin(ang) * off, r: S.radius, dur: S.windup + i * 0.15, slow: S.slow, slowTime: S.slowTime, sn: S.name });
      }
    }
    Sim.fx(G, { k: 'windup', x: m.x, y: m.y });
  }
  function specialStep(G, m, dt) {
    const cfg = C(), g = m.sp, S = g.S;
    g.t += dt;
    const ox = m.x, oy = m.y;
    const finish = () => { m.sp = null; m.act = null; m.spCd = S.cooldown * (0.8 + rnd() * 0.4); m.chaseT = 0; m.cs = m.speed * 0.3; };
    if (S.kind === 'lunge') {
      if (g.ph === 'wind') {
        if (g.t >= S.windup) { g.ph = 'leap'; g.t = 0; m.act = null; Sim.fx(G, { k: 'leap', x: m.x, y: m.y }); }
      } else if (g.ph === 'leap') {
        const sp = S.distance / S.time;
        const r = AB.resolveCollision(G.W, m.x + Math.cos(g.a) * sp * dt, m.y + Math.sin(g.a) * sp * dt, m.r);
        m.x = r[0]; m.y = r[1];
        const moved = Math.hypot(m.x - ox, m.y - oy);
        if (!g.hit) for (const p of G.players) {
          if (p.dead) continue;
          if (AB.dist2(m.x, m.y, p.x, p.y) < (m.r + cfg.PLAYER_RADIUS + 4) ** 2) { g.hit = true; m.atk = 0.3; damagePlayer(G, p, m.dmg * S.dmgMult, m); break; }
        }
        if (m.dead) return;
        if (g.t >= S.time || moved < sp * dt * 0.3) { g.ph = 'rec'; g.t = 0; }
      } else if (g.t >= S.recover) finish();
    } else {
      if (g.t >= S.windup - 0.1) m.atk = 0.3;
      if (g.t >= S.windup + (S.kind === 'volley' ? S.count * 0.15 : 0) + 0.3) finish();
    }
    m.vx = (m.x - ox) / Math.max(dt, 0.001); m.vy = (m.y - oy) / Math.max(dt, 0.001);
    m.atk = Math.max(0, (m.atk || 0) - dt);
  }

  function separate(m, grid, cell, add) {
    const cx = Math.floor(m.x / cell), cy = Math.floor(m.y / cell);
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
      const list = grid.get(gx * 4096 + gy);
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        const o = list[j];
        if (o === m) continue;
        const dx = m.x - o.x, dy = m.y - o.y, rr = m.r + o.r;
        if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
        const d = Math.hypot(dx, dy);
        if (d < rr && d > 0.01) { const push = (rr - d) * (o.boss ? 0.9 : 0.5); add((dx / d) * push, (dy / d) * push); }
      }
    }
  }

  /* ======================= БОССЫ ======================= */
  // Босс зовёт подмогу
  function summonTick(G, m, dt) {
    const S = C().BOSS_SUMMON;
    if (!S) return;
    const E = m.es ? Object.assign({}, S, S.elite) : S;
    const engaged = G.players.some(p => !p.dead && AB.dist2(p.x, p.y, m.x, m.y) < S.engage * S.engage);
    if (!engaged) return;
    if (m.sumT === undefined) m.sumT = E.first;
    m.sumT -= dt;
    if (m.sumT > 0) return;
    m.sumT = E.every * (0.85 + rnd() * 0.3);
    const alive = G.monsters.filter(q => q.sum === m.id && !q.dying).length;
    let n = Math.min(E.n, E.max - alive);
    if (n <= 0) return;
    let pool = m.boss ? S.types[m.type] : null;
    if (!pool) { const s = G.W.sites.find(q => q.id === m.site); const K = s && (C().SITE_KINDS[s.kind] || C().SITE_KINDS.ruins); pool = K ? K.packs[s.tier].flat().filter(t => t !== m.type) : ['wolf']; if (!pool.length) pool = ['wolf']; }
    const lv = Math.max(1, (m.lv || G.day) - S.lvDrop);
    for (let k = 0; k < n; k++) {
      const a = rnd() * TAU, d = m.r + 40 + rnd() * 30;
      let x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d;
      if (!AB.freeSpot(G.W, x, y, 12)) { x = m.x; y = m.y + m.r + 20; }
      const q = Sim.spawnMonster(G, pool[Math.floor(rnd() * pool.length)], x, y, false, 0, 1, lv);
      q.nodrop = true; q.sum = m.id; q.life = S.life; q.hunter = true; q.st = 'chase'; q.xpk = 0;
    }
    Sim.fx(G, { k: 'howl', x: m.x, y: m.y });
    if (!m.sumMsg) { m.sumMsg = 1; Sim.msg(G, `${m.boss ? C().BOSSES[m.type].name : (m.en || 'Босс лагеря')} зовёт подмогу! С неё ничего не выпадает`, -1, '#ff9d7a'); }
  }
  function bossAI(G, m, dt) {
    const cfg = C(), def = cfg.BOSSES[m.type], MV = cfg.BOSS_MOVES;
    const np = nearestPlayer(G, m.x, m.y);
    m.atk = Math.max(0, (m.atk || 0) - dt);
    if (m.act) {
      const a = m.act;
      a.t += dt;
      if (a.k === 'charge' && a.t >= a.wind) {
        const k = Math.min(1, (a.t - a.wind) / MV.charge.dash);
        const nx = AB.lerp(a.sx, a.ex, k), ny = AB.lerp(a.sy, a.ey, k);
        m.x = AB.clamp(nx, m.r, G.W.size - m.r); m.y = AB.clamp(ny, m.r, G.W.size - m.r);
        if (k >= 1) { const r = AB.resolveCollision(G.W, m.x, m.y, m.r); m.x = r[0]; m.y = r[1]; }
      }
      if (a.t >= a.dur) { m.act = null; m.atkCd = cfg.BOSS_ATTACK_PAUSE; }
      m.vx = 0; m.vy = 0;
      return;
    }
    if (!np) return;
    const dx = np.p.x - m.x, dy = np.p.y - m.y;
    m.a = Math.atan2(dy, dx);
    // выбор приёма
    if (m.atkCd <= 0) {
      const moves = def.attacks.filter(k => np.d <= MV[k].reach);
      if (moves.length) { startMove(G, m, moves[Math.floor(rnd() * moves.length)], np); return; }
    }
    const sp = m.speed * (m.slowT > 0 ? 1 - Math.min(40, m.slowPct) / 100 : 1);
    let mvx = 0, mvy = 0;
    if (np.d > m.r + 20) { mvx = Math.cos(m.a) * sp * dt; mvy = Math.sin(m.a) * sp * dt; }
    const ox = m.x, oy = m.y;
    const r = AB.resolveCollision(G.W, m.x + mvx, m.y + mvy, m.r * 0.6);
    m.x = r[0]; m.y = r[1];
    // босс ломает постройки на пути
    for (const s of G.structs) if (AB.dist2(m.x, m.y, s.x, s.y) < (m.r + s.r) ** 2) { s.hp -= m.dmg * dt; }
    m.vx = (m.x - ox) / Math.max(dt, 0.001); m.vy = (m.y - oy) / Math.max(dt, 0.001);
    if (np.d < m.r + cfg.PLAYER_RADIUS + 6 && m.atkCd <= 0) { m.atkCd = 0.8; m.atk = 0.2; damagePlayer(G, np.p, m.contact, m); }
  }

  function tele(G, m, o) { if (AB.Survival.on(G)) return; G.tele.push(Object.assign({ id: G.nextId++, t: 0, owner: m.id, dmg: m.dmg, fr: 0 }, o)); } // в Выживании зон на земле нет - только поза

  function startMove(G, m, k, np) {
    const cfg = C(), MV = cfg.BOSS_MOVES[k];
    const act = { k, t: 0, dur: MV.windup + 0.25 };
    m.atk = MV.windup;
    if (k === 'slam') tele(G, m, { sh: 'c', x: np.p.x, y: np.p.y, r: MV.radius, dur: MV.windup });
    else if (k === 'stomp') tele(G, m, { sh: 'c', x: m.x, y: m.y, r: MV.radius, dur: MV.windup });
    else if (k === 'charge') {
      const a = Math.atan2(np.p.y - m.y, np.p.x - m.x);
      act.sx = m.x; act.sy = m.y; act.ex = m.x + Math.cos(a) * MV.length; act.ey = m.y + Math.sin(a) * MV.length;
      act.wind = MV.windup; act.dur = MV.windup + MV.dash + 0.2;
      tele(G, m, { sh: 'l', x: m.x, y: m.y, a, len: MV.length, w: MV.width, dur: MV.windup });
    } else if (k === 'howl') {
      Sim.fx(G, { k: 'howl', x: m.x, y: m.y });
      for (let i = 0; i < MV.wolves; i++) {
        const a = rnd() * TAU;
        const w = Sim.spawnMonster(G, 'wolf', m.x + Math.cos(a) * 60, m.y + Math.sin(a) * 60, false, 0, 1, m.lv);
        w.hunter = true; w.st = 'chase'; w.nodrop = true; w.sum = m.id; w.life = C().BOSS_SUMMON ? C().BOSS_SUMMON.life : 45; w.xpk = 0;
      }
    } else if (k === 'hex') {
      for (const p of G.players) {
        if (p.dead) continue;
        tele(G, m, { sh: 'c', x: p.x, y: p.y, r: MV.radius, dur: MV.windup });
        for (let j = 0; j < MV.extra; j++) { const a = rnd() * TAU; tele(G, m, { sh: 'c', x: p.x + Math.cos(a) * 110, y: p.y + Math.sin(a) * 110, r: MV.radius, dur: MV.windup + 0.2 }); }
      }
    } else if (k === 'blink') {
      Sim.fx(G, { k: 'blink', x: m.x, y: m.y });
      for (let t = 0; t < 20; t++) {
        const a = rnd() * TAU, x = np.p.x + Math.cos(a) * 230, y = np.p.y + Math.sin(a) * 230;
        if (AB.freeSpot(G.W, x, y, m.r)) { m.x = x; m.y = y; break; }
      }
      Sim.fx(G, { k: 'blink', x: m.x, y: m.y });
    } else if (k === 'cone') {
      const a = Math.atan2(np.p.y - m.y, np.p.x - m.x);
      tele(G, m, { sh: 'k', x: m.x, y: m.y, a, len: MV.length, w: (MV.angle / 2) * Math.PI / 180, dur: MV.windup });
    } else if (k === 'quake') {
      const a = Math.atan2(np.p.y - m.y, np.p.x - m.x);
      for (let i = 1; i <= MV.count; i++) tele(G, m, { sh: 'c', x: m.x + Math.cos(a) * MV.step * i, y: m.y + Math.sin(a) * MV.step * i, r: MV.radius, dur: MV.windup + i * MV.delay });
      act.dur = MV.windup + MV.count * MV.delay + 0.2;
    }
    m.act = act;
  }

  function inShape(t, x, y, pad) {
    if (t.sh === 'c') return AB.dist2(x, y, t.x, t.y) < (t.r + pad) ** 2;
    const dx = x - t.x, dy = y - t.y;
    if (t.sh === 'l') {
      const along = dx * Math.cos(t.a) + dy * Math.sin(t.a), perp = Math.abs(-dx * Math.sin(t.a) + dy * Math.cos(t.a));
      return along > -pad && along < t.len + pad && perp < t.w / 2 + pad;
    }
    if (t.sh === 'k') return Math.hypot(dx, dy) < t.len + pad && Math.abs(AB.angDiff(t.a, Math.atan2(dy, dx))) < t.w;
    return false;
  }
  AB.inShape = inShape;

  function updateTele(G, dt) {
    for (let i = G.tele.length - 1; i >= 0; i--) {
      const t = G.tele[i];
      if (!t) continue; // список могли пересобрать (босс погиб от предыдущего удара)
      t.t += dt;
      if (t.t < t.dur) continue;
      G.tele.splice(i, 1);
      if (t.warn) continue;
      Sim.fx(G, { k: 'strike', sh: t.sh, x: t.x, y: t.y, r: t.r, a: t.a, len: t.len, w: t.w, fr: t.fr, lk: t.lk });
      if (t.fr) {
        const p = G.players.find(q => q.id === t.pid);
        const def = t.ab ? Sim.abDef(t.ab) : null;
        for (const m of G.monsters.slice()) if (!m.dying && inShape(t, m.x, m.y, m.r)) {
          const c = t.crit > 0 && rnd() * 100 < t.crit;
          damageMonster(G, m, t.dmg * (c ? t.cm : 1), { p, src: 'meteor', noProc: true, crit: c, ang: Math.atan2(m.y - t.y, m.x - t.x), el: t.el, sp: t.el ? 1 : 0, kb: t.kb });
          if (def) {
            abHitFx(G, m, def, t.dmg, p, t.bm);
            if (AB.Survival.on(G) && t.ab) { const cc = AB.Survival.cardsOf(p, t.ab); if (cc) AB.Survival.hitMods(G, m, t.dmg * (c ? t.cm : 1), p, { _cards: cc }); }
          }
        }
      } else {
        const src = G.monsters.find(m => m.id === t.owner);
        if (t.zn) H.leave(G, t);
        for (const p of G.players) if (!p.dead && inShape(t, p.x, p.y, C().PLAYER_RADIUS * 0.6)) {
          if (src && src.boss && !(p.evadeEnd > G.clock)) src.landed = G.clock;
          damagePlayer(G, p, t.dmg, src);
          if (t.slow && !(H.on() && p.evadeEnd > G.clock)) { if (!(p.slowT > 0)) Sim.msg(G, `${t.sn || 'Паутина'}: скорость снижена`, p.id, '#dfe8ee'); p.slowT = t.slowTime; p.slowPct = t.slow; }
        }
        for (const s of G.structs) if (inShape(t, s.x, s.y, s.r)) s.hp -= t.dmg * 0.7;
      }
    }
  }

  /* ======================= СНАРЯДЫ ======================= */
  function updateProjectiles(G, dt) {
    const W = G.W, T = G.team;
    for (let i = G.projs.length - 1; i >= 0; i--) {
      const pr = G.projs[i];
      // самонаведение
      if (pr.ab) {
        const def = Sim.abDef(pr.ab);
        if (def && (def.home || pr.home)) {
          const turn = def.home || 3; // самонаведение карты: чуть медленнее врождённого
          const t = nearestMonster(G, pr.x, pr.y, 260, false);
          if (t) {
            const sp = Math.hypot(pr.vx, pr.vy), cur = Math.atan2(pr.vy, pr.vx), want = Math.atan2(t.y - pr.y, t.x - pr.x);
            const na = cur + AB.clamp(AB.angDiff(cur, want), -turn * dt, turn * dt);
            pr.vx = Math.cos(na) * sp; pr.vy = Math.sin(na) * sp;
          }
        }
        // бумеранг: на полпути поворачивает к хозяину
        if (def && def.ret) {
          const own = G.players.find(q => q.id === pr.owner);
          if (!pr.back && pr.life < pr.life0 * 0.5) { pr.back = true; pr.hit = []; }
          if (pr.back && own) {
            const sp = Math.hypot(pr.vx, pr.vy), d = AB.dist(pr.x, pr.y, own.x, own.y);
            pr.vx = (own.x - pr.x) / (d || 1) * sp; pr.vy = (own.y - pr.y) / (d || 1) * sp; pr.life = 1;
            if (d < 18) { G.projs.splice(i, 1); continue; }
          }
        }
      }
      const px0 = pr.x, py0 = pr.y;
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
      let dead = pr.life <= 0;
      pr.trav = (pr.trav || 0) + Math.hypot(pr.x - px0, pr.y - py0);
      // помехи: лес, камни и постройки останавливают снаряд (первые 26 px - вылет из-за стрелка/турели)
      if (!dead && pr.trav > 26) {
        const tl = AB.tileSolid(W, pr.x / W.T | 0, pr.y / W.T | 0);
        if (tl === AB.S_TREE || tl === AB.S_ROCK) { dead = true; Sim.fx(G, { k: 'thud', x: pr.x, y: pr.y }); }
        else {
          for (const st of G.structs) if (st.hp > 0 && AB.dist2(pr.x, pr.y, st.x, st.y) < (st.r + 2) ** 2) { dead = true; Sim.fx(G, { k: 'thud', x: pr.x, y: pr.y }); break; }
          if (!dead && G.kitchen && AB.dist2(pr.x, pr.y, G.kitchen.x, G.kitchen.y) < 26 * 26) { dead = true; Sim.fx(G, { k: 'thud', x: pr.x, y: pr.y }); }
          if (!dead && G.store && AB.dist2(pr.x, pr.y, G.store.x, G.store.y) < 28 * 28) { dead = true; Sim.fx(G, { k: 'thud', x: pr.x, y: pr.y }); }
        }
      }
      // попадание по отрезку полёта за кадр (быстрые снаряды не пролетают сквозь мелких монстров)
      const sdx = pr.x - px0, sdy = pr.y - py0, sl2 = sdx * sdx + sdy * sdy || 1;
      const segD2 = (mx, my) => { const k = AB.clamp(((mx - px0) * sdx + (my - py0) * sdy) / sl2, 0, 1), qx = px0 + sdx * k - mx, qy = py0 + sdy * k - my; return qx * qx + qy * qy; };
      const tx = Math.floor(pr.x / W.T), ty = Math.floor(pr.y / W.T);
      const s = pr.back || (pr.ab && Sim.abDef(pr.ab).ret) ? 0 : AB.tileSolid(W, tx, ty);
      if (s === AB.S_TREE) { const t = W.trees[W.treeAt[ty * W.N + tx]]; if (t && !t.dead && AB.dist2(pr.x, pr.y, t.x, t.y) < 100) { dead = true; Sim.fx(G, { k: 'thud', x: pr.x, y: pr.y }); } }
      else if (s === AB.S_ROCK) { dead = true; Sim.fx(G, { k: 'thud', x: pr.x, y: pr.y }); }
      if (!dead) for (const m of G.monsters.slice()) {
        if (m.dying || pr.hit.includes(m.id)) continue;
        if (segD2(m.x, m.y) < (m.r + 5) ** 2) {
          pr.hit.push(m.id);
          const p = pr.owner !== undefined ? G.players.find(q => q.id === pr.owner) : null;
          const ang = Math.atan2(pr.vy, pr.vx);
          if (pr.src === 'weapon') {
            const c = rnd() * 100 < pr.crit;
            const def = pr.ab ? Sim.abDef(pr.ab) : null;
            damageMonster(G, m, pr.dmg * (c ? pr.cm : 1), { p, src: 'weapon', ang, crit: c, kb: def ? def.knock || 0 : 0, mk: def && def.kind === 'drone' ? 'scope' : null });
            if (def) {
              abHitFx(G, m, def, pr.dmg, p, pr.bm);
              if (AB.Survival.on(G)) { const cc = AB.Survival.cardsOf(p, pr.ab); if (cc) AB.Survival.hitMods(G, m, pr.dmg * (c ? pr.cm : 1), p, { _cards: cc }); } // Выживание: proc-эффекты карт на снарядах
              if (def.explode) {
                Sim.fx(G, { k: 'boom', x: pr.x, y: pr.y, r: def.explode, look: def.pk });
                for (const o of G.monsters.slice()) {
                  if (o === m || o.dying || AB.dist2(pr.x, pr.y, o.x, o.y) > (def.explode + o.r) ** 2) continue;
                  damageMonster(G, o, pr.dmg * 0.6, { p, src: 'boom', noProc: true, ang: Math.atan2(o.y - pr.y, o.x - pr.x) });
                  abHitFx(G, o, def, pr.dmg, p, pr.bm);
                }
              }
            }
          } else {
            const marked = m.mark > 0;
            damageMonster(G, m, pr.dmg, { src: pr.src, ang, noProc: true });
            if (pr.ign && !m.dead) m.burn = { dps: pr.ign, t: C().BURN_TIME, tick: 0.5 };
            if (pr.splash) explode(G, pr.x, pr.y, pr.splash, pr.dmg * 0.5, null, m, 'cannon');
            if ((pr.src === 'turret' || pr.src === 'cannon') && marked && T.syn_shrapnel > 0) explode(G, pr.x, pr.y, 50, pr.dmg * T.syn_shrapnel / 100, null, m, 'turret');
          }
          pr.pierce--;
          if (pr.pierce <= 0) { dead = true; break; }
        }
      }
      if (dead) G.projs.splice(i, 1);
    }
  }

  function updateEnemyShots(G, dt) {
    const cfg = C(), W = G.W;
    for (let i = G.eprojs.length - 1; i >= 0; i--) {
      const e = G.eprojs[i];
      e.x += e.vx * dt; e.y += e.vy * dt; e.life -= dt;
      let dead = e.life <= 0;
      const s = AB.tileSolid(W, Math.floor(e.x / W.T), Math.floor(e.y / W.T));
      if (s === AB.S_ROCK || s === AB.S_TREE) dead = true; // лес тоже остановит плевок/болт
      for (const st of G.structs) if (!dead && AB.dist2(e.x, e.y, st.x, st.y) < st.r * st.r) { st.hp -= e.dmg; dead = true; }
      if (!dead) for (const p of G.players) {
        if (p.dead) continue;
        if (AB.dist2(e.x, e.y, p.x, p.y) < (cfg.PLAYER_RADIUS + cfg.ENEMY_SHOT_RADIUS) ** 2) { damagePlayer(G, p, e.dmg, G.monsters.find(m => m.id === e.src)); dead = true; break; }
      }
      if (dead) { G.eprojs.splice(i, 1); Sim.fx(G, { k: 'splat', x: e.x, y: e.y }); }
    }
  }

  function updateDrops(G, dt) {
    const cfg = C();
    for (let i = G.drops.length - 1; i >= 0; i--) {
      const d = G.drops[i];
      d.age += dt;
      // старое и вдали от всех исчезает незаметно: иначе за 99 ночей копятся тысячи (память, сеть, сохранения)
      if (cfg.DROP_LIFE && d.age > cfg.DROP_LIFE && !G.players.some(p => !p.left && AB.dist2(d.x, d.y, p.x, p.y) < 1500 * 1500)) { G.drops.splice(i, 1); continue; }
      const auto = (cfg.AUTO_PICKUP_ITEMS || []).includes(d.k);
      if (d.age < 0.35) continue;
      let best = null, bd = Infinity, br = 0;
      for (const p of G.players) {
        if (p.dead || p.left || (d.o !== undefined && d.o !== p.id)) continue;
        if (!auto && !p.ap) continue; // автоподбор выключен у этого игрока — только кликом
        if (d.np === p.id && d.age < (cfg.DROP_NOPICK || 6)) continue; // сам выбросил - автоподбор не возвращает
        const mr = (auto ? cfg.XP_MAGNET : cfg.MAGNET_RADIUS) * (1 + p.st.pickup / 100);
        const dd = AB.dist(d.x, d.y, p.x, p.y);
        if (dd < mr && dd < bd) { bd = dd; best = p; br = mr; }
      }
      if (!best) continue;
      if (Sim.bagItem(d.k) && Sim.bagUsed(best) >= Sim.bagCap(best)) {
        best._fullT = (best._fullT || 0) - dt;
        if (cfg.BACKPACK_FULL_MSG && best._fullT <= 0 && bd < cfg.PICKUP_RADIUS * 2) { best._fullT = cfg.BACKPACK_FULL_MSG; Sim.msg(G, `Рюкзак полон (${Sim.bagCap(best)})! Бревна — на лесопилку или в костёр, камень и железо — на склад`, best.id, '#ffb36b'); }
        continue;
      }
      if (bd < cfg.PICKUP_RADIUS) {
        giveItem(G, best, d.k, d.k === 'xp' ? (d.v || 1) : 1);
        G.drops.splice(i, 1);
        Sim.fx(G, { k: 'pick', x: d.x, y: d.y, it: d.k, pid: best.id });
      } else {
        const sp = (auto ? 380 : 260) * dt * (1 - bd / br + 0.3);
        d.x += ((best.x - d.x) / bd) * sp; d.y += ((best.y - d.y) / bd) * sp;
      }
    }
  }

  function updateWorld(G, dt) {
    const cfg = C(), W = G.W;
    // только "активные" деревья (срублены, растут, трясутся): перебор всех ~25 тыс. каждый шаг был четвертью времени.
    // Раз в 5 с набор пересобирается полным проходом - на случай, если дерево изменилось где-то ещё
    G.treeScanT = (G.treeScanT || 0) - dt;
    if (H.on() && W.treeAct) { // Хардкор: тот же обход частями, без рывка
      const N = W.trees.length, n = Math.ceil(N * Math.min(dt, 0.1) / 5); let i = W.treeI || 0;
      for (let k = 0; k < n; k++) { if (i >= N) i = 0; const t = W.trees[i++]; if (t && !t.gone && (t.dead || t.shake > 0)) W.treeAct.add(t); }
      W.treeI = i;
    } else if (!W.treeAct || G.treeScanT <= 0) { G.treeScanT = 5; W.treeAct = new Set(W.trees.filter(t => t && !t.gone && (t.dead || t.shake > 0))); }
    for (const t of W.treeAct) {
      if (t.gone || (!t.dead && !(t.shake > 0))) { W.treeAct.delete(t); continue; } // поляна локации или дерево успокоилось
      if (t.shake > 0) t.shake = Math.max(0, t.shake - dt);
      if (t.dead) {
        t.regrow -= dt;
        if (t.regrow > 0) continue;
        if (!(t.sap >= 0)) { // пень → побег
          t.sap = 0; t.sg = G.clock; t.regrow = Sim.saplingTime(); G.treeDirty.add(t.id);
          continue;
        }
        // побег → дерево
        const blocked = G.players.some(p => AB.dist2(p.x, p.y, t.x, t.y) < 900) || G.structs.some(s => AB.dist2(s.x, s.y, t.x, t.y) < 900)
          || G.monsters.some(m => AB.dist2(m.x, m.y, t.x, t.y) < 700);
        if (!blocked) { t.dead = false; t.hp = cfg.TREE_HP; t.sap = undefined; if (t.wild) { t.wild = false; G.sapCount--; } G.treeDirty.add(t.id); } else t.regrow = 5;
      }
    }
    spawnSaplings(G, dt);
    // залежи камня и железа появляются снова
    for (const o of (W.ores || [])) {
      if (o.shake > 0) o.shake = Math.max(0, o.shake - dt);
      if (!o.dead) continue;
      o.regrow -= dt;
      if (o.regrow > 0) continue;
      if (G.players.some(p => AB.dist2(p.x, p.y, o.x, o.y) < 50 * 50) || G.monsters.some(m => AB.dist2(m.x, m.y, o.x, o.y) < 40 * 40)) { o.regrow = 5; continue; }
      o.dead = false; o.hp = cfg.ORE_HITS; W.solid[o.ty * W.N + o.tx] = AB.S_ROCK;
      (G.oreDirty || (G.oreDirty = new Set())).add(o.id);
    }
    for (const b of W.bushes) if (b.berries === 0) { b.t -= dt; if (b.t <= 0) { b.berries = 1; G.bushDirty.add(b.id); } }
    updateKitchen(G, dt);
    updateStore(G, dt);
    updateLumberBot(G, dt);
    // костёр жжёт монстров (нежить — сильнее)
    G.fireT -= dt;
    if (G.fireT <= 0) {
      G.fireT = 0.5;
      for (const f of G.fires) {
        if (f.fuel <= 0) continue;
        const lv = f.lvl || 1;
        const rad = cfg.FIRE_DMG_RADIUS * (1 + cfg.FIRE_LEVEL_LIGHT * (lv - 1));
        const dps = cfg.FIRE_DPS * (1 + cfg.FIRE_DMG_PER_NIGHT * (G.day - 1)) * (1 + cfg.FIRE_DMG_LEVEL * (lv - 1)) * (Sim.hasMod(f, 'brazier') ? 2 : 1);
        for (const m of G.monsters.slice()) {
          if (m.dying || m.dead || AB.dist2(m.x, m.y, f.x, f.y) > (rad + m.r) ** 2) continue;
          const und = AB.monDef(m.type).undead ? cfg.FIRE_UNDEAD_MULT : 1;
          damageMonster(G, m, dps * 0.5 * und, { src: 'fire', noProc: true, ang: Math.atan2(m.y - f.y, m.x - f.x) });
        }
      }
    }
    for (const f of G.fires) {
      if (f.town === undefined) f.fuel = Math.max(0, f.fuel - cfg.FIRE_BURN_RATE * dt * (AB.WX ? AB.WX.fireBurn : 1)); // костры поселений горят вечно
      f.cap = Sim.fireCap(G, f);
      f.lvl = f.main ? G.fireLevel : 1;
      f.lm = (f.mod ? 1 + cfg.MODULES.fire.light / 100 : 1) * (Sim.hasMod(f, 'signal') ? 1.4 : 1);
    }
  }

  // Лесопилка: очередь бревен → доски на общий склад (G.store.planks)
  function updateStore(G, dt) {
    const cfg = C(), M = cfg.MILL, S = G.store;
    for (const p of G.players) {
      if (!p.dead && p.inv.iron > 0 && AB.dist2(p.x, p.y, S.x, S.y) < M.radius ** 2) {
        S.iron = (S.iron || 0) + p.inv.iron;
        Sim.msg(G, `На склад: железо ×${p.inv.iron} (всего ${S.iron})`, p.id, '#c8d4e0');
        p.inv.iron = 0;
      }
      if (!p.dead && p.inv.stone > 0 && AB.dist2(p.x, p.y, S.x, S.y) < M.radius ** 2) {
        S.stone = (S.stone || 0) + p.inv.stone;
        Sim.msg(G, `На склад: камень ×${p.inv.stone} (всего ${S.stone})`, p.id, '#d8d0c0');
        p.inv.stone = 0;
      }
      // шкуры сами уходят в кладовую (лавка продаёт их со склада)
      if (!p.dead && p.inv.hide > 0 && AB.dist2(p.x, p.y, S.x, S.y) < M.radius ** 2) {
        S.hides = (S.hides || 0) + p.inv.hide;
        Sim.msg(G, `В кладовую: шкуры ×${p.inv.hide} (всего ${S.hides})`, p.id, '#ffd24a');
        p.inv.hide = 0;
      }
    }
    for (const p of G.players) {
      if (p.dead || !(p.inv.wood > 0) || AB.dist2(p.x, p.y, S.x, S.y) > M.radius ** 2) continue;
      const room = M.queueMax - S.logs;
      if (room <= 0) { if (!(p._millFullT > 0)) { p._millFullT = 5; Sim.msg(G, `Очередь лесопилки полна (${M.queueMax})`, p.id, '#ffb36b'); } continue; }
      const n = Math.min(room, p.inv.wood);
      S.logs += n; p.inv.wood -= n;
      Sim.msg(G, `На лесопилку: бревна ×${n} (очередь ${S.logs}/${M.queueMax})`, p.id, '#c8a06a');
      Sim.fx(G, { k: 'build', x: S.x, y: S.y });
    }
    G.players.forEach(p => { p._millFullT = (p._millFullT || 0) - dt; });
    S.saws = S.saws || [];
    while (S.saws.length < Sim.millLines(S) && S.logs > 0) { S.logs--; S.saws.push(0); }
    const k = (G.debt > 0 ? 0.5 : 1) * (Sim.hasMod(S, 'saw') ? 1.5 : 1);
    for (let i = S.saws.length - 1; i >= 0; i--) {
      S.saws[i] += dt * k;
      if (S.saws[i] < M.sawTime) continue;
      S.saws.splice(i, 1);
      let n = M.planksPerLog;
      if (Sim.hasMod(S, 'eco') && rnd() < 0.35) n++;
      S.planks += n;
      Sim.fx(G, { k: 'saw', x: S.x, y: S.y });
    }
    // уголь со склада сразу уходит в главный костёр; на последнем уровне - только когда влезает без потерь
    S.feedT -= dt;
    const f = G.fires.find(q => q.main);
    if (f && S.coal > 0 && S.feedT <= 0 && Sim.fuelFits(G, f, cfg.FUEL_VALUES.coal)) {
      S.feedT = 0.5; S.coal--; Sim.feedFire(G, f, cfg.FUEL_VALUES.coal);
      Sim.fx(G, { k: 'feed', x: f.x, y: f.y });
    }
  }

  // Робот-лесоруб (модификация лесопилки): рубит ближайшее к лесопилке дерево и везёт бревна на лесопилку или в углежог
  function updateLumberBot(G, dt) {
    const cfg = C(), L = cfg.LUMBERBOT, S = G.store, W = G.W;
    if (!Sim.hasMod(S, 'robot')) { G.lbot = null; return; }
    const b = G.lbot || (G.lbot = { x: S.x + 30, y: S.y + 40, st: 0, tid: -1, n: 0, cd: 0, a: 0, scan: 0 });
    const moveTo = (x, y, r) => {
      const d = AB.dist(b.x, b.y, x, y);
      if (d <= r) return true;
      const k = Math.min(1, L.speed * dt / d);
      b.a = Math.atan2(y - b.y, x - b.x); b.x += (x - b.x) * k; b.y += (y - b.y) * k; b.mv = 1;
      return false;
    };
    b.mv = 0; b.cd -= dt; b.scan -= dt; b.sw = Math.max(0, (b.sw || 0) - dt);
    if (b.st === 2) { // везёт бревна
      const kiln = S.botTo === 'kiln' && G.structs.find(s => s.kind === 'kiln' && !(H.on() && s.logs >= cfg.HARDCORE.kiln.full));
      const tg = kiln || S;
      if (!moveTo(tg.x, tg.y + 30, 20)) return;
      if (kiln) { kiln.logs = (kiln.logs || 0) + b.n; b.n = 0; }
      else { const n = Math.min(b.n, cfg.MILL.queueMax - S.logs); if (n <= 0) return; S.logs += n; b.n -= n; if (b.n > 0) return; }
      Sim.fx(G, { k: 'build', x: tg.x, y: tg.y });
      b.st = 0;
      return;
    }
    let t = b.tid >= 0 ? W.trees[b.tid] : null;
    if (!t || t.dead || t.gone) {
      t = null; b.tid = -1; b.st = 0;
      if (b.scan > 0) { moveTo(S.x + 30, S.y + 40, 4); return; }
      b.scan = 2; // поиск по всем деревьям - не чаще раза в 2 с, пока подходящих нет
      let bd = L.search ** 2;
      for (const q of W.trees) { if (!q || q.dead || q.gone) continue; const d = AB.dist2(q.x, q.y, S.x, S.y); if (d < bd) { bd = d; t = q; } }
      if (!t) return;
      b.tid = t.id; b.st = 1;
    }
    if (!moveTo(t.x, t.y + 8, 12 + 9 * (t.s || 1))) return;
    b.a = Math.atan2(t.y - b.y, t.x - b.x);
    if (b.cd > 0) return;
    b.cd = L.hitEvery; b.sw = 0.25;
    t.hp -= cfg.TREE_HP / L.hits; t.shake = 0.35; if (W.treeAct) W.treeAct.add(t);
    G.treeDirty.add(t.id);
    Sim.fx(G, { k: 'chop', x: t.x, y: t.y - 10, id: t.id });
    if (t.hp <= 1e-6) {
      t.dead = true; t.hp = 0; t.sap = -1; t.regrow = cfg.STUMP_TO_SAPLING; t.sg = 0;
      Sim.fx(G, { k: 'fell', x: t.x, y: t.y, v: t.v });
      b.n = L.carry; b.st = 2; b.tid = -1;
    }
  }

  // Углежог: бревна из рюкзака уходят в печь; за каждые KILN.logsPerCoal бревен из печи выпадает уголь
  function updateKiln(G, s, dt) {
    const K = C().KILN, HK = H.on() ? C().HARDCORE.kiln : null;
    for (const p of G.players) {
      if (p.dead || !(p.inv.wood > 0) || AB.dist2(p.x, p.y, s.x, s.y) > K.radius ** 2) continue;
      s.logs = (s.logs || 0) + p.inv.wood;
      Sim.msg(G, HK ? `В углежог: бревна ×${p.inv.wood}, всего в печи ${s.logs}` : `В углежог: бревна ×${p.inv.wood} (${s.logs % K.logsPerCoal}/${K.logsPerCoal} до угля)`, p.id, '#c8a06a');
      p.inv.wood = 0;
      Sim.fx(G, { k: 'build', x: s.x, y: s.y });
    }
    if (HK) { // Хардкор: уголь обжигается не сразу, чтобы костёр рос постепенно
      if (!(s.logs >= K.logsPerCoal)) return;
      s.kT = (s.kT || 0) + dt;
      if (s.kT < HK.burn) return;
      s.kT = 0;
    }
    while ((s.logs || 0) >= K.logsPerCoal) {
      s.logs -= K.logsPerCoal;
      if (H.on()) { // Хардкор: уголь идёт через склад прямо в главный костёр (отправка - в updateMill)
        G.store.coal = (G.store.coal || 0) + 1;
        const f = G.fires.find(q => q.main);
        Sim.msg(G, f && Sim.fuelFits(G, f, C().FUEL_VALUES.coal) ? `Уголь из печи ушёл в костёр: +${C().FUEL_VALUES.coal} топлива` : 'Костёр полон: уголь из печи ждёт на складе', -1, '#ffb36b');
      } else Sim.dropItem(G, 'coal', 1, s.x, s.y + s.r + 20, 12);
      Sim.fx(G, { k: 'saw', x: s.x, y: s.y });
      if (HK) break;
    }
  }

  /* ======================= ЭКОНОМИКА ======================= */
  // Список статей содержания: [название, монет]
  Sim.upkeepList = function (G) {
    const cfg = C(), U = cfg.UPKEEP, out = [];
    const add = (name, arr, lvl) => { const v = arr[0] + arr[1] * Math.max(0, (lvl || 1) - 1); if (v > 0) out.push([name, v]); };
    for (const s of G.structs) {
      if (s.kind === 'tower') { add('Вышка', U.tower, s.tl); if (s.armed) add('Пушка', U.cannon, s.cl); }
      else if (U[s.kind]) add(cfg.STRUCTURES[s.kind].name, U[s.kind], s.kind === 'turret' ? s.cl : Sim.bl(s));
      if (s.mod) add('Модуль', U.module, s.ml);
    }
    add('Кухня', U.kitchen, G.kitchen.lvl); add('Лесопилка', U.mill, G.store.lvl); add('Костёр', U.fire, G.fireLevel);
    return out;
  };
  Sim.upkeepTotal = function (G) {
    const cfg = C();
    let t = Sim.upkeepList(G).reduce((a, x) => a + x[1], 0);
    const th = G.structs.find(s => s.kind === 'townhall');
    if (th) t = Math.ceil(t * (1 - Math.min(90, Sim.thDiscount(th)) / 100));
    return t;
  };
  function dailyEconomy(G) {
    const cfg = C();
    if (!AB.Survival.on(G)) {
      // Выживание: построек-доходов нет - монеты только с босса (содержание ниже всё равно нулевое)
      const th = G.structs.find(s => s.kind === 'townhall');
      if (th) {
        const tax = Sim.thTax(G, th);
        G.coins += tax;
        Sim.msg(G, `Ратуша собрала налог: +${tax} $`, -1, '#ffd24a');
      }
      if (th && Sim.hasMod(th, 'bank') && G.coins > 0) { const b = Math.min(20, Math.ceil(G.coins * 0.05)); G.coins += b; Sim.msg(G, `Банк: +${b} $ процентов`, -1, '#ffd24a'); }
      if (G.crypto.held > 0 && Sim.anyStructMod(G, 'exchange', 'stake')) { const t = Math.max(1, Math.floor(G.crypto.held * 0.05)); G.crypto.held += t; Sim.msg(G, `Стейкинг: +${t} AviCoin`, -1, '#9fdcff'); }
    }
    const total = Sim.upkeepTotal(G);
    G.upkeepLast = total;
    if (total <= 0) { G.debt = 0; return; }
    if (G.coins >= total) {
      G.coins -= total; G.debt = 0;
      Sim.msg(G, `Содержание построек: −${total} $ (в казне ${G.coins} $)`, -1, '#e0c890');
    } else {
      G.debt = total;
      Sim.msg(G, `Не хватает ${total - G.coins} $ на содержание! Турели и пушки отключены, кухня и лесопилка работают вполовину`, -1, '#ff8a6a');
    }
  }
  function updateEconomy(G, dt) {
    const cfg = C(), E = cfg.EXCHANGE;
    // долг гасится, как только в казне хватает монет
    if (G.debt > 0 && G.coins >= G.debt) { G.coins -= G.debt; G.debt = 0; Sim.msg(G, 'Долг за содержание оплачен — постройки снова работают', -1, '#8fe08a'); }
    // курс крипты
    if (G.structs.some(s => s.kind === 'exchange')) {
      const cr = G.crypto;
      cr.t += dt;
      if (cr.t >= E.tick) {
        cr.t = 0;
        let pr = cr.price * (1 + (rnd() - 0.48) * 2 * E.volatility);
        if (rnd() < E.eventChance) {
          const up = rnd() < 0.5, r = up ? E.pump : E.crash;
          let k = r[0] + rnd() * (r[1] - r[0]);
          if (!up && Sim.anyStructMod(G, 'exchange', 'bot')) k = 1 - (1 - k) / 2;
          pr = cr.price * k;
          Sim.msg(G, up ? `AviCoin взлетел ×${k.toFixed(1)}!` : `Обвал AviCoin ×${k.toFixed(1)}!`, -1, up ? '#8fe08a' : '#ff8a6a');
        }
        cr.price = Math.max(E.minPrice, Math.round(pr * 10) / 10);
        cr.hist.push(cr.price); if (cr.hist.length > 40) cr.hist.shift();
      }
    }
  }

  // Полевая кухня: забирает сырую еду у подошедших игроков и готовит её
  // Отдать всю сырую еду из инвентаря на кухню (в очередь)
  function kitchenLoad(G, p) {
    const cfg = C(), K = G.kitchen, got = [];
    for (const k in cfg.COOKING) {
      const n = p.inv[k] || 0;
      if (n <= 0) continue;
      for (let i = 0; i < n; i++) K.queue.push(k);
      p.inv[k] = 0;
      got.push(`${cfg.FOOD[k].name.toLowerCase()} ×${n}`);
    }
    if (got.length) { Sim.msg(G, `На кухню: ${got.join(', ')} · в очереди ${K.queue.length + K.slots.length}`, p.id, '#ffc46b'); Sim.fx(G, { k: 'rustle', x: K.x, y: K.y }); }
    return got.length;
  }
  function updateKitchen(G, dt) {
    const cfg = C(), K = G.kitchen;
    const fire = G.fires.find(f => f.main);
    const lit = !cfg.KITCHEN_NEEDS_FIRE || (fire && fire.fuel > 0);
    K.ready = K.ready || {};
    for (const p of G.players) {
      if (p.dead) continue;
      const d2 = AB.dist2(p.x, p.y, K.x, K.y);
      // готовые блюда со стола у кухни — сразу в инвентарь подошедшему
      if (d2 < (cfg.KITCHEN_RADIUS + 30) ** 2) {
        const took = [];
        for (const k in K.ready) { const n = K.ready[k]; if (n > 0) { p.inv[k] = (p.inv[k] || 0) + n; took.push(`${cfg.FOOD[k].name.toLowerCase()} ×${n}`); } }
        if (took.length) { K.ready = {}; Sim.msg(G, `С кухни: ${took.join(', ')}`, p.id, '#8fe08a'); Sim.fx(G, { k: 'pick', x: p.x, y: p.y, pid: p.id, it: 'cooked_meat' }); }
      }
      if (d2 > cfg.KITCHEN_RADIUS ** 2) continue;
      kitchenLoad(G, p);
      if (!lit && K.queue.length && !(K.warnT > 0)) { K.warnT = 8; Sim.msg(G, 'Кухня не готовит: главный костёр погас!', p.id, '#ff9d7a'); }
    }
    K.warnT = (K.warnT || 0) - dt;
    while (K.slots.length < K.lvl && K.queue.length) K.slots.push({ k: K.queue.shift(), t: 0 });
    if (!lit) return;
    const kdt = (G.debt > 0 ? dt * 0.5 : dt) * (Sim.hasMod(K, 'fast') ? 1.4 : 1);
    for (let i = K.slots.length - 1; i >= 0; i--) {
      const sl = K.slots[i], ck = cfg.COOKING[sl.k];
      sl.t += kdt;
      if (sl.t >= ck.time) {
        K.slots.splice(i, 1);
        // готовое блюдо ставится на стол рядом с кухней (не падает на землю)
        K.ready[ck.out] = (K.ready[ck.out] || 0) + (Sim.hasMod(K, 'double') && rnd() < 0.3 ? 2 : 1);
        Sim.fx(G, { k: 'cooked', x: K.x, y: K.y, it: ck.out });
      }
    }
  }

  // Новые побеги на пустых местах леса (чем гуще лес вокруг — тем вероятнее)
  function spawnSaplings(G, dt) {
    const cfg = C(), W = G.W;
    G.sapT = (G.sapT || 0) - dt;
    if (G.sapT > 0) return;
    G.sapT = cfg.SAPLING_SPAWN_INTERVAL;
    if ((G.sapCount || 0) >= cfg.SAPLING_MAX) return;
    const terr = Sim.territory(G) + 80;
    for (let k = 0; k < 20; k++) {
      const tx = cfg.BORDER_TILES + Math.floor(rnd() * (W.N - cfg.BORDER_TILES * 2)), ty = cfg.BORDER_TILES + Math.floor(rnd() * (W.N - cfg.BORDER_TILES * 2));
      const i = ty * W.N + tx;
      if (W.ground[i] !== AB.G_GRASS || W.treeAt[i] >= 0 || W.rockAt[i] >= 0 || W.solid[i] || (W.meadow && W.meadow[i])) continue;
      if (rnd() > W.forest[i] * 1.4) continue;
      const x = tx * W.T + W.T / 2 + (rnd() - 0.5) * 10, y = ty * W.T + W.T / 2 + (rnd() - 0.5) * 10;
      if (AB.dist(x, y, W.camp.x, W.camp.y) < terr) continue;
      if (G.structs.some(s => AB.dist2(s.x, s.y, x, y) < 60 * 60) || G.players.some(p => AB.dist2(p.x, p.y, x, y) < 60 * 60)) continue;
      const bi = W.biome ? W.biome[i] : 0, BL = bi && W.bmix[i] > 0.5 ? C().BIOMES[AB.biomeKey(bi)].trees : null;
      const t = { id: W.trees.length, x, y, tx, ty, v: BL ? BL[Math.floor(rnd() * BL.length)] : Math.floor(rnd() * 6), s: 0.85 + rnd() * 0.4, hp: 0, dead: true, sap: 0, sg: G.clock, regrow: Sim.saplingTime(), shake: 0, border: false, wild: true };
      W.trees.push(t); W.treeAt[i] = t.id; W.solid[i] = AB.S_TREE; if (W.treeAct) W.treeAct.add(t);
      G.sapCount = (G.sapCount || 0) + 1;
      G.treeDirty.add(t.id);
      return;
    }
  }

  function spawnLogic(G, dt) {
    const cfg = C(), W = G.W;
    G.spawnT -= dt;
    if (G.spawnT > 0) return;
    G.spawnT = G.isNight ? cfg.SPAWN_INTERVAL_NIGHT : cfg.SPAWN_INTERVAL_DAY;
    if (H.on()) G.spawnT = G.isNight ? cfg.HARDCORE.nightSpawn : cfg.HARDCORE.daySpawn;
    const roamers = G.monsters.filter(m => !m.guard && !m.boss && m.sum === undefined).length;
    const coop = Sim.activeCount(G) > 1 ? cfg.COOP_MONSTER_MULT : 1;
    const max = G.isNight ? Math.min(cfg.NIGHT_MONSTERS_CAP, Math.round((cfg.NIGHT_MAX_MONSTERS + (G.day - 1) * cfg.NIGHT_MONSTERS_PER_NIGHT) * coop)) : Math.round(cfg.DAY_MAX_MONSTERS * coop);
    if (roamers >= max) return;
    const alive = G.players.filter(p => !p.dead && !p.left);
    if (!alive.length) return;
    const p = alive[Math.floor(rnd() * alive.length)];
    const terr = Sim.territory(G);
    for (let tries = 0; tries < 12; tries++) {
      const a = rnd() * TAU, d = AB.lerp(cfg.SPAWN_MIN_DIST, cfg.SPAWN_MAX_DIST, rnd());
      const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (x < 150 || y < 150 || x > W.size - 150 || y > W.size - 150) continue;
      if (!AB.freeSpot(W, x, y, 14)) continue;
      if (G.players.some(q => AB.dist(q.x, q.y, x, y) < cfg.SPAWN_MIN_DIST * 0.9)) continue;
      if (AB.dist(x, y, W.camp.x, W.camp.y) < terr + 80) continue;
      if (!G.isNight && AB.dist(x, y, W.camp.x, W.camp.y) < cfg.SAFE_CAMP_RADIUS * 2) continue;
      if ((W.towns || []).some(tn => AB.dist(x, y, tn.x, tn.y) < (cfg.TOWN_SAFE || 400))) continue; // у поселений спокойно
      if (AB.dist(x, y, W.camp.x, W.camp.y) > Sim.fowRadius(G) - 40) continue;                      // из тумана войны не лезут
      const depth = Sim.depth(G, x, y), effDay = Sim.monLevel(G, x, y, false); // виды монстров — по уровню места
      const table = cfg.SPAWN_TABLE.filter(e => e.from <= effDay && (G.isNight ? e.night !== false : e.day));
      if (!table.length) return;
      let r = rnd() * table.reduce((s, e) => s + e.weight, 0), k = 0;
      while (r > table[k].weight) { r -= table[k].weight; k++; }
      const type = table[Math.min(k, table.length - 1)].type;
      let n = type === 'spider' ? 3 : 1, form = null;
      const SQ = H.on() ? cfg.HARDCORE.squad : null;
      if (H.on() && G.isNight && !(G.waveEnd > G.clock)) {
        G.waveEnd = G.clock + cfg.HARDCORE.wave;
        n = Math.min(max - roamers, cfg.HARDCORE.pack);
        if (rnd() < SQ.chance) {
          n = Math.min(max - roamers, SQ.max, SQ.size + Math.floor((G.day - 1) / SQ.dayGrow));
          if (n > 1) form = rnd() < SQ.column ? 'col' : 'row';
        }
        const dir = ['востока', 'юго-востока', 'юга', 'юго-запада', 'запада', 'северо-запада', 'севера', 'северо-востока'][Math.round(a * 8 / TAU) % 8];
        if (n > 1) Sim.msg(G, (form === 'col' ? 'Колонна с ' : form === 'row' ? 'Шеренга с ' : 'Стая с ') + dir + '!', p.id, '#ff997c');
      } else if (SQ && !G.isNight && rnd() < SQ.day) {
        n = Math.min(max - roamers, cfg.HARDCORE.pack);
        if (n > 1) form = rnd() < SQ.column ? 'col' : 'row';
      }
      const team = [];
      for (let j = 0; j < n; j++) {
        const m = Sim.spawnMonster(G, type, x + j * 14, y + (j % 2) * 12, false, depth);
        if (G.isNight) m.hunter = true;
        if (H.on()) PA.spawned(G, m);
        if (form) { m.hp *= SQ.hp; m.maxHp *= SQ.hp; m.dmg *= SQ.dmg; }
        team.push(m);
      }
      if (form) H.squadUp(G, team, form);
      return;
    }
  }

  /* ======================= КОМАНДЫ ======================= */
  Sim.buildCost = function (p, base) { return Math.max(1, Math.round(base * (1 - Math.min(80, p.st.buildCost || 0) / 100))); };
  // Цена нового костра: общая скидка на постройки и отдельная скидка на костёр складываются

  function placeOk(G, p, x, y, rad) {
    const W = G.W, gi = Math.floor(y / W.T) * W.N + Math.floor(x / W.T);
    if (!AB.freeSpot(W, x, y, rad) || W.ground[gi] === AB.G_WATER) { Sim.msg(G, 'Здесь нельзя строить', p.id, '#ff9d7a'); return false; }
    const OR = C().OBSTACLE_RADIUS;
    if (G.fires.some(q => AB.dist(q.x, q.y, x, y) < 30 + rad) || G.structs.some(s => AB.dist(s.x, s.y, x, y) < (s.r + rad) * 0.95)
      || AB.dist(G.kitchen.x, G.kitchen.y, x, y) < OR.kitchen + rad + 10 || AB.dist(G.store.x, G.store.y, x, y) < OR.mill + rad + 10) {
      Sim.msg(G, 'Слишком близко к другой постройке', p.id, '#ff9d7a'); return false;
    }
    return true;
  }
  function pay(G, p, cost) {
    const have = Sim.woodOf(G, p);
    if (have < cost) { Sim.msg(G, `Нужно ${cost} досок (рюкзак ${p.inv.plank || 0} + склад ${G.store.planks || 0})`, p.id, '#ff9d7a'); return false; }
    Sim.spendWood(G, p, cost); return true;
  }

  Sim.command = function (G, pid, c, x, y) {
    const cfg = C();
    const p = G.players.find(q => q.id === pid);
    if (!p || G.over) return;
    if (p.dead && c !== 'pick' && c !== 'apick') return; // мёртвый ничего не тратит и не строит
    if (H.on() && (c === 'talup' || c === 'fuseup' || c === 'respec' || c === 'forget' || c === 'auto')) { PA.command(G, p, c, x); return; }
    if (H.on() && (c === 'dash' || c === 'moveSkill' || c === 'spell')) { H.action(G, p, c, x); return; }
    if (c === 'pick') { AB.Skills.pick(G, p, x | 0); return; }
    if (c === 'apick') { pickAbility(G, p, x | 0); return; }
    if (c === 'reroll') { AB.Skills.reroll(G, p); return; }
    if (c === 'areroll') { rerollAbility(G, p); return; }
    if (c === 'goods') {
      const M = cfg.MERCHANT, g = cfg.MERCHANT_GOODS.find(q => q.id === x);
      if (!g || !G.merchant || AB.dist(p.x, p.y, G.merchant.x, G.merchant.y) > M.radius * 1.6) return;
      if (g.id === 'pickaxe' && p.pick) { Sim.msg(G, 'Кирка уже есть', p.id, '#ff9d7a'); return; }
      if (g.once && p.mgBought && p.mgBought[g.id]) { Sim.msg(G, 'Этот товар уже куплен в этот визит', p.id, '#ff9d7a'); return; }
      if (G.coins < g.price) { Sim.msg(G, `Нужно монет: ${g.price}`, p.id, '#ff9d7a'); return; }
      G.coins -= g.price;
      if (g.id === 'bag') { p.bagUp = (p.bagUp || 0) + 2; } else if (g.id === 'pickaxe') { p.pick = 1; } else p.inv[g.id] = (p.inv[g.id] || 0) + 1;
      p.mgBought = p.mgBought || {}; p.mgBought[g.id] = 1;
      Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: g.name, t: 1 });
      return;
    }
    if (c === 'pickup') { pickupDrop(G, p, x); return; }
    if (c === 'autopick') { p.ap = !!x; return; }
    if (c === 'equip' || c === 'unequip' || c === 'scrap') { gearCommand(G, p, c, x); return; }
    if (c === 'tbuy') { traderBuy(G, p, x, y); return; }
    if (c === 'dumpfire') { dumpFire(G, p, x); return; }
    if (c === 'dumphide') { dumpHide(G, p); return; }
    if (c === 'dumpfood') {
      const K = G.kitchen;
      if (!K || AB.dist(p.x, p.y, K.x, K.y) > C().KITCHEN_RADIUS * 1.8) { Sim.msg(G, 'Подойдите к кухне', p.id, '#ff9d7a'); return; }
      if (!kitchenLoad(G, p)) Sim.msg(G, 'Нет сырой еды: мясо, морковь или тыква', p.id, '#ff9d7a');
      return;
    }
    if (c === 'pickcraft') { craftPick(G, p); return; }
    if (c === 'dropk') {
      if (!(p.inv[x] > 0) || x === 'coin') return;
      p.inv[x]--;
      G.drops.push({ id: G.nextId++, k: x, x: p.x + (rnd() - 0.5) * 20, y: p.y + 14 + rnd() * 8, t: 0, age: 0, np: p.id });
      return;
    }
    if (c === 'eatk') { eatFood(G, p, x); return; }
    if (c === 'upnear') { upgradeNear(G, p, typeof x === 'string' ? x : null); return; }
    if (c === 'bup') { upgradeNear(G, p, y, x); return; }
    if (c === 'bmod') { setMod(G, p, x, y); return; }
    if (c === 'build3') { buildEcon(G, p, x, y); return; }
    if (c === 'build4') { buildKiln(G, p, x, y); return; }
    if (c === 'botto') { G.store.botTo = x === 'kiln' ? 'kiln' : 'mill'; Sim.msg(G, `Робот-лесоруб возит бревна ${x === 'kiln' ? 'в углежог' : 'на лесопилку'}`, -1, '#c8a06a'); return; }
    if (c === 'cbuy' || c === 'csell') { if (AB.Survival.on(G)) { Sim.msg(G, 'В Выживании биржа - контракт на награду босса и не торгует AviCoin', p.id, '#ff9d7a'); return; } cryptoTrade(G, p, c, x); return; }
    if (c === 'axeup') {
      const A = cfg.AXE_UPGRADE, lv = p.axe || 1;
      // улучшить можно из меню лесопилки (с любого расстояния, как и другие улучшения зданий), в мастерской или у торговца
      const nearWs = G.structs.some(s => s.kind === 'workshop' && AB.dist2(p.x, p.y, s.x, s.y) < 90 * 90);
      const nearMc = G.merchant && AB.dist(p.x, p.y, G.merchant.x, G.merchant.y) < cfg.MERCHANT.radius * 1.6;
      if (!nearWs && !nearMc && x !== 'mill') { Sim.msg(G, 'Топор улучшают на лесопилке, в мастерской или у торговца', p.id, '#ff9d7a'); return; }
      if (lv >= Sim.axeMax()) { Sim.msg(G, 'Топор максимального уровня', p.id); return; }
      const ac = Sim.axeCost(G, lv);
      if (G.coins < ac.coins || Sim.woodOf(G, p) < ac.planks || Sim.ironOf(G, p) < ac.iron) { Sim.msg(G, `Нужно ${ac.coins} $, ${ac.planks} досок${ac.iron ? ` и ${ac.iron} железа` : ''}`, p.id, '#ff9d7a'); return; }
      G.coins -= ac.coins; Sim.spendWood(G, p, ac.planks); if (ac.iron) Sim.spendIron(G, p, ac.iron); p.axe = lv + 1;
      Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: `Топор ур. ${p.axe}: дерево за ${Sim.axeHits(p.axe)} ударов`, t: Math.min(4, p.axe) });
      return;
    }
    if (c === 'buy' || c === 'upgrade') {
      const M = cfg.MERCHANT;
      if (!G.merchant || AB.dist(p.x, p.y, G.merchant.x, G.merchant.y) > M.radius * 1.6) { Sim.msg(G, 'Подойдите к торговцу', p.id, '#ff9d7a'); return; }
      if (M.onlyHunter && !(p.st.shopBuild > 0)) { Sim.msg(G, 'Торговец работает только с охотником', p.id, '#ff9d7a'); return; }
      if (c === 'buy') {
        const o = (p.mo || [])[x | 0];
        if (!o || o.sold) return;
        const price = (p.st.shopBuild > 0) ? Math.round(o.price * 0.75) : o.price; // охотнику −25%
        if (G.coins < price) { Sim.msg(G, `Нужно монет: ${price}`, p.id, '#ff9d7a'); return; }
        G.coins -= price; o.sold = 1;
        p.skills.push({ id: o.id, tier: o.tier, sup: 0 });
        AB.Skills.recalc(p);
        Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: AB.Skills.find(o.id).name, t: o.tier });
      } else {
        const list = p.skills.filter(q => q.id === x && !q.sup && q.tier < 4);
        if (!list.length) return;
        const sk = list.reduce((a, b) => (b.tier > a.tier ? b : a));
        const price = Sim.upgradePrice(sk.tier), iron = sk.tier === 3 ? (cfg.LEGEND_IRON || 0) : 0;
        if (G.coins < price) { Sim.msg(G, `Нужно монет: ${price}`, p.id, '#ff9d7a'); return; }
        if (Sim.ironOf(G, p) < iron) { Sim.msg(G, `Легендарная редкость требует железа: ${iron}`, p.id, '#ff9d7a'); return; }
        G.coins -= price; if (iron) Sim.spendIron(G, p, iron); sk.tier++;
        AB.Skills.recalc(p);
        Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: `${AB.Skills.find(sk.id).name} → ${cfg.TIER_NAMES[sk.tier - 1]}`, t: sk.tier });
      }
      return;
    }
    if (p.dead) return;
    let bx = x, by = y;
    if (typeof x === 'number') {
      const d = AB.dist(p.x, p.y, bx, by);
      if (d > cfg.BUILD_RANGE) { bx = p.x + (bx - p.x) / d * cfg.BUILD_RANGE; by = p.y + (by - p.y) / d * cfg.BUILD_RANGE; }
    }
    if (c === 'eat') { eatFood(G, p, null); return; }
    if (c === 'plant' || c === 'bed') return; // огорода больше нет
    if (c === 'build1' || c === 'build2') {
      // T / Y: действие зависит от профессии
      const st = p.st;
      if (st.shopBuild > 0 && c === 'build1') { buildEcon(G, p, bx, by); }
      else if (st.structBuild > 0) buildStruct(G, p, c === 'build1' ? 'wall' : 'tower', bx, by);
      else if (c === 'build2') Sim.msg(G, 'Вышки строит только архитектор', p.id, '#ff9d7a');
      else if (st.turretBuild > 0) engineerBuild(G, p, bx, by);
      else if (st.moduleBuild > 0) installModule(G, p, bx, by);
      else Sim.msg(G, 'У вашей профессии нет построек — зато есть сила!', p.id, '#aab4aa');
    }
  };

  function eatFood(G, p, key) {
    const cfg = C();
    const avail = Object.keys(cfg.FOOD).filter(k => p.inv[k] > 0);
    if (!avail.length) { Sim.msg(G, 'Нет еды! Охотьтесь, собирайте ягоды, покупайте еду у торговцев', p.id, '#ff9d7a'); return; }
    const need = cfg.PLAYER_MAX_FOOD - p.food, hurt = p.mhp - p.hp;
    let pick = key && p.inv[key] > 0 ? key : null;
    if (!pick) {
      let cands = avail.filter(k => cfg.FOOD[k].hp >= 0);
      if (need < 3 && !(hurt > 3 && cands.length)) { Sim.msg(G, 'Вы сыты', p.id); return; }
      if (!cands.length) cands = avail;
      cands.sort((a, b) => cfg.FOOD[a].food - cfg.FOOD[b].food);
      pick = cands[0];
      for (const k of cands) if (cfg.FOOD[k].food <= need + 4) pick = k;
    }
    const F = cfg.FOOD[pick];
    p.inv[pick]--;
    p.food = Math.min(cfg.PLAYER_MAX_FOOD, p.food + F.food);
    if (F.hp >= 0) p.hp = Math.min(p.mhp, p.hp + F.hp * (pick.startsWith('cooked') && Sim.hasMod(G.kitchen, 'smoke') ? 1.5 : 1));
    else if (p.hp > cfg.RAW_EAT_MIN_HP) p.hp = Math.max(cfg.RAW_EAT_MIN_HP, p.hp + F.hp);
    Sim.fx(G, { k: 'eat', x: p.x, y: p.y, it: pick, pid: p.id, hp: F.hp });
    if (F.hp < 0 && !p._rawWarn) { p._rawWarn = true; Sim.msg(G, 'Сырая еда вредит здоровью. Готовьте её на полевой кухне у костра!', p.id, '#ffb36b'); }
  }

  // Подбор предмета кликом: берёт кликнутый и такие же рядом
  function pickupDrop(G, p, id) {
    const cfg = C();
    const d = G.drops.find(q => q.id === id);
    if (!d || AB.dist(p.x, p.y, d.x, d.y) > cfg.PICKUP_REACH + 14) return;
    const group = G.drops.filter(q => q.k === d.k && AB.dist2(q.x, q.y, d.x, d.y) < 40 * 40);
    let got = 0, full = false;
    for (const q of group) {
      if (!giveItem(G, p, q.k, 1)) {
        // рюкзак полон: кликнутый предмет берём, а крайний правый другого вида выпадает (автоподбор его 6 с не трогает)
        const old = q === d && Sim.bagItem(q.k) ? Sim.bagRightmost(p, q.k) : null;
        if (old) {
          p.inv[old]--;
          G.drops.push({ id: G.nextId++, k: old, x: p.x + (rnd() - 0.5) * 20, y: p.y + 14 + rnd() * 8, t: 0, age: 0, np: p.id });
          if (giveItem(G, p, q.k, 1)) { G.drops.splice(G.drops.indexOf(q), 1); got++; }
        }
        full = true; break;
      }
      G.drops.splice(G.drops.indexOf(q), 1); got++;
    }
    if (got) Sim.fx(G, { k: 'pick', x: d.x, y: d.y, it: d.k, pid: p.id, n: got });
    if (full && cfg.BACKPACK_FULL_MSG) Sim.msg(G, `Рюкзак полон (${Sim.bagCap(p)})! Бревна — на лесопилку, шкуры — в лавку, или выбросьте лишнее (клик по ячейке рюкзака)`, p.id, '#ffb36b');
  }

  // ---------- Здания: описание, уровни, улучшения ----------
  const PROF_NAME = (k) => k === 'any' ? 'любой игрок' : ({ hunter: 'охотник', engineer: 'инженер', programmer: 'программист', architect: 'архитектор' })[k];
  const lvlCost = (l) => C().UPGRADE_COST.base + C().UPGRADE_COST.step * (l - 1);
  const millLvlCost = (l) => C().MILL_UPGRADE.base + C().MILL_UPGRADE.step * (l - 1);
  Sim.bl = (s) => s.bl || 1;

  // Описание здания и список «граней» улучшения
  Sim.buildingInfo = function (G, o, kind) {
    const cfg = C(), BU = cfg.BUILD_UPGRADES, asp = [];
    let title = '', desc = '', now = [];
    const push = (key, name, lvl, max, cost, prog, by, next) => asp.push({ key, name, lvl, max, cost, prog: prog || 0, by, next, iron: by === 'feed' ? 0 : Sim.ironFor(key, lvl + 1), stone: by === 'feed' || lvl >= max ? 0 : Sim.stoneFor(key, lvl + 1) });
    if (kind === 'fire' && !o.main) {
      title = 'Костёр'; desc = 'Небольшой костёр: светит, лечит и отпугивает теней. Подбрасывайте бревна, стоя рядом.';
      now = [`Топливо: ${Math.floor(o.fuel)}/${Sim.fireCap(G, o)}`];
    } else if (kind === 'fire') {
      title = 'Главный костёр'; desc = 'Лечит игроков, жжёт монстров, отпугивает теней. Уровень определяет территорию лагеря и редкость умений. Правый клик по костру с бревнами в рюкзаке — сразу отдать их все в огонь.';
      now = [`Территория: ${Sim.territory(G)}`, `Редкость умений: ${cfg.TIER_NAMES[Math.min(3, G.fireLevel - 1)]}`, Sim.fowRadius(G) < Infinity ? `Туман войны: ${Sim.fowRadius(G)} от лагеря` : 'Открыт весь мир'];
      const tr = cfg.TERRITORY_RADIUS[Math.min(cfg.TERRITORY_RADIUS.length - 1, G.fireLevel)];
      const cap = Sim.fireCap(G, o);
      desc += ' Подойдите с бревнами или углём — они сами уходят в огонь. Заполните шкалу до конца — костёр получит уровень, и шкала расширится.';
      now = [`Топливо: ${Math.floor(o.fuel)}/${cap} (прогорает ${cfg.FIRE_BURN_RATE}/с)`].concat(now);
      push('fire', 'Шкала костра', G.fireLevel, Sim.fireMaxLevel(), cap, Math.floor(o.fuel), 'feed', G.fireLevel < Sim.fireMaxLevel() ? `шкала +${cfg.FIRE_LEVEL_STEPS[G.fireLevel]}, ${G.fireLevel + 1 >= Sim.fireMaxLevel() ? 'туман войны исчезнет — откроется весь мир' : `туман войны отступит до ${cfg.FOW_RADIUS[G.fireLevel]}`}, умения «${cfg.TIER_NAMES[Math.min(3, G.fireLevel)]}»` : 'максимальный уровень — поддерживайте огонь');
    } else if (kind === 'kitchen') {
      title = 'Полевая кухня'; desc = 'Подойдите — сырая еда из рюкзака начнёт готовиться. Готовка идёт, пока горит главный костёр.';
      now = [`Готовит одновременно: ${o.lvl}`, `В очереди: ${o.queue ? o.queue.length : 0}`];
      push('kitchen', 'Кухня', o.lvl, cfg.KITCHEN_MAX_LEVEL, lvlCost(o.lvl), o.up, 'any', `${o.lvl + 1} блюд одновременно`);
    } else if (kind === 'mill') {
      title = 'Лесопилка'; desc = 'Подойдите — бревна, железо, камень и шкуры из рюкзака выгрузятся (шкуры — в кладовую, лавка продаёт их сама; шкуры можно сдать и правым кликом). Пилит бревна в доски.';
      now = [`На складе: доски ${o.planks}, уголь ${o.coal || 0}, железо ${o.iron || 0}, камень ${o.stone || 0}, шкуры ${o.hides || 0}`, `Пилит одновременно: ${Sim.millLines(o)} бревна (сейчас ${(o.saws || []).length})`, `Бревна в очереди: ${o.logs}/${cfg.MILL.queueMax}`];
      if (Sim.hasMod(o, 'robot')) now.push(`Робот-лесоруб возит бревна ${H.on() ? (o.botTo === 'kiln' ? 'в углежог: топливо для костра' : 'на лесопилку: доски') : o.botTo === 'kiln' ? 'в углежог' : 'на лесопилку'}`);
      push('mill', 'Лесопилка', o.lvl, cfg.MILL.maxLevel, millLvlCost(o.lvl), o.up, 'any', `${Sim.millLines({ lvl: o.lvl + 1 })} бревен пилится одновременно`);
    } else {
      const S = cfg.STRUCTURES[o.kind], up = o.up || {}, bl = Sim.bl(o);
      title = S.name;
      if (o.kind === 'wall') { desc = 'Монстры не могут пройти и пытаются сломать. С модулем программиста бьёт током.'; now = [`Прочность: ${Math.round(o.hp)}/${Math.round(o.mhp)}`]; }
      if (o.kind === 'tower') { desc = 'Разгоняет туман вокруг. Инженер ставит на неё пушку (T рядом), программист — модуль (T рядом): без пушки модуль превращает вышку в лазер.'; now = [`Прочность: ${Math.round(o.hp)}/${Math.round(o.mhp)}`, o.armed ? 'Пушка установлена' : 'Без пушки', o.mod ? 'Модуль установлен' : 'Без модуля']; }
      if (o.kind === 'turret') { desc = 'Автоматически стреляет по монстрам. Урон растёт с инженерией владельца и с каждой ночью.'; now = [`Прочность: ${Math.round(o.hp)}/${Math.round(o.mhp)}`, o.mod ? 'Модуль «Наведение»' : 'Без модуля']; }
      if (o.kind === 'shop') { if (AB.Survival.on(G)) { desc = 'Контракт Выживания: не торгует - каждый уровень лавки повышает награду за босса.'; now = [`Контракт: +${Math.round(cfg.SV_CONTRACTS.shop * Sim.bl(o) * 100)}% к награде босса`]; } else { desc = 'Подойдите со шкурами, готовой едой или досками — товары сдаются и медленно продаются, рядом появляются монеты.'; now = [`Товаров: ${o.stockN !== undefined ? o.stockN : (o.stock || []).length}`, `Продажа: ${Math.round(Sim.shopSellTime(o) * 10) / 10} с/товар`]; } }
      if (o.kind === 'exchange') { if (AB.Survival.on(G)) { desc = 'Контракт Выживания: не майнит и не торгует - каждый уровень биржи повышает награду за босса (изредка ночь-обвал).'; now = [`Контракт: +${Math.round(cfg.SV_CONTRACTS.exchange * Sim.bl(o) * 100)}% к награде босса`]; } else { desc = 'Майнит монеты. Подойдите, чтобы покупать и продавать AviCoin.'; now = [`Майнинг: ${Sim.exMine(G, o)} $ раз в ${Math.round(Sim.exRate(o))} с`, `Курс: ${G.crypto.price} $`]; } }
      if (o.kind === 'kiln') { desc = H.on() ? `Делает из бревен уголь - топливо для костра. ${cfg.KILN.logsPerCoal} бревен = 1 уголь = ${cfg.FUEL_VALUES.coal} топлива, это выгоднее, чем жечь бревна. Обжиг идёт около ${Math.round(cfg.HARDCORE.kiln.burn / 60)} минут, потом уголь сам уходит в главный костёр. Бревна отдайте, просто подойдя к печи, или пусть их возит робот-лесоруб.` : `Подойдите - бревна из рюкзака уйдут в печь. За каждые ${cfg.KILN.logsPerCoal} бревен из углежога выпадает уголь: отнесите его в главный костёр.`; now = [H.on() ? `Бревен в печи: ${o.logs || 0}` + (o.logs >= cfg.KILN.logsPerCoal ? ' - уголь обжигается' : `, для обжига нужно ${cfg.KILN.logsPerCoal}`) : `Бревен в печи: ${(o.logs || 0) % cfg.KILN.logsPerCoal}/${cfg.KILN.logsPerCoal}`, `Прочность: ${Math.round(o.hp)}/${Math.round(o.mhp)}`]; }
      if (o.kind === 'workshop') { desc = `Подойдите, чтобы улучшить топор. На ур. ${cfg.PICKAXE_CRAFT.workshopLevel} здесь делают кирку. Каждый уровень мастерской усиливает боевые навыки всех игроков.`; now = [`Урон навыков: +${Math.round(cfg.BUILD_UPGRADES.workshop.abDmg * (bl - 1) * 100)}%`]; }
      if (o.kind === 'townhall') { if (AB.Survival.on(G)) { desc = 'Контракт Выживания: каждый уровень ратуши повышает награду за босса.'; now = [`Контракт: +${Math.round(cfg.SV_CONTRACTS.townhall * Sim.bl(o) * 100)}% к награде босса`]; } else { desc = 'Снижает содержание всех построек и каждый рассвет собирает налог.'; now = [`Скидка на содержание: ${Sim.thDiscount(o)}%`, `Налог: ~${Sim.thTax(G, o)} $/день`]; } }
      if (o.kind === 'tower') push('tl', 'Вышка', o.tl || 1, cfg.TOWER_LEVELS.max, cfg.TOWER_LEVELS.cost[(o.tl || 1) - 1], up.tl, 'architect', `+${cfg.TOWER_LEVELS.hp * 100}% прочности, +${cfg.TOWER_LEVELS.range * 100}% дальности`);
      if ((o.kind === 'tower' && o.armed) || o.kind === 'turret') push('cl', o.kind === 'turret' ? 'Турель' : 'Пушка', o.cl || 1, cfg.CANNON_LEVELS.max, cfg.CANNON_LEVELS.cost[(o.cl || 1) - 1], up.cl, 'engineer', `+${cfg.CANNON_LEVELS.dmg * 100}% урона`);
      if (o.mod) push('ml', 'Модуль', o.ml || 1, cfg.MODULE_LEVELS.max, cfg.MODULE_LEVELS.cost[(o.ml || 1) - 1], up.ml, 'programmer', `+${cfg.MODULE_LEVELS.mult * 100}% силы модуля`);
      const B = BU[o.kind];
      if (B) {
        const nx = ({ wall: () => `+${B.hp * 100}% прочности`, shop: () => AB.Survival.on(G) ? `+${Math.round(cfg.SV_CONTRACTS.shop * 100)}% к награде босса` : `продажа на ${B.speed * 100}% быстрее, цены +${B.price * 100}%`, exchange: () => AB.Survival.on(G) ? `+${Math.round(cfg.SV_CONTRACTS.exchange * 100)}% к награде босса` : `+${B.mine} $ за майнинг, на ${B.rate * 100}% чаще`, workshop: () => `урон боевых навыков +${Math.round(B.abDmg * bl * 100)}%`, townhall: () => AB.Survival.on(G) ? `+${Math.round(cfg.SV_CONTRACTS.townhall * 100)}% к награде босса` : `скидка +${B.discount}%, налог +${B.tax * 100}%` })[o.kind]();
        push('bl', title, bl, B.max, B.cost[bl - 1], up.bl, B.by, nx);
      }
      const u = cfg.UPKEEP[o.kind]; if (u && u[0] + u[1] * Math.max(0, bl - 1) > 0) now.push(`Содержание: ${u[0] + u[1] * Math.max(0, bl - 1)} $/день`);
    }
    // модификации
    const mk = kind === 'struct' ? o.kind : kind === 'fire' ? (o.main ? 'fire' : null) : kind;
    const noMod = AB.Survival.on(G) && (mk === 'shop' || mk === 'exchange' || mk === 'townhall' || mk === 'workshop'); // в Выживании у эконом-зданий нет модов - только контракт
    const mods = !noMod && mk && cfg.BUILD_MODS[mk] ? cfg.BUILD_MODS[mk].map(m => Object.assign({ on: Sim.hasMod(o, m.id) }, m)) : [];
    return { o, kind, title, desc, now, asp, mods, ref: Sim.refOf(o, kind) };
  };
  // Ссылки на здания для команд: 'k' кухня, 'm' лесопилка, 'f<id>' костёр, 's<id>' постройка
  Sim.refOf = (o, kind) => kind === 'kitchen' ? 'k' : kind === 'mill' ? 'm' : kind === 'fire' ? 'f' + o.id : 's' + o.id;
  Sim.buildingByRef = function (G, ref) {
    if (typeof ref !== 'string') return null;
    if (ref === 'k') return G.kitchen ? Sim.buildingInfo(G, G.kitchen, 'kitchen') : null;
    if (ref === 'm') return G.store ? Sim.buildingInfo(G, G.store, 'mill') : null;
    const id = +ref.slice(1);
    if (ref[0] === 'f') { const f = G.fires.find(q => q.id === id); return f ? Sim.buildingInfo(G, f, 'fire') : null; }
    if (ref[0] === 's') { const o = G.structs.find(q => q.id === id); return o ? Sim.buildingInfo(G, o, 'struct') : null; }
    return null;
  };
  // Здание под точкой мира (для правого клика)
  Sim.buildingAt = function (G, x, y) {
    const OR = C().OBSTACLE_RADIUS, c = [];
    if (G.kitchen) c.push([G.kitchen, 'kitchen', OR.kitchen + 14]);
    if (G.store) c.push([G.store, 'mill', OR.mill + 14]);
    for (const f of G.fires) c.push([f, 'fire', 26]);
    for (const s of G.structs) c.push([s, 'struct', s.r + 14]);
    let best = null, bd = Infinity;
    for (const [o, k, r] of c) { const d = Math.hypot(o.x - x, (o.y - 14) - y); if (d < r + 14 && d < bd) { bd = d; best = Sim.refOf(o, k); } }
    return best;
  };
  Sim.canUpgrade = (p, a) => a.by === 'any' || p.prof === a.by;  // 'feed' — только подбрасыванием топлива

  Sim.nearestBuilding = function (G, p) {
    const R2 = C().UPGRADE_RANGE ** 2;
    const c = [];
    const f = G.fires.find(q => q.main); if (f) c.push([f, 'fire']);
    if (G.kitchen) c.push([G.kitchen, 'kitchen']);
    if (G.store) c.push([G.store, 'mill']);
    for (const s of G.structs) c.push([s, 'struct']);
    let best = null, bd = R2;
    for (const [o, k] of c) { const d = AB.dist2(p.x, p.y, o.x, o.y); if (d < bd) { bd = d; best = [o, k]; } }
    return best ? Sim.buildingInfo(G, best[0], best[1]) : null;
  };
  // для подсказки U: первая грань, которую этот игрок может улучшить
  Sim.upgradeInfo = function (G, p) {
    const b = Sim.nearestBuilding(G, p);
    if (!b) return null;
    const a = b.asp.find(x => Sim.canUpgrade(p, x) && x.lvl < x.max && x.cost != null) || b.asp.find(x => Sim.canUpgrade(p, x));
    return a ? Object.assign({ o: b.o }, a) : null;
  };

  // эффекты уровней
  Sim.shopSellTime = (s) => C().SHOP.sellTime / (1 + C().BUILD_UPGRADES.shop.speed * (Sim.bl(s) - 1)) / (Sim.hasMod(s, 'fair') ? 2 : 1);
  Sim.shopPrice = (s, k) => Math.max(1, Math.round((C().SHOP.prices[k] || 1) * (1 + C().BUILD_UPGRADES.shop.price * (Sim.bl(s) - 1)) * (Sim.hasMod(s, 'buyer') ? 1.4 : 1) * (Sim.hasMod(s, 'butcher') && k.startsWith('cooked') ? 2 : 1)));
  Sim.exRate = (s) => C().EXCHANGE.mineEvery / (1 + C().BUILD_UPGRADES.exchange.rate * (Sim.bl(s) - 1));
  Sim.exMine = (G, s) => { const o = G.players.find(p => p.id === s.owner) || { st: {} }; return (C().EXCHANGE.mineCoins + Math.floor((o.st.eng || 0) / 4) + C().BUILD_UPGRADES.exchange.mine * (Sim.bl(s) - 1)) * (Sim.hasMod(s, 'farm') ? 2 : 1); };
  Sim.thDiscount = (s) => C().TOWNHALL.upkeepDiscount + C().BUILD_UPGRADES.townhall.discount * (Sim.bl(s) - 1) + (Sim.hasMod(s, 'treasury') ? 20 : 0);
  Sim.thTax = (G, s) => Math.round((C().TOWNHALL.taxBase + Math.floor(G.structs.length / C().TOWNHALL.taxPerStructs)) * (1 + C().BUILD_UPGRADES.townhall.tax * (Sim.bl(s) - 1)) * (Sim.hasMod(s, 'tax') ? 2 : 1));

  function upgradeNear(G, p, key, ref) {
    const cfg = C(), b = ref ? Sim.buildingByRef(G, ref) : Sim.nearestBuilding(G, p);
    if (!b) { Sim.msg(G, 'Подойдите к зданию, чтобы улучшить его', p.id, '#aab4aa'); return; }
    const info = key ? b.asp.find(a => a.key === key) : (b.asp.find(x => Sim.canUpgrade(p, x) && x.lvl < x.max && x.cost != null) || b.asp[0]);
    if (!info) { Sim.msg(G, `${b.title}: улучшений нет`, p.id); return; }
    if (info.by === 'feed') { Sim.msg(G, 'Костёр растёт от топлива: подойдите с бревнами или углём', p.id, '#ffc46b'); return; }
    if (!Sim.canUpgrade(p, info)) { Sim.msg(G, `${info.name} улучшает ${PROF_NAME(info.by)}`, p.id, '#ff9d7a'); return; }
    if (info.lvl >= info.max || info.cost == null) { Sim.msg(G, `${info.name}: максимальный уровень`, p.id); return; }
    // улучшение по ссылке из меню тоже требует подойти (иначе кач с другого конца карты)
    if (ref && AB.dist(p.x, p.y, b.o.x, b.o.y) > cfg.UPGRADE_RANGE) { Sim.msg(G, 'Подойдите ближе к зданию', p.id, '#ff9d7a'); return; }
    const have = Sim.woodOf(G, p);
    if (have < info.cost) { Sim.msg(G, `${info.name}: нужно ${info.cost} досок, на складе ${have}`, p.id, '#ff9d7a'); return; }
    if (info.iron && Sim.ironOf(G, p) < info.iron) { Sim.msg(G, `${info.name}: для ур. ${info.lvl + 1} нужно железо ×${info.iron} (есть ${Sim.ironOf(G, p)})`, p.id, '#ff9d7a'); return; }
    if (info.stone && Sim.stoneOf(G, p) < info.stone) { Sim.msg(G, `${info.name}: для ур. ${info.lvl + 1} нужен камень ×${info.stone} (есть ${Sim.stoneOf(G, p)}). Камень добывают киркой`, p.id, '#ff9d7a'); return; }
    Sim.spendWood(G, p, info.cost);
    if (info.iron) Sim.spendIron(G, p, info.iron);
    if (info.stone) Sim.spendStone(G, p, info.stone);
    const o = b.o;
    if (info.key === 'fire') {
      G.fireLevel++; o.fuel = cfg.FIRE_FUEL_MAX;
      Sim.msg(G, `Костёр ур. ${G.fireLevel}! Территория расширена, новые умения: «${cfg.TIER_NAMES[Math.min(3, G.fireLevel - 1)]}»`, -1, cfg.TIER_COLORS[Math.min(3, G.fireLevel - 1)]);
      Sim.fx(G, { k: 'fireup', x: o.x, y: o.y });
      Sim.onFireLevel(G);
      return;
    }
    let lv;
    if (info.key === 'kitchen' || info.key === 'mill') lv = ++o.lvl;
    else if (info.key === 'tl') { lv = o.tl = (o.tl || 1) + 1; const k = 1 + cfg.TOWER_LEVELS.hp; o.mhp *= k; o.hp = Math.min(o.mhp, o.hp * k); }
    else if (info.key === 'cl') lv = o.cl = (o.cl || 1) + 1;
    else if (info.key === 'ml') lv = o.ml = (o.ml || 1) + 1;
    else if (info.key === 'bl') {
      lv = o.bl = Sim.bl(o) + 1;
      if (o.kind === 'wall') { const k = 1 + cfg.BUILD_UPGRADES.wall.hp; o.mhp *= k; o.hp = Math.min(o.mhp, o.hp * k); }
    }
    Sim.msg(G, `${info.name} улучшен до ур. ${lv}!`, -1, '#8fe08a');
    Sim.fx(G, { k: 'fireup', x: o.x, y: o.y });
  }

  function setMod(G, p, ref, id) {
    const cfg = C(), b = Sim.buildingByRef(G, ref);
    if (!b) return;
    if (AB.dist(p.x, p.y, b.o.x, b.o.y) > cfg.UPGRADE_RANGE) { Sim.msg(G, 'Подойдите ближе к зданию', p.id, '#ff9d7a'); return; }
    const m = b.mods.find(q => q.id === id);
    if (!m) return;
    if (m.on) { Sim.msg(G, `«${m.name}» уже установлена`, p.id); return; }
    const MC = cfg.MOD_COST;
    if (Sim.woodOf(G, p) < MC.planks || G.coins < MC.coins) { Sim.msg(G, `Модификация стоит ${MC.planks} досок и ${MC.coins} $`, p.id, '#ff9d7a'); return; }
    Sim.spendWood(G, p, MC.planks); G.coins -= MC.coins;
    const o = b.o;
    o.bmod = (Array.isArray(o.bmod) ? o.bmod : o.bmod ? [o.bmod] : []).concat(id); // моды дополняют друг друга
    if (id === 'fort') { o.mhp *= 1.8; o.hp *= 1.8; }
    Sim.msg(G, `${b.title}: модификация «${m.name}»`, -1, '#8fe08a');
    Sim.fx(G, { k: 'module', x: o.x, y: o.y });
  }

  // Экономическое здание профессии (клавиша H)
  function buildEcon(G, p, x, y) {
    const cfg = C(), kind = cfg.ECON_BUILDINGS[p.prof];
    if (!kind) return;
    if (G.structs.some(q => q.kind === kind && q.owner === p.id)) { Sim.msg(G, `${cfg.STRUCTURES[kind].name} уже построена`, p.id, '#ff9d7a'); return; }
    const d = AB.dist(p.x, p.y, x, y);
    if (d > cfg.BUILD_RANGE) { x = p.x + (x - p.x) / d * cfg.BUILD_RANGE; y = p.y + (y - p.y) / d * cfg.BUILD_RANGE; }
    buildStruct(G, p, kind, x, y);
  }

  // Углежог (клавиша G): строит любой игрок, один на команду
  function buildKiln(G, p, x, y) {
    const cfg = C();
    if (G.structs.some(q => q.kind === 'kiln')) { Sim.msg(G, 'Углежог уже построен', p.id, '#ff9d7a'); return; }
    const d = AB.dist(p.x, p.y, x, y);
    if (d > cfg.BUILD_RANGE) { x = p.x + (x - p.x) / d * cfg.BUILD_RANGE; y = p.y + (y - p.y) / d * cfg.BUILD_RANGE; }
    buildStruct(G, p, 'kiln', x, y);
  }

  function cryptoTrade(G, p, c, n) {
    const cr = G.crypto;
    if (!G.structs.some(s => s.kind === 'exchange' && AB.dist2(p.x, p.y, s.x, s.y) < 90 * 90)) { Sim.msg(G, 'Подойдите к бирже', p.id, '#ff9d7a'); return; }
    if (c === 'cbuy') {
      const k = Math.min(n | 0 || 1, Math.floor(G.coins / cr.price));
      if (k <= 0) { Sim.msg(G, `Нужно ${Math.ceil(cr.price)} $ за 1 AviCoin`, p.id, '#ff9d7a'); return; }
      G.coins -= Math.ceil(cr.price * k); cr.held += k;
      Sim.fx(G, { k: 'skill', x: p.x, y: p.y, pid: p.id, s: `Куплено ${k} AviCoin`, t: 2 });
    } else {
      const k = n === 'all' ? cr.held : Math.min(n | 0 || 1, cr.held);
      if (k <= 0) return;
      const got = Math.floor(cr.price * k);
      cr.held -= k; G.coins += got;
      Sim.fx(G, { k: 'sold', x: p.x, y: p.y, n: got });
    }
  }

  function buildStruct(G, p, kind, x, y) {
    const cfg = C(), S = cfg.STRUCTURES[kind];
    if (G.players.some(q => !q.dead && AB.dist(q.x, q.y, x, y) < S.radius + cfg.PLAYER_RADIUS + 2)) { Sim.msg(G, 'Нельзя строить на игроке — отойдите или выберите другое место', p.id, '#ff9d7a'); return; }
    const cost = Sim.buildCost(p, S.cost);
    if (Sim.woodOf(G, p) < cost) { pay(G, p, cost); return; }
    if (!placeOk(G, p, x, y, S.radius)) return;
    pay(G, p, cost);
    const mhp = S.hp * (1 + (p.st.structHp || 0) / 100);
    G.structs.push({ id: G.nextId++, kind, x, y, hp: mhp, mhp, r: S.radius, owner: p.id, armed: false, mod: false, cd: 0, a: 0, stock: [], sellT: 0, tl: 1, cl: 1, ml: 1, up: {} });
    Sim.fx(G, { k: 'build', x, y });
  }

  function engineerBuild(G, p, x, y) {
    const cfg = C();
    // рядом с вышкой — поставить пушку
    const tw = G.structs.find(s => s.kind === 'tower' && !s.armed && AB.dist(s.x, s.y, x, y) < 50);
    if (tw) {
      if (!pay(G, p, Sim.buildCost(p, cfg.CANNON.cost))) return;
      tw.armed = true; tw.armedBy = p.id;
      Sim.msg(G, 'Пушка установлена на вышку!', -1, '#ffb23a');
      Sim.fx(G, { k: 'build', x: tw.x, y: tw.y - 30 });
      return;
    }
    const max = cfg.TURRET.baseMax + Math.floor((p.st.eng || 0) / cfg.TURRET.perEng) + (p.st.turretMax || 0);
    const have = G.structs.filter(s => s.kind === 'turret' && s.owner === p.id).length;
    if (have >= max) { Sim.msg(G, `Максимум турелей: ${max} (растёт с инженерией)`, p.id, '#ff9d7a'); return; }
    buildStruct(G, p, 'turret', x, y);
  }

  function installModule(G, p, x, y) {
    const cfg = C();
    let best = null, bd = 70 * 70, kind = null;
    const test = (o, k) => { const d = AB.dist2(o.x, o.y, x, y); if (!o.mod && d < bd) { bd = d; best = o; kind = k; } };
    // модули есть только для этих видов (на остальные ставить нечего — раньше падало/не давало эффекта)
    G.structs.forEach(s => { const k = s.kind === 'turret' ? 'turret' : s.kind === 'tower' ? (s.armed ? 'turret' : 'tower') : s.kind === 'wall' ? 'wall' : null; if (k) test(s, k); });
    G.fires.forEach(f => test(f, 'fire'));
    if (!best) { Sim.msg(G, 'Наведите курсор на постройку или костёр без модуля', p.id, '#ff9d7a'); return; }
    if (!pay(G, p, cfg.MODULE_COST)) return;
    best.mod = true; best.modBy = p.id;
    Sim.msg(G, `Модуль «${cfg.MODULES[kind].name}» установлен`, -1, '#5aa8ff');
    Sim.fx(G, { k: 'module', x: best.x, y: best.y });
  }

  /* ======================= СЕТЬ ======================= */
  const r1 = (v) => Math.round(v * 10) / 10;
  // [id, hp, dead, sap(-1 пень / 1 побег / 0 дерево), время начала роста, x, y, tx, ty, v, s]
  const treeRec = (t) => [t.id, Math.round(t.hp * 10) / 10, t.dead ? 1 : 0, t.dead ? (t.sap >= 0 ? 1 : -1) : 0, Math.round((t.sg || 0) * 10) / 10, r1(t.x), r1(t.y), t.tx, t.ty, t.v, Math.round(t.s * 100) / 100];
  function stCompact(st) { const o = {}; for (const k in st) if (st[k]) o[k] = Math.round(st[k] * 100) / 100; return o; }
  Sim.snapshot = function (G, full) {
    const W = G.W;
    // гостю - только монстры и дропы рядом с ним (боссы - всегда: полоска и миникарта)
    const far2 = (C().NET_FAR || 2000) ** 2, eyes = G.players.filter(p => p.id !== 0 && !p.left);
    const near = (o) => eyes.some(p => AB.dist2(o.x, o.y, p.x, p.y) < far2);
    if (!G.pxSent) G.pxSent = {};
    G.pxT = (G.pxT || 0) + 1;
    const refresh = G.pxT >= (C().NET_PX_REFRESH || 5) * (C().NET_SNAPSHOT_HZ || 15);
    if (refresh) G.pxT = 0;
    const s = {
      t: 's', c: G.clock, hunt: G.hunt, lit: G.lit, o: G.over, k: G.stats.kills, fl: G.fireLevel, nb: G.nextBoss,
      p: G.players.map(p => {
        const o = {
          id: p.id, x: r1(p.x), y: r1(p.y), a: r1(p.a), hp: r1(p.hp), mh: r1(p.mhp), f: r1(p.food), d: p.dead ? 1 : 0, rs: r1(p.rs),
          sw: r1(p.sw), sk: p.sk, sa: r1(p.sa), tp: p.tp, h: r1(p.hurt), mv: p.moving ? 1 : 0,
          abt: p.ab.map(a => r1(Math.max(0, (p.abT && p.abT[a.id]) || 0))), xp: r1(p.xp), arr: p.arr || 0, sh: Math.round(p.sh || 0), lf: p.left ? 1 : 0, sl: p.slowT > 0 ? p.slowPct : 0,
        };
        if (H.on()) { o.dashEnd = p.dashEnd; o.moveEnd = p.moveEnd; o.comboEnd = p.comboEnd; o.spellEnd = p.spellEnd; o.mana = Math.round(p.mana || 0); }
        // редко меняющееся (инвентарь, умения, снаряжение, предложения) - только при изменении и раз в NET_PX_REFRESH с
        const px = {
          n: p.name, pr: p.prof, gifts: p.gifts, tal: p.tal, dirs: p.dirs, fus: p.fus, bp: p.bp, rsp: p.rsp, au: p.auto, inv: p.inv, ab: p.ab.map(a => [a.id, a.lv, (a.mods || []).join(','), a.pwBonus || 0]), xl: p.xl, aq: p.aq, ao: p.ao, ms: p.mast || {},
          mo: p.mo || [], ax: p.axe || 1, pk: p.pick || 0, bu: p.bagUp || 0, mg: p.mgBought || {}, lv: p.level, q: p.queue, of: p.offers, sks: p.skills.map(q => q.id + ':' + q.tier + ':' + (q.sup || 0)), st: stCompact(p.st), rr: p.rr, swl: p.swl, eq: p.eq || {}, wd: p.wd || [],
        };
        const js = JSON.stringify(px);
        if (full || refresh || G.pxSent[p.id] !== js) { o.px = px; G.pxSent[p.id] = js; }
        return o;
      }),
      m: G.monsters.filter(m => m.boss || near(m)).map(m => [m.id, MON_TYPES.indexOf(m.type), r1(m.x), r1(m.y), r1(m.a), Math.round(m.hp), Math.round(m.maxHp), m.hurt > 0 ? 1 : 0,
        (m.guard ? 1 : 0) | (m.hunter ? 2 : 0) | (m.st === 'chase' ? 4 : 0) | ((m.atk || 0) > 0 ? 8 : 0) | (m.burn ? 16 : 0) | (m.slowT > 0 ? 32 : 0) | (m.act ? 64 : 0) | (m.mark > 0 ? 128 : 0) | (m.nodrop ? 256 : 0) | (m.iceEnd > G.clock ? 512 : 0),
        m.dying > 0 ? r1(m.dying) : 0, m.act ? m.act.k : 0, m.es ? [Math.round(m.es * 100) / 100, m.en] : 0, m.lv || 1, m.site >= 0 ? m.site : -1, m.aff ? m.aff.join(',') : 0, H.on() ? (m.stunT > 0 ? -2 : m.rec > 0 ? -1 : m.wu > 0 ? Math.ceil(100 * m.wu / m.wuMax) : 0) : m.wu > 0 ? (m.sup ? 2 : 1) : 0, m.el || 0]),
      pr: G.projs.map(p => [p.id, p.k, r1(p.x), r1(p.y), Math.round(p.vx), Math.round(p.vy), Math.round(p.d0 || 0)]),
      ep: G.eprojs.map(e => [r1(e.x), r1(e.y), Math.round(e.vx), Math.round(e.vy), e.lk || 0]),
      hz: G.hz && G.hz.length ? G.hz.map(z => [z.k, r1(z.x), r1(z.y), z.r, Math.round(z.a * 100) / 100, z.len, z.w, Math.round(z.t / z.life * 100) / 100]) : 0,
      te: G.tele.map(t => [t.sh, r1(t.x), r1(t.y), t.r || 0, r1(t.a || 0), t.len || 0, t.w || 0, Math.round(t.t / t.dur * 100) / 100, t.fr, t.lk || 0]),
      stc: G.structs.map(q => [q.id, q.kind, r1(q.x), r1(q.y), Math.round(q.hp), Math.round(q.mhp), q.owner, q.armed ? 1 : 0, q.mod ? 1 : 0, r1(q.a), q.stock ? q.stock.length : 0, q.stock && q.stock.length ? Math.round(q.sellT / C().SHOP.sellTime * 100) / 100 : 0, q.tl || 1, q.cl || 1, q.ml || 1, q.up || {}, q.bl || 1, q.bmod || 0, q.logs || 0]),
      mc: G.merchant ? [G.merchant.x, G.merchant.y] : 0,
      mn: G.mines.map(q => [r1(q.x), r1(q.y), q.look || 0]),
      bt: G.bots.map(b => [b.id, b.ab, r1(b.x), r1(b.y), r1(b.a), Math.round(b.life / b.max * 100) / 100]),
      d: G.drops.filter(near).map(d => d.v > 1 ? [d.id, d.k, r1(d.x), r1(d.y), d.v] : [d.id, d.k, r1(d.x), r1(d.y)]),
      f: G.fires.map(f => [r1(f.x), r1(f.y), r1(f.fuel), f.main ? 1 : 0, f.lvl, f.mod ? 1 : 0, f.lm, f.cap || Sim.fireCap(G, f), f.bmod || 0, f.town === undefined ? -1 : f.town]),
      ch: W.sites.filter(s2 => s2.opened).map(s2 => s2.id),
      so: [G.store.x, G.store.y, G.store.logs, G.store.planks, G.store.lvl, G.store.up, (G.store.saws || []).map(v => Math.round(v)), G.store.coal || 0, G.store.bmod || 0, G.store.iron || 0, G.store.stone || 0, G.store.hides || 0, G.store.botTo || 0],
      dr: G.deer ? [r1(G.deer.x), r1(G.deer.y), r1(G.deer.a), G.deer.wu > 0 ? 1 : 0, G.deer.mv] : 0,
      lb: G.lbot ? [r1(G.lbot.x), r1(G.lbot.y), G.lbot.st, G.lbot.n, r1(G.lbot.a), G.lbot.mv || 0, G.lbot.sw > 0 ? 1 : 0] : 0,
      eco: [G.coins, G.fireUp, G.debt, G.upkeepLast, Math.round(G.crypto.price * 10) / 10, G.crypto.held, G.crypto.hist],
      bag: G.players.map(p => p.bagUp || 0),
      kl: [G.kitchen.lvl, G.kitchen.up, G.kitchen.bmod || 0],
      kc: [G.kitchen.x, G.kitchen.y, G.kitchen.slots.map(q => [q.k, Math.round(q.t / C().COOKING[q.k].time * 100) / 100]), G.kitchen.queue.length, G.kitchen.ready || {}],
      fx: G.fxOut,
      wx: [G.wx.id, Math.round(G.wx.t)],
      ts: full || G.tsDirty ? G.tstock : undefined,
      bo: G.bolts.map(b => [r1(b.x), r1(b.y), b.r, Math.round(b.t / b.dur * 100) / 100]),
    };
    const trees = [], bushes = [];
    // залежи: [id, прочность, разбита]
    const ores = [];
    if (full) (W.ores || []).forEach(o => { if (o.dead || o.hp < C().ORE_HITS) ores.push([o.id, o.hp, o.dead ? 1 : 0]); });
    else if (G.oreDirty) G.oreDirty.forEach(id => { const o = W.ores[id]; ores.push([o.id, o.hp, o.dead ? 1 : 0]); });
    if (G.oreDirty) G.oreDirty.clear();
    s.or = ores;
    if (full) {
      W.trees.forEach(t => { if (t.dead || t.hp < C().TREE_HP || t.id >= W.treeBase) trees.push(treeRec(t)); });
      W.bushes.forEach(b => { if (b.berries === 0) bushes.push([b.id, 0]); });
    } else {
      G.treeDirty.forEach(id => { const t = W.trees[id]; trees.push(treeRec(t)); });
      G.bushDirty.forEach(id => bushes.push([id, W.bushes[id].berries]));
    }
    s.tr = trees; s.bu = bushes;
    G.treeDirty.clear(); G.bushDirty.clear();
    G.fxOut = []; G.tsDirty = false;
    return s;
  };

  Sim.applySnapshot = function (G, s, myId) {
    const W = G.W, cfg = C();
    G.clock = s.c; G.hunt = s.hunt; G.lit = s.lit; G.stats.kills = s.k; G.nextBoss = s.nb;
    if (s.fl !== G.fireLevel) { G.fireLevel = s.fl; Sim.onFireLevel(G); }
    if (s.wx) { G.wx = { id: s.wx[0], t: s.wx[1] }; AB.WX = Sim.wxDef(s.wx[0]); }
    if (s.ts) G.tstock = s.ts;
    G.bolts = (s.bo || []).map(a => ({ x: a[0], y: a[1], r: a[2], t: a[3], dur: 1 }));
    const ti = Sim.timeInfo(G.clock); G.day = ti.day; G.isNight = ti.isNight; G.nightF = ti.nightF;
    if (s.o && !G.over) G.over = s.o;
    else if (!s.o && G.over === 'win' && H.on()) G.over = null; // хозяин продолжил после победы
    s.p.forEach(sp => {
      let p = G.players.find(q => q.id === sp.id);
      if (!p) { p = { id: sp.id, x: sp.x, y: sp.y, tp: sp.tp, droneCd: [] }; G.players.push(p); }
      const mine = sp.id === myId;
      if (!mine || sp.tp !== p.tp || sp.d) { p.tx = sp.x; p.ty = sp.y; if (mine || p.x === undefined) { p.x = sp.x; p.y = sp.y; } }
      if (!mine) { p.a = sp.a; p.moving = !!sp.mv; }
      if (H.on()) { p.dashEnd = sp.dashEnd; p.moveEnd = sp.moveEnd; p.comboEnd = sp.comboEnd; p.spellEnd = sp.spellEnd; p.mana = sp.mana || 0; }
      p.hp = sp.hp; p.mhp = sp.mh; p.food = sp.f; p.dead = !!sp.d; p.rs = sp.rs; p.left = !!sp.lf;
      p.sw = sp.sw; p.sk = sp.sk; p.sa = sp.sa; p.tp = sp.tp; p.hurt = sp.h;
      p.xp = sp.xp; p.arr = sp.arr || 0; p.sh = sp.sh; p.slowT = sp.sl ? 1 : 0; p.slowPct = sp.sl || 0;
      const x = sp.px; // редко меняющееся приходит, только когда изменилось
      if (x) {
        p.name = x.n; p.prof = x.pr; p.gifts = x.gifts; p.tal = x.tal; p.dirs = x.dirs; p.fus = x.fus; p.bp = x.bp; p.rsp = x.rsp; p.auto = x.au; p._pp = null; p.inv = x.inv; p.ab = x.ab.map(a => ({ id: a[0], lv: a[1], mods: a[2] ? a[2].split(',') : [], pwBonus: a[3] || 0 })); p.xl = x.xl; p.aq = x.aq; p.ao = x.ao; p.mast = x.ms || {};
        p.eq = x.eq || {}; p.wd = x.wd || []; p.mo = x.mo; p.axe = x.ax; p.pick = x.pk || 0; p.bagUp = x.bu; p.mgBought = x.mg; p.level = x.lv; p.queue = x.q; p.offers = x.of; p.rr = x.rr; p.swl = x.swl;
        p.skills = x.sks.map(q => { const a = q.split(':'); return { id: a[0], tier: +a[1], sup: +a[2] }; });
        const st = {}; AB.Skills.statKeys().forEach(k => st[k] = x.st[k] || 0); p.st = st;
      }
      p.abT = {}; (p.ab || []).forEach((a, i) => p.abT[a.id] = sp.abt[i]);
    });
    const map = new Map(G.monsters.map(m => [m.id, m]));
    G.monsters = s.m.map(a => {
      let m = map.get(a[0]);
      if (!m) m = { id: a[0], x: a[2], y: a[3], vx: 0, vy: 0 };
      m.type = MON_TYPES[a[1]]; m.tx = a[2]; m.ty = a[3]; m.a = a[4]; m.hp = a[5]; m.maxHp = a[6];
      m.hurt = a[7] ? 0.1 : 0; const f = a[8];
      m.guard = !!(f & 1); m.hunter = !!(f & 2); m.st = f & 4 ? 'chase' : 'idle'; m.atk = f & 8 ? 0.2 : 0;
      m.burn = f & 16 ? {} : null; m.slowT = f & 32 ? 1 : 0; m.mark = f & 128 ? 1 : 0; m.nodrop = !!(f & 256);
      m.iceEnd = f & 512 ? G.clock + 0.3 : 0; m.el = a[16] || null;
      m.act = f & 64 ? { k: a[10] } : null;
      m.dying = a[9]; m.r = AB.monRadius(m.type); m.boss = AB.isBoss(m.type); m.lostT = m.lostT || 0;
      if (a[11]) { m.es = a[11][0]; m.en = a[11][1]; m.r *= m.es * eliteK(); m.guard = true; } else { m.es = 0; m.en = null; }
      m.lv = a[12] || 1; m.site = a[13] >= 0 ? a[13] : undefined;
      if (H.on()) { m.wu = Math.max(0, a[15] || 0) / 100; m.wuMax = 1; m.rec = a[15] === -1 ? 1 : 0; m.stunT = a[15] === -2 ? 1 : 0; }
      m.aff = a[14] ? a[14].split(',') : null; m.svPose = H.on() ? 0 : a[15] || 0; // Выживание: аффиксы и замах для позы
      return m;
    });
    G.projs = s.pr.map(a => ({ id: a[0], k: a[1], x: a[2], y: a[3], vx: a[4], vy: a[5], d0: a[6] || 0 }));
    G.eprojs = s.ep.map(a => ({ x: a[0], y: a[1], vx: a[2], vy: a[3], lk: a[4] || 0 }));
    G.tele = s.te.map(a => ({ sh: a[0], x: a[1], y: a[2], r: a[3], a: a[4], len: a[5], w: a[6], prog: a[7], fr: a[8], lk: a[9] }));
    G.hz = (s.hz || []).map(a => ({ k: a[0], x: a[1], y: a[2], r: a[3], a: a[4], len: a[5], w: a[6], prog: a[7] }));
    G.structs = s.stc.map(a => ({ id: a[0], kind: a[1], x: a[2], y: a[3], hp: a[4], mhp: a[5], owner: a[6], armed: !!a[7], mod: !!a[8], a: a[9], r: cfg.STRUCTURES[a[1]].radius, stockN: a[10], sellP: a[11], tl: a[12], cl: a[13], ml: a[14], up: a[15], bl: a[16], bmod: a[17] || null, logs: a[18] || 0 }));
    G.merchant = s.mc ? { x: s.mc[0], y: s.mc[1] } : null;
    G.mines = s.mn.map(a => ({ x: a[0], y: a[1], look: a[2] || null }));
    G.bots = (s.bt || []).map(a => ({ id: a[0], ab: a[1], x: a[2], y: a[3], a: a[4], lf: a[5] }));
    const dmap = new Map(G.drops.map(d => [d.id, d]));
    G.drops = s.d.map(a => { const o = dmap.get(a[0]); return { id: a[0], k: a[1], x: a[2], y: a[3], v: a[4] || 1, age: o ? o.age : 0 }; });
    G.fires = s.f.map((a, i) => ({ id: i, x: a[0], y: a[1], fuel: a[2], main: !!a[3], lvl: a[4], mod: !!a[5], lm: a[6], cap: a[7], bmod: a[8] || null, town: a[9] >= 0 ? a[9] : undefined }));
    s.ch.forEach(id => { if (W.sites[id]) W.sites[id].opened = true; });
    if (s.so) G.store = { x: s.so[0], y: s.so[1], logs: s.so[2], planks: s.so[3], lvl: s.so[4], up: s.so[5], saws: s.so[6], coal: s.so[7], bmod: s.so[8] || null, iron: s.so[9] || 0, stone: s.so[10] || 0, hides: s.so[11] || 0, botTo: s.so[12] || null };
    if (s.dr !== undefined) G.deer = s.dr ? { x: s.dr[0], y: s.dr[1], a: s.dr[2], wu: s.dr[3], mv: s.dr[4] } : null;
    if (s.lb !== undefined) G.lbot = s.lb ? { x: s.lb[0], y: s.lb[1], st: s.lb[2], n: s.lb[3], a: s.lb[4], mv: s.lb[5], sw: s.lb[6] ? 0.25 : 0 } : null;
    if (s.eco) { G.coins = s.eco[0]; G.fireUp = s.eco[1]; G.debt = s.eco[2]; G.upkeepLast = s.eco[3]; G.crypto = { price: s.eco[4], held: s.eco[5], hist: s.eco[6] }; }
    if (s.bag) G.players.forEach((p, i) => { p.bagUp = s.bag[i] || 0; });
    if (s.kc) G.kitchen = { x: s.kc[0], y: s.kc[1], slots: s.kc[2].map(a => ({ k: a[0], prog: a[1] })), queue: new Array(s.kc[3]), ready: s.kc[4] || {}, lvl: s.kl ? s.kl[0] : 1, up: s.kl ? s.kl[1] : 0, bmod: s.kl && s.kl[2] || null };
    s.tr.forEach(a => {
      let t = W.trees[a[0]];
      if (!t) { // новый побег
        t = { id: a[0], x: a[5], y: a[6], tx: a[7], ty: a[8], v: a[9], s: a[10], hp: 0, dead: true, shake: 0 };
        W.trees[a[0]] = t; W.treeAt[a[8] * W.N + a[7]] = a[0]; W.solid[a[8] * W.N + a[7]] = AB.S_TREE;
      }
      if (a[1] < t.hp && !a[2]) { t.shake = 0.35; (W.shaking || (W.shaking = new Set())).add(t); } // затухание - в main.js, только у трясущихся
      t.hp = a[1]; t.dead = !!a[2]; t.sap = a[3] === 1 ? 0 : a[3] === -1 ? -1 : undefined; t.sg = a[4];
    });
    s.bu.forEach(a => { const b = W.bushes[a[0]]; if (b) b.berries = a[1]; });
    (s.or || []).forEach(a => {
      const o = W.ores && W.ores[a[0]]; if (!o) return;
      if (a[1] < o.hp && !a[2]) o.shake = 0.3;
      o.hp = a[1]; o.dead = !!a[2];
      W.solid[o.ty * W.N + o.tx] = o.dead ? AB.S_NONE : AB.S_ROCK;
    });
    if (AB.FX) s.fx.forEach(ev => AB.FX.play(ev));
  };

  function fireLight(f) {
    const cfg = C();
    const mn = cfg.FIRE_MIN_LIGHT;
    return cfg.FIRE_LIGHT_RADIUS * (mn + (1 - mn) * Math.min(1, f.fuel / Math.min((f.cap || cfg.FIRE_FUEL_MAX) * 0.5, cfg.FIRE_LIGHT_FULL || 30))) * (1 + cfg.FIRE_LEVEL_LIGHT * ((f.lvl || 1) - 1)) * (f.lm || 1);
  }
  AB.fireLight = fireLight;
})(window.AB);
