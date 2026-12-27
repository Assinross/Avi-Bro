// Хардкор. Рисуем детали один раз в локальных координатах спрайта.
(function (AB) {
  const Art = AB.ForestArt = {}, cache = new Map(), ink = '#0a101a';
  const { ell, circle } = AB.Sprites;
  function stamp(key, w, h, draw) {
    if (!cache.has(key)) {
      const c = AB.canvas(2 * w, 2 * h), g = c.getContext('2d');
      g.scale(2, 2); g.translate(w / 2, h / 2);
      g.lineJoin = g.lineCap = 'round';
      draw(g); cache.set(key, c);
    }
    return cache.get(key);
  }
  function put(g, c, x, y) {
    g.drawImage(c, x - c.width / 4, y - c.height / 4, c.width / 2, c.height / 2);
  }
  function path(g, d, fill, width = 0, stroke = ink) {
    const p = new Path2D(d);
    if (fill) { g.fillStyle = fill; g.fill(p); }
    if (width) { g.lineWidth = width; g.strokeStyle = stroke; g.stroke(p); }
  }
  function gem(g, x, y, r, color) {
    circle(g, x, y, r + 1, ink); circle(g, x, y, r, color);
    circle(g, x - r * .27, y - r * .3, r * .35, '#fffbd9');
  }

  Art.head = function (ctx, p, o, x, y, up, t) {
    const job = p.prof, hat = o.hat === 'helmet', phones = o.hat === 'phones';
    const blink = !up && (t + (Number(p.id) || 0) * .3) % 4 < .11;
    const c = stamp('face' + job + up + blink, 32, 32, g => {
      ell(g, 0, 0, 12.5, 12, ink);
      ell(g, 0, -.5, 11.1, 10.4, hat ? '#613725' : o.hoodD);
      ell(g, -1, -2, 9.9, 8.9, hat ? '#8a5133' : o.hood);
      path(g, 'M-10 0Q-10 -10 1 -10Q-6 -8 -10 0', '#ffffbb88');
      if (!up) {
        ell(g, 1, 2, 9.7, 8.9, ink);
        ell(g, 1.5, 2.5, 8.5, 7.4, '#b36b46');
        ell(g, 2, 3.2, 7.8, 6.4, o.skin);
        path(g, 'M-7 4Q-9 -8 3 -6L10 -2L7 0L5 -2L1 0L2 -3Q0 0 -4 1L-4 5Z', phones ? '#2b2034' : '#582c1b', 1);
        for (const i of [-1, 1]) {
          const ex = 2 + i * 3.8;
          ell(g, ex, 3, 1.48, blink ? .45 : 2.45, ink);
          if (!blink) circle(g, ex + .4, 2, .62, '#fff');
          ell(g, ex + i, 6, 1.65, .86, '#ed8663');
        }
        path(g, 'M1 6Q2 7.5 4 6', null, 1);
      }
      if (hat) {
        const col = job === 'engineer' ? '#fa922d' : '#ffe4a3';
        path(g, 'M-11 -3Q-11 -13 0 -13Q10 -13 11 -3L13 -1L-12 -1Z', col, 1.6);
        path(g, 'M-11 -4L10 -4L13 -2L-12 -1Z', '#985025', 1);
        path(g, 'M-5 -6Q-5 -13 0 -13L2 -13L1 -6', '#fff3b7', 1);
        if (job === 'engineer') for (const i of [-3, 6]) gem(g, i, -5, 3.7, '#456582');
      } else if (phones) {
        path(g, 'M-11 0Q-10 -17 3 -12Q11 -10 11 0', null, 2, '#91b8ff');
        for (const i of [-10, 11]) {
          ell(g, i, 2, 3.6, 5.3, ink); gem(g, i, 1, 2.6, '#2daeff');
        }
      } else {
        path(g, 'M-9 -4Q-12 -8 -13 -14Q-7 -13 -6 -8L-5 -12L-3 -7', '#ffbc51', 1);
        gem(g, -8, -5, 1.65, '#d44323');
      }
    });
    ctx.save(); ctx.translate(x, y - 1); if (Math.cos(p.a || 0) < 0) ctx.scale(-1, 1);
    put(ctx, c, 0, 0); ctx.restore();
  };
  function bow(g) {
    path(g, 'M-4 -14L-9 0L-4 14', null, .9, '#f4dfb6');
    const arc = 'M-4 -14C-3 -9 5 -10 4 0C5 10 -3 9 -4 14';
    path(g, arc, null, 4); path(g, arc, null, 1.9, '#da8f36');
    path(g, 'M-10 0H15', null, 2.6); path(g, 'M-10 0H15', null, 1.2, '#fff0bd');
    path(g, 'M11 -3L18 0L11 3L12 0Z', '#c4eaf6', 1);
  }
  Art.weapon = function (ctx, job) {
    put(ctx, stamp('tool' + job, 42, 34, g => {
      if (job === 'hunter') return bow(g);
      if (job === 'programmer') {
        path(g, 'M-2 -5H12V-3H18V3H4L1 6H-3Z', '#384473', 2);
        path(g, 'M3 -3H10V0H3ZM13 -3H15V2H13Z', '#65eeff');
      } else {
        path(g, 'M-4 0H13', null, 5); path(g, 'M-4 0H13', null, 2.7, '#bc7645');
        path(g, job === 'engineer' ? 'M9 -2L14 -6L18 -4L14 -2V2L18 4L14 6L9 2Z' :
          'M8 -7H16V-3H14V3H16V7H8V3H10V-3H8Z', '#90a6c4', 1.6);
        gem(g, 12, 0, 1.45, '#ffd157');
      }
    }), 0, 0);
  };

  // У каждой стаи свой силуэт и цвет глаз. Шаг лап отделён от корпуса.
  const skins = {
    wolf: ['#45526c', '#839ab0'], alpha: ['#242440', '#815da5'], bonewolf: ['#676276', '#eadfc0'],
    zombie: ['#234753', '#508991'], ghoul: ['#485238', '#96ac4c', '#ccff32'],
    shade: ['#181b35', '#3b4272', '#68edff'], skeleton: ['#867e80', '#e3d8b7'],
    brute: ['#554051', '#946071'], spider: ['#251c39', '#704365'],
    spitter: ['#295245', '#71b542', '#d2ff43'], archer: ['#344047', '#609070']
  };
  function beast(g, type, hurt, wolf) {
    const [base, light, eye = '#ff3019'] = skins[type], dark = hurt ? '#ffd4ba' : base, hi = hurt ? '#fff' : light;
    if (wolf) {
      path(g, 'M-8 -2Q-22 -2 -22 -12L-18 -9L-19 -13L-8 -8L2 -13L11 -9L12 -2L5 2L-9 2Z', dark, 2);
      path(g, 'M-17 -9L-8 -6L1 -11L-3 -6L-1 -5L-9 -4Z', hi);
      path(g, 'M-2 -12L2 -14L1 -22L8 -17L13 -21L13 -13L19 -8L17 -3L10 -3L4 2L4 -2L-2 0L1 -5L-4 -5L0 -9L-4 -9Z', dark, 1.8);
      path(g, 'M3 -19L8 -15L13 -14L10 -12L4 -14L-1 -10L4 -16Z', hi);
      path(g, 'M3 -8L10 -8L16 -6L12 -2L7 -2L3 0L5 -5L0 -4Z', hi);
      path(g, 'M8 -6L17 -5L13 -1Z', ink); path(g, 'M10 -6L12 -3L13 -5', '#fff');
      ell(g, 17, -8, 3, 2, ink); gem(g, 9, -10, 1.65, eye);
    } else if (type === 'spider') {
      ell(g, -4, -9, 11, 10, ink); ell(g, -4, -9, 9, 8, dark);
      path(g, 'M-10 -15L-4 -13L1 -16L-3 -10L-1 -6Z', hi);
      ell(g, 4, -5, 9, 7, ink);
      for (const i of [-1, 1]) {
        gem(g, 4 + i * 3, -6, 1.9, eye); gem(g, 4 + i * 6, -9, 1, eye);
        ell(g, 4 + i * 4, 1, 1.1, 3, '#f4dfbd', i * .38);
      }
    } else {
      const hood = type === 'archer' || type === 'shade', skull = type === 'skeleton';
      path(g, 'M-6 -11L6 -11L8 3L4 1L3 5L-1 2L-6 4L-6 1L-10 3Z', dark, 2);
      path(g, 'M-6 -8L5 -2M-6 0H5', null, 2, '#271d28'); gem(g, 1, 0, 1, '#c09042');
      if (hood) path(g, 'M-12 -10Q-12 -23 -4 -28L8 -24L13 -12L9 -6L-8 -6Z', hi, 2);
      ell(g, 1, -14, 11.5, 10.9, ink);
      ell(g, 1, -14.6, 9.9, 9.2, hood ? ink : dark);
      if (!hood) {
        path(g, 'M-8 -14Q-7 -25 4 -23L9 -19L5 -20L2 -17L-3 -18Z', hi);
        path(g, 'M-4 -22L-1 -20L-3 -17M-6 -19L-2 -20', null, 1);
        circle(g, 5, -20, 1, base);
      }
      for (const i of [-1, 1]) {
        ell(g, 2 + i * 4.5, -14, skull ? 3.8 : 3.2, 3.6, ink, i * .4);
        gem(g, 2 + i * 4.5, -13.6, 1.55, eye);
      }
      path(g, 'M-3 -8Q2 -12 7 -8L5 -5H-2Z', ink, 1);
      for (const i of [-2, 1, 4]) path(g, 'M' + i + ' -9h2l-1 2.6Z', '#ffedca');
      if (type === 'brute') path(g, 'M-11 -17L-15 -25L-8 -21Q2 -28 9 -21L14 -25L12 -16L3 -18L1 -13L-2 -18Z', '#8990ab', 2);
      if (type === 'spitter') for (let i = 0; i < 3; i++) gem(g, -8 + i * 4, -19 - i % 2 * 4, 2.7, '#a3c418');
      if (type === 'archer') { g.translate(13, -4); g.scale(.75, .75); bow(g); }
    }
  }
  Art.monster = function (ctx, m, x, y, ph, t, hurt) {
    const type = m.type, skin = skins[type];
    if (!skin) return false;
    const wolf = type === 'wolf' || type === 'bonewolf' || type === 'alpha', spider = type === 'spider';
    const step = Math.sin(ph), k = Math.min(1.55, Math.max(.94, m.r / (wolf ? 8 : 10)));
    ctx.translate(x, y); ctx.scale(Math.cos(m.a) < 0 ? -k : k, k);
    const legs = stamp('legs' + type, 46, 22, g => {
      if (spider) {
        for (let i = 0; i < 3; i++) {
          g.translate(-3, 1.4); path(g, 'M3 -3L16 -8L21 4L15 -4L6 0Z', skin[1], 1.6);
        }
      } else {
        ell(g, 4, 2, 3.7, 4.9, ink, -.35); ell(g, 5, 3, 2.5, 2, skin[0]);
        if (wolf) { ell(g, -8, 2, 3.7, 4.9, ink, .35); ell(g, -8, 3, 2.5, 2, skin[0]); }
      }
    });
    if (type !== 'shade') {
      for (let i = -1; i <= 1; i += 2) {
        ctx.scale(i, 1); put(ctx, legs, step, Math.min(0, i * step * 3)); ctx.scale(i, 1);
      }
    }
    const bob = type === 'shade' ? Math.sin(t * 3 + m.id) * 2 - 2 : -Math.abs(step) * 1.7;
    put(ctx, stamp('body' + type + hurt, 50, 64, g => beast(g, type, hurt, wolf)), 0, bob);
    if (!wolf && !spider) {
      const claw = stamp('claw' + type, 18, 18, g => {
        ell(g, 0, 0, 4, 5, ink); ell(g, 0, 0, 2.9, 3.7, skin[0]);
        for (let i = -1; i <= 1; i++) ell(g, i * 2, 3, .7, 1.7, skin[1], -.35);
      });
      put(ctx, claw, -8 + step * 2, bob - 4 + step * 2);
      put(ctx, claw, 10 - step, bob - 5 - step * 2 - (m.wu > 0 ? 5 : 0));
    }
    return true;
  };

  // Ветки перекрывают друг друга от теней к солнечной стороне.
  const greens = [
    ['#081e26','#113b3b','#1d5447','#367751','#6a9c49','#a5bc58'],
    ['#101d24','#19363a','#275443','#477336','#8da140','#ced363'],
    ['#071723','#102e36','#1b4848','#23675a','#3d896c','#78a854']
  ];
  function bough(g, x, y, scale, v) {
    const c = stamp('leaves' + v, 80, 68, b => {
      const r = AB.rng(1249 + v * 97), pal = greens[v % 3];
      ell(b, 0, 3, 29, 21, pal[0]);
      const leaves = [];
      for (let i = 0; i < 32; i++) {
        const a = i * 2.4, d = Math.sqrt((32 - i) / 32);
        const px = Math.cos(a) * d * 26, py = Math.sin(a) * d * 20 - 4 * (1 - d);
        const col = Math.min(4, Math.floor(2.9 - py / 20 - px / 48 + r() - d));
        for (let j = -1; j <= 1; j++) {
          const angle = a + j * .9, h = 5 + r() * 4;
          const lx = px + Math.cos(angle) * 4, ly = py + Math.sin(angle) * 4;
          leaves.push([lx, ly, h, angle, Math.max(1, col + (j === 0 ? 1 : 0))]);
          ell(b, lx, ly + 1, h + 1.4, 5, pal[0], angle);
        }
      }
      for (const [lx, ly, h, a, i] of leaves) {
        ell(b, lx, ly + 1, h, 3.8, pal[i - 1], a);
        ell(b, lx, ly - .8, h, 3.4, pal[i], a);
        if (r() < .46) ell(b, lx - 1.3, ly - 2, h * .48, .82, pal[Math.min(5, i + 1)], a);
      }
    });
    g.drawImage(c, x - 40 * scale, y - 34 * scale, 80 * scale, 68 * scale);
  }
  Art.oak = function (v) {
    const c = stamp('oak' + v, 132, 156, g => {
      const r = AB.rng(55 + v), birch = v >= 12;
      g.translate(0, 65);
      ell(g, 0, 0, 30, 8, '#05172669');
      path(g, 'M-17 1Q-6 -4 -8 -33L-23 -61L-8 -49L-5 -81H6L5 -38L22 -55L9 -28L8 -10L17 2L5 -3L1 5L-5 -4Z', birch ? '#bbb9a0' : '#513432', 2);
      path(g, 'M-14 0L-5 -12L-7 -41L-3 -32L-2 -10L0 2L-5 -5Z', birch ? '#eee5c6' : '#925537');
      for (let i = 0; i < 14; i++) {
        const x = r() * 12 - 6, y = -r() * 38 - 5;
        ell(g, x, y, birch ? 3 : .8, birch ? .8 : 4, '#211926ad', .14);
      }
      for (const [x, y, s] of [[-21,-52,.88],[23,-53,.91],[0,-43,.79],[-30,-73,.81],[28,-78,.84],[0,-68,1],[-13,-91,.92],[15,-96,.84],[-3,-106,.73]]) {
        bough(g, x + r() * 6 - 3, y + r() * 7 - 3, s, v + 3 * (r() * 3 | 0));
      }
    });
    return { c, ox: 132, oy: 286, k: 2 };
  };

  // Хвоя растёт ярусами, у высоких сосен нижняя часть ствола открыта.
  Art.pine = function (v) {
    const c = stamp('pine' + v, 124, 156, g => {
      const r = AB.rng(841 + v), tall = v >= 14, pal = greens[v % 3];
      g.translate(0, 65);
      ell(g, 0, 0, 26, 7, '#03182374');
      path(g, 'M-14 3L-6 -9L-4 -99H3L7 -7L13 2L5 -2L2 5L-3 -2Z', '#563530', 2);
      path(g, 'M-10 0L-5 -10L-3 -77L0 -33L-3 -9L1 3L-4 -4Z', '#a46337');
      for (let i = 0; i < 9; i++) {
        const x = i%2 ? -1 : 1, y = -14 - i * 7;
        ell(g, x*3, y, 3+r()*3, 1, '#281e20', -.39*x);
        if (i%3 === 1) ell(g,x*7,y-3,6,1.8,'#412729',-.68*x);
      }
      for (let j = tall ? 2 : 0; j < 6; j++) {
        const w = 46 - j*5 + r()*3, y = -26 - j*16 - (tall ? 6 : 0);
        g.save(); g.translate(0, y); g.scale(w / 46, .92 - j*.046);
        path(g, 'M-47 1Q-19 -9 0 -43Q17 -12 47 1L32 2L36 8L14 4L11 10L0 6L-14 11L-12 5L-34 7L-29 3Z',pal[1],2);
        for (let i = -6; i <= 6; i++) {
          const px = i*6.4, py = 4 - r()*8 - Math.abs(i)*.45;
          g.save(); g.translate(px,py); g.rotate(-i*.16);
          const light = i < 0 ? 3 : 2;
          path(g,'M0 -25L8 -7L4 -9L8 4L2 1L0 9L-4 0L-8 4L-4 -10L-7 -6Z',pal[light],1.2,pal[0]);
          path(g,'M0 -22L0 1L-2 -8L-5 -4Z',pal[light+1]);
          g.restore();
        }
        g.restore();
      }
    });
    return { c, ox: 124, oy: 286, k: 2 };
  };

  Art.litter = function (ctx, x, y, v) {
    put(ctx, stamp('litter' + v, 32, 32, g => {
      const r = AB.rng(9283 + v);
      for (let i = 0; i < 23; i++) {
        const px = r()*26 - 13, py = r()*25 - 12;
        ell(g,px,py,.5+r()*2,.4+r(),i%3 ? '#23182242' : '#f8cc783f',r()-.5);
      }
      if (v < 3) {
        for (let i = 0; i < 4; i++) {
          const px = r()*16 - 8, py = r()*12 - 5, h = 2+r()*2;
          ell(g,px,py,h,h*.68,'#31242a95'); ell(g,px,py-1,h*.83,h*.52,'#887459');
          ell(g,px-1,py-2,h*.54,.64,'#cfb482');
        }
      } else if (v < 6) {
        g.rotate(v*3);
        path(g,'M-9 5L2 -1L10 -3M2 -1L5 -6',null,2.4,'#352420aa');
        path(g,'M-9 4L2 -2L10 -4',null,.8,'#cf9b56');
        ell(g,8,-6,3,1.6,'#989032',.5);
      } else {
        for (let i = 0; i < 7; i++) {
          const x = r()*19 - 9, y = r()*14 - 7, a = r()*3;
          ell(g,x,y,3.8,1.8,'#40241894',a);
          ell(g,x,y-1,3.2,1.5,i%2 ? '#ad702c' : '#818336',a);
        }
      }
    }),x,y);
  };

  Art.flame = function (g, x, y, k, t) {
    const c = stamp('fire',48,84,b => {
      const grad = b.createLinearGradient(0,-37,0,2);
      grad.addColorStop(0,'#ffb820'); grad.addColorStop(.52,'#ff6310'); grad.addColorStop(1,'#b72e0a');
      path(b,'M-12 0C-22 -8 -9 -12 -15 -23Q-6 -19 -7 -12C2 -20 -10 -23 2 -39C-2 -28 15 -24 9 -14Q15 -15 14 -23Q23 -4 10 1Z',grad,1,'#ff9b0f');
      path(b,'M-9 0Q-4 -5 -11 -16L-4 -10Q-6 -16 2 -28Q1 -20 6 -16L5 -9L13 -15Q10 -10 10 -2Q4 4 -9 0','#ffbe1d');
      path(b,'M-5 0Q-2 -4 -6 -10L-1 -7Q4 -11 1 -17Q10 -9 5 0Z','#fff6a2');
    });
    g.save(); g.translate(x,y);
    g.transform(k,0,Math.sin(t*6)*.12,k*(.91+.1*Math.sin(t*9)+.06*Math.sin(t*17)),0,0);
    put(g,c,0,0); g.restore();
  };

  let canopy, tile;
  Art.mist = function (g, x, y, scale, nf) {
    const size = 640;
    if (!canopy) {
      canopy = AB.canvas(size, size);
      const b = canopy.getContext('2d'), r = AB.rng(2931);
      b.fillStyle = '#061420'; b.fillRect(0, 0, size, size);
      for (let i = 0; i < 282; i++) {
        const px = r() * size, py = r() * size, s = .65 + r() * .98, v = r() < .72 ? 2 + 3 * (r() * 3 | 0) : r() * 9 | 0;
        for (let dx = -size; dx <= size; dx += size) for (let dy = -size; dy <= size; dy += size) {
          if (px + dx < -50 || px + dx > size + 50 || py + dy < -50 || py + dy > size + 50) continue;
          bough(b, px + dx, py + dy, s, v);
        }
      }
    }
    const w = Math.max(1, Math.round(size * scale));
    if (!tile || tile.width !== w) {
      tile = AB.canvas(w, w);
      const b = tile.getContext('2d');
      b.drawImage(canopy, 0, 0, w, w);
      b.fillStyle = '#010d22a6'; b.fillRect(0, 0, w, w);
    }
    // Целый тайл без смешивания. Маска видимости вырезается поверх готового фона.
    for (let i = (Math.round(x) % w + w) % w - w; i < g.canvas.width; i += w)
      for (let j = (Math.round(y) % w + w) % w - w; j < g.canvas.height; j += w) g.drawImage(tile, i, j);
    if (nf < 1) {
      g.fillStyle = 'rgba(63,94,58,' + (.18 * (1 - nf)) + ')';
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    }
  };

  Art.glow = function (g, x, y, radius, blue) {
    const c = stamp(blue ? 'ice' : 'flame', 96, 96, b => {
      const grad = b.createRadialGradient(0, 0, 0, 0, 0, 48);
      grad.addColorStop(0, blue ? '#63eaffcf' : '#ffba42de');
      grad.addColorStop(.28, blue ? '#136cff63' : '#ff731b69');
      grad.addColorStop(1, '#00000000');
      b.fillStyle = grad; b.fillRect(-48, -48, 96, 96);
    });
    g.drawImage(c, x - radius, y - radius, radius * 2, radius * 2);
  };

  Art.grass = function (g, x, y, v) {
    put(g, stamp('fern' + v, 40, 32, b => {
      const r = AB.rng(559 + v);
      ell(b, 0, 5, 15, 5, '#251e1a66');
      for (let i = -4; i <= 4; i++) {
        b.save(); b.translate(i, 5); b.rotate(i * .34);
        const h = 8 + r() * 11;
        b.scale(.76 + r() * .42, h / 18);
        path(b, 'M0 0Q-7 -7 0 -18Q5 -8 0 0', i % 2 ? '#597836' : '#3d592e', 1.4, '#233325');
        path(b, 'M0 -3L-2 -11L0 -17Z', v % 2 ? '#b1b94c' : '#99af59');
        b.restore();
      }
      if (!v) for (let i = 0; i < 3; i++) gem(b, i * 4 - 5, i % 2 * 4 - 4, 1.7, '#faac41');
    }), x, y);
  };
  // Контур и сердцевина молнии идут по одному разлому. На весь разряд три фазы.
  Art.bolt = function (g, p, k) {
    const phase = Math.floor(k * 2.99);
    if (p.phase !== phase) {
      p.phase = phase;
      const r = AB.rng(981 + phase), line = p.line = new Path2D();
      line.moveTo(p.pts[0][0], p.pts[0][1] - 10);
      for (let i = 1; i < p.pts.length; i++) {
        const [ax, ay] = p.pts[i - 1], [bx, by] = p.pts[i];
        const n = Math.min(20, Math.ceil(Math.hypot(ax - bx, ay - by) / 15));
        for (let j = 1; j < n; j++) {
          const x = AB.lerp(ax,bx,j/n) + r()*16 - 8, y = AB.lerp(ay,by,j/n) + r()*16 - 18;
          line.lineTo(x,y);
          if (j % 4 === 2) {
            line.lineTo(x + 6,y - 6); line.lineTo(x + r()*24 - 8,y - 14); line.moveTo(x,y);
          }
        }
        line.lineTo(bx,by - 10);
      }
    }
    g.save(); g.globalAlpha = Math.min(1, k * 4); g.lineJoin = 'round';
    for (const [w, c] of [[11, p.c ? '#4bff522c' : '#623aff48'],[5, p.c ? '#6cff7a8a' : '#269dffa6'],[1.65,'#eafeff']]) {
      g.lineWidth = w; g.strokeStyle = c; g.stroke(p.line);
    }
    for (const [x,y] of p.pts) {
      Art.glow(g,x,y - 10,26,true);
      ell(g,x,y - 10,2,12*k,'#ebffff'); ell(g,x,y - 10,9*k,1.3,'#ebffff');
    }
    g.restore();
  };
  Art.dash = function (g, p, k) {
    const dx = p.x2 - p.x, dy = p.y2 - p.y, w = Math.hypot(dx,dy);
    g.save(); g.translate(p.x,p.y); g.rotate(Math.atan2(dy,dx));
    g.globalAlpha = Math.min(1, k * 2);
    for (let i = -2; i <= 2; i++) {
      const x = w * (1 - .09 * Math.abs(i)), y = i * (8 - k * 3);
      g.beginPath(); g.moveTo(x * (1 - k), y);
      g.quadraticCurveTo(x * .75, y * 1.4 - 6 * k, x, y * .5);
      g.lineTo(x * .82, y + 3 * k); g.closePath();
      g.fillStyle = i ? '#42d8e6ab' : '#dbffff'; g.fill();
    }
    Art.glow(g,w,0,20*k,true); g.restore();
  };
  Art.fuse = function (g, t, k) {
    g.translate(t.x,t.y); g.rotate(k * 1.9);
    const r = t.r;
    g.strokeStyle = '#fff3a7'; g.lineWidth = 2;
    g.beginPath(); g.arc(0,0,r - 3,0,k * Math.PI * 2); g.stroke();
    for (let i = 0; i < 8; i++) {
      g.rotate(Math.PI / 4);
      g.beginPath(); g.moveTo(r - 2,-4); g.lineTo(r - 12,0); g.lineTo(r - 2,4); g.stroke();
    }
    put(g, stamp('grenade',32,32,b => {
      gem(b,0,2,8,'#46585d');
      path(b,'M-7 0H7M-7 5H7M-2 -5V9M3 -5V9',null,1);
      path(b,'M-4 -5V-9H4L10 1H8L3 -5Z','#e7ac49',1.6);
      gem(b,1,-11,2,'#ff7321');
    }),0,0);
  };
  Art.blast = function (g, p, k) {
    const r = p.r * (1 - k ** 3);
    g.save(); g.translate(p.x,p.y); g.globalAlpha = Math.min(1, k * 2.5);
    Art.glow(g,0,0,r * 1.35);
    g.strokeStyle = '#ffbd49'; g.lineWidth = 6 * k;
    g.beginPath(); g.arc(0,0,r,0,Math.PI*2); g.stroke();
    for (let i = 0; i < 16; i++) {
      g.rotate(Math.PI / 8);
      g.fillStyle = i % 2 ? '#ff7b32bf' : '#fff1aa';
      g.beginPath(); g.moveTo(r,-2); g.lineTo(r * (1 - k * (.55 + i%3 * .15)),0);
      g.lineTo(r,2); g.lineTo(r*(1 + k*.15),0); g.fill();
    }
    g.restore();
  };
  /* --- стихии: ледяной кристалл, вихрь, метеор --- */
  function crystal(g,x,y,h,i) {
    const c = stamp('crystal' + i%3,24,40,b => {
      b.translate(0,16); b.rotate((i%3 - 1) * .22);
      path(b,'M-6 0L-7 -16L0 -32L6 -18L5 0Z','#6cc4ee',1.6,'#1d4f7d');
      path(b,'M-6 0L-7 -16L0 -32L-1 0Z','#c9f3ff'); path(b,'M-4 -4L-4 -15L-1 -23',null,1.2,'#ffffff');
    });
    g.drawImage(c,x - h*.3,y - h*.9,h*.6,h);
  }
  Art.iceBlock = function (g,x,y,r,id) {
    g.save(); g.globalAlpha = .45; ell(g,x,y + 3,r*1.25,r*.62,'#8fe2ff'); g.globalAlpha = .92;
    for (let i = 0; i < 5; i++) { const a = i*1.257 + id; crystal(g,x + Math.cos(a)*r*1.05,y + 5 + Math.sin(a)*r*.5,r*(1.25 + i%2*.45),i + (id|0)); }
    g.restore();
  };
  Art.elem = function (g,p,k) {
    g.save(); g.translate(p.x,p.y); g.globalAlpha = Math.min(1,k*2.4);
    const r = p.r * (1 - k**3);
    if (p.e === 'whirl') {
      g.scale(1,.68);
      for (let i = 0; i < 3; i++) {
        g.save(); g.rotate(i*2.094 + (1-k)*8);
        const gr = g.createLinearGradient(-p.r,0,p.r*.4,0); gr.addColorStop(0,'#ffffff00'); gr.addColorStop(1,'#f4fbffdd');
        g.fillStyle = gr; g.beginPath(); g.arc(0,0,p.r,-2.1,0); g.arc(p.r*.08,-p.r*.04,p.r*.74,0,-2.1,true); g.fill();
        g.restore();
      }
      g.strokeStyle = '#ffffffaa'; g.lineWidth = 3*k; g.beginPath(); g.arc(0,0,p.r*(1.05 - k*.2),0,Math.PI*2); g.stroke();
    } else if (p.e === 'ice') {
      g.globalAlpha *= .24; ell(g,0,0,r,r*.62,'#a9ecff'); g.globalAlpha = Math.min(1,k*2.4);
      const n = p.r > 120 ? 22 : 11;
      for (let i = 0; i < n; i++) { const a = i/n*Math.PI*2, d = r*(.82 + i%3*.09); crystal(g,Math.cos(a)*d,Math.sin(a)*d*.62 + 4,(p.r > 120 ? 34 : 24)*Math.min(1,k*3)*(1 + i%2*.3),i); }
      g.strokeStyle = '#eafcff'; g.lineWidth = 3*k + 1; g.beginPath(); g.ellipse(0,0,r,r*.62,0,0,Math.PI*2); g.stroke();
    } else if (p.e === 'heavy') {
      g.translate(0,-10); g.fillStyle = '#fff6d0';
      for (let i = 0; i < 8; i++) { g.rotate(Math.PI/4); const l = p.r*(i%2 ? .55 : 1)*(1.25 - k*.5); g.beginPath(); g.moveTo(0,-4*k); g.lineTo(l,0); g.lineTo(0,4*k); g.fill(); }
    } else { // удар о преграду: трещины и каменная крошка
      g.scale(1,.62); g.lineJoin = 'round';
      for (let i = 0; i < 7; i++) {
        g.rotate(.9); g.beginPath(); g.moveTo(3,0); g.lineTo(r*.5,5); g.lineTo(r*.7,-4); g.lineTo(r,1);
        g.strokeStyle = '#2b2030'; g.lineWidth = 4*k + 1; g.stroke(); g.strokeStyle = '#ffe2ad'; g.lineWidth = 1.2; g.stroke();
      }
    }
    g.restore();
  };
  // Падающий метеор: летит наискосок и касается земли в момент удара
  Art.meteor = function (g,t,prog) {
    const q = 1 - prog, x = t.x + q*150, y = t.y - q*330;
    g.save(); g.translate(x,y);
    const gr = g.createLinearGradient(0,0,46,-101); gr.addColorStop(0,'#ffe27acc'); gr.addColorStop(.4,'#ff7b3288'); gr.addColorStop(1,'#ff3b1000');
    g.fillStyle = gr; g.beginPath(); g.moveTo(-10,-3); g.lineTo(46,-101); g.lineTo(11,5); g.fill();
    Art.glow(g,0,0,34); gem(g,0,0,10,'#7c3423'); gem(g,-2,2,5,'#ffcf5a');
    g.restore();
  };
  Art.arrow = function (g,x) {
    const c = stamp('arrow',110,16,b => {
      const grad = b.createLinearGradient(-55,0,39,0);
      grad.addColorStop(0,'#ff9b0a00'); grad.addColorStop(1,'#ffdf67');
      path(b,'M-55 0L42 -3L42 3Z',grad);
      path(b,'M12 0H46',null,3,'#5b3024'); path(b,'M12 0H46',null,1.2,'#fff6bb');
      path(b,'M40 -5L54 0L40 5L43 0Z','#fff8c2',1.1,'#a35114');
      path(b,'M18 0L11 -4H5L11 0L5 4H11Z','#ffb74a',.9);
    });
    const len = Math.min(110, x + 9);
    g.drawImage(c, c.width - len*2, 0, len*2, c.height, x+9-len, -8, len, 16);
  };
  Art.shard = function (g,x,y,i) {
    const c = stamp('shard' + i%3,28,34,b => {
      b.rotate(i%3 * .45 - .4);
      path(b,'M-8 7L-6 -4L1 -13L8 -3L6 8L0 11Z','#423548',1.7);
      path(b,'M-8 7L-6 -4L1 -13L-1 0Z','#dcc7ab');
      path(b,'M1 -13L8 -3L-1 0Z','#a59386');
      path(b,'M-7 6L-1 0L6 8L0 11Z','#795253');
      path(b,'M-5 5L0 2L5 6',null,1.5,'#ffb251');
    });
    put(g,c,x,y);
  };
  // Крупные пиктограммы бокового меню и двух активных приёмов.
  Art.icon = function (ctx, id, x, y, size) {
    const c = stamp('icon' + id, 48, 48, g => {
      if (id === 'bag') {
        path(g,'M-7 -13V-16Q0 -24 7 -16V-13',null,5);
        path(g,'M-7 -13V-16Q0 -21 7 -16V-13',null,2,'#dca267');
        path(g,'M-16 -5Q-16 -16 -7 -16H8Q16 -16 16 -4L19 13Q18 19 10 19H-10Q-19 18 -19 13Z','#955530',2);
        path(g,'M-14 -7Q-12 -14 -7 -14H9Q15 -13 14 -6L11 1H-11Z','#ce8b52',1.8);
        path(g,'M-10 5H10V15H-10Z','#bf7741',1.5);
        path(g,'M-7 8H7M-10 -10H7',null,1.3,'#f3bf80');
        for (const i of [-8,8]) {
          ell(g,i,0,2.4,6,ink); gem(g,i,1,1.8,'#ffcb71');
        }
      } else if (id === 'build') {
        path(g,'M-18 17L6 -7',null,9); path(g,'M-18 17L6 -7',null,5,'#c58148');
        path(g,'M-16 16L5 -5',null,1.5,'#ffe094');
        path(g,'M-8 -14L-2 -20L19 1L12 8L6 2L5 -1L0 -6L-3 -7Z','#728499',2);
        path(g,'M-6 -15L-2 -19L17 0L13 3Z','#bdd3df');
        path(g,'M6 2L13 -5M-4 -9L3 -16',null,2,'#39354a');
      } else if (id === 'map') {
        path(g,'M-20 -13L-7 -18L7 -13L19 -18V13L7 18L-7 13L-20 18Z','#ffe4a0',2);
        path(g,'M-7 -17L7 -12V17L-7 12Z','#c49865');
        path(g,'M-18 -9L-8 -14L1 -8L-11 0L-18 3ZM4 5L17 -4V10L7 15Z','#6d904e');
        path(g,'M-17 11L-12 5L-6 7L4 -1L9 0',null,2,'#4982a6');
        path(g,'M8 -10L15 -4M8 -4L15 -10',null,3,'#bd3322');
      } else if (id === 'pause') {
        for (let i=0;i<8;i++) { g.rotate(Math.PI/4); path(g,'M-5 -12L-4 -20H4L5 -12Z','#99aabc',2); }
        circle(g,0,0,15,'#99aabc'); ell(g,-1,-2,13,12,'#cbd7dc');
        gem(g,0,0,9,'#354459'); circle(g,0,0,7,'#102335');
      } else if (id === 'dash') {
        for (let i=0;i<3;i++) {
          g.translate(9,0);
          path(g,'M-26 -13L-18 -13L-9 0L-18 13H-26L-17 0Z',['#1a716f','#40c9bc','#baffff'][i],1.4);
        }
      } else if (id === 'paths') { // дерево развития: четыре стихии на ветвях
        path(g,'M0 20V2M0 8L-12 -4M0 8L12 -4M0 2V-12',null,6); path(g,'M0 20V2M0 8L-12 -4M0 8L12 -4M0 2V-12',null,3,'#c58148');
        gem(g,-13,-6,7,'#ff8a3c'); gem(g,13,-6,7,'#7fd8ff'); gem(g,0,-15,7,'#c3a4ff'); gem(g,0,5,5,'#dbe4ee');
      } else if (id === 'sp_steel') {
        for (let i=0;i<3;i++) { g.rotate(2.094); path(g,'M0 -5Q14 -20 20 -4Q10 -8 4 2Z','#dbe4ee',1.8); path(g,'M4 -5Q13 -14 17 -7','#ffffff'); }
      } else if (id === 'sp_fire') {
        path(g,'M0 19Q-17 16 -13 0Q-9 4 -8 -2Q-9 -14 3 -21Q1 -11 8 -6Q10 -8 9 -12Q18 0 13 10Q9 18 0 19Z','#ff7b32',2);
        path(g,'M0 17Q-9 13 -5 4Q-3 6 -2 2Q0 -5 3 -7Q3 0 7 4Q9 14 0 17Z','#ffe27a');
      } else if (id === 'sp_frost') {
        for (let i=0;i<6;i++) { g.rotate(Math.PI/3); path(g,'M0 0V-19M0 -11L-6 -16M0 -11L6 -16',null,5); }
        for (let i=0;i<6;i++) { g.rotate(Math.PI/3); path(g,'M0 0V-19M0 -11L-6 -16M0 -11L6 -16',null,2.4,'#a9ecff'); }
      } else if (id === 'sp_storm') {
        ell(g,-6,-9,11,8,'#5a4b86'); ell(g,7,-9,11,8,'#5a4b86'); ell(g,0,-13,11,8,'#8a78c4');
        path(g,'M2 -5L-8 9H-1L-5 20L10 3H3L8 -5Z','#ffe27a',1.8);
      } else if (id === 'sp_none') {
        path(g,'M-8 -2V-9Q-8 -17 0 -17Q8 -17 8 -9V-2',null,4,'#8fa3bd'); path(g,'M-12 -2H12V15H-12Z','#5d6f86',2);
      } else if (id === 'hunter') {
        for (let i=-1;i<=1;i++) {
          g.save(); g.rotate(i*.55); path(g,'M0 13V-13',null,3,'#c77d37');
          path(g,'M-6 -9L0 -21L6 -9L0 -11Z','#fff2c0',1.5); g.restore();
        }
      } else if (id === 'engineer') {
        gem(g,0,4,13,'#57673e');
        path(g,'M-11 1H11M-10 8H10M-4 -7V15M4 -7V15',null,1.7);
        path(g,'M-6 -9V-14H6L16 2H12L4 -9Z','#ffb74c',1.6); gem(g,-1,-16,3,'#ff6221');
      } else if (id === 'programmer') {
        path(g,'M1 -20L-14 3H-3L-9 21L15 -5H4L12 -20Z','#49afff',2);
        path(g,'M4 -17L-8 0H1L-3 11L10 -3H1L8 -17Z','#d4feff');
      } else {
        for (let i=-1;i<=1;i++) Art.shard(g,i*12,i ? 4 : -5,i+1);
      }
    });
    ctx.drawImage(c,x-size/2,y-size/2,size,size);
  };
})(window.AB);
