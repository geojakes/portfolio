/*
 * The beam of light behind the page.
 *
 * layout()  reads the .stage boxes and lists, in order, every optic the light meets.
 * trace()   follows one ray through that list. 84 rays make the beam.
 * repair()  is the small agent: it finds a mirror that has moved and searches for the angle that works.
 * frame()   draws rays, blur, page background and optics with WebGL2.
 *
 * Without WebGL2 the page shows its plain version (class "no-gl" on <html>).
 */
(() => {
  'use strict';
  const D = document,
    root = D.documentElement,
    $ = (s) => D.querySelector(s),
    $$ = (s) => [...D.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const cv = $('#gl'),
    gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  const hdr = gl && gl.getExtension('EXT_color_buffer_float'),
    okhf = gl && (hdr || gl.getExtension('EXT_color_buffer_half_float'));
  if (!gl) {
    root.classList.add('no-gl');
    return;
  }

  /* ---------- geometry: every optic is a line with a position, a normal and a rule ---------- */
  const N = 84,
    TAU = Math.PI * 2,
    clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
    mix = (a, b, t) => a + (b - a) * t;
  let W,
    H,
    dpr,
    seq,
    hero,
    race,
    fan,
    end,
    can = { read: true, test: true, pr: true, del: false },
    roll = 98,
    path,
    sTot,
    open1,
    close1,
    small;
  const tilt = {}; // id -> radians away from true
  const parts = []; // things to draw as metal or glass
  const norm = (x, y) => {
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  function part(type, x, y, hx, hy, rot, e) {
    const p = { type, x, y, hx, hy, rot, e, lit: 0 };
    parts.push(p);
    return p;
  }
  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height };
  }

  function mirror(list, a, b, c, half, o = {}) {
    // mirror at b that turns light from a towards c
    const i = norm(b[0] - a[0], b[1] - a[1]),
      t = norm(c[0] - b[0], c[1] - b[1]),
      n = norm(t[0] - i[0], t[1] - i[1]);
    const e = { op: 'mirror', x: b[0], y: b[1], n, half, to: c, ...o };
    e.part = part(0, b[0] - n[0] * 5, b[1] - n[1] * 5, half, 5, Math.atan2(n[1], n[0]) + Math.PI / 2, e);
    list.push(e);
    return e;
  }
  function chain(list, pts, half, o = {}) {
    for (let k = 1; k < pts.length - 1; k++)
      mirror(list, pts[k - 1], pts[k], pts[k + 1], half, o.id ? { id: o.id + k } : {});
  }

  function layout() {
    W = root.clientWidth;
    H = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, W < 821 ? 2 : 1.5);
    small = W < 821;
    parts.length = 0;
    seq = [];
    const S = {};
    $$('.stage').forEach((e) => (S[e.dataset.s] = rectOf(e)));
    const gx = W - (small ? 15 : Math.max(38, W * 0.035)),
      bw = small ? 7 : 12,
      beam = small ? 4.5 : 7;
    /* telescope */
    let r = S.hero;
    const A = Math.min(r.w * (small ? 0.43 : 0.4), 300),
      f = A * 1.28;
    hero = {
      cx: r.x + r.w * (small ? 0.5 : 0.52),
      yp: small ? r.y + r.h - 34 : r.y + r.h * 0.76,
      f,
      A,
      h: A * 0.07,
      beam,
    };
    hero.top = r.y - 40;
    hero.f2 = (f * beam) / A;
    hero.segs = [];
    for (let k = 0; k < 6; k++) {
      const side = k < 3 ? -1 : 1,
        j = k < 3 ? 2 - k : k - 3,
        w = (A - hero.h) / 3,
        x = side * (hero.h + w * (j + 0.5)),
        y = (-x * x) / (4 * f),
        rot = Math.atan2(-x / (2 * f), 1);
      const e = { id: 'h' + k, x: hero.cx + x, y: hero.yp + y, x0: x - w / 2, x1: x + w / 2, base: rot };
      e.part = part(0, e.x + Math.sin(-rot) * 5, e.y + 5, (w * 0.475) / Math.cos(rot), 5, rot + Math.PI, e);
      hero.segs.push(e);
    }
    hero.sec = part(5, hero.cx, hero.yp - f + hero.f2 - 5, bw * 1.5, 6, 0);
    let cur = [hero.cx, hero.yp];
    const down = (x, y) => {
      // shift sideways at height y
      if (Math.abs(x - cur[0]) < 1) return;
      const a = [cur[0], y],
        b = [x, y];
      mirror(seq, cur, a, b, bw * 2.2);
      mirror(seq, a, b, [x, y + 100], bw * 2.2);
      cur = b;
    };
    const enter = (st, x) => {
      if (small) {
        down(gx, cur[1] + 34);
        down(x, st.y - 8);
      } else down(x, st.y - Math.min(90, W * 0.06));
    };
    /* agent: four mirrors and a hole */
    r = S.agent;
    let px = (u, v) => [r.x + r.w * u, r.y + r.h * v];
    const q = [
      [0.72, 0],
      [0.72, 0.13],
      [0.12, 0.31],
      [0.9, 0.55],
      [0.3, 0.78],
      [0.3, 1],
    ].map((p) => px(...p));
    enter(r, q[0][0]);
    chain(seq, [cur, ...q.slice(1)], small ? 26 : 40, { id: 'a' });
    const goal = [q[4][0], q[5][1] - 14];
    {
      const t = $('.lt');
      t.style.left = goal[0] - r.x + bw * 1.5 + 76 + 'px';
      t.style.top = goal[1] - r.y - 11 + 'px';
    }
    seq.push({ op: 'hole', x: goal[0], y: goal[1], n: [0, -1], half: bw * 1.5 });
    seq.filter((e) => e.id === 'a4')[0].to = goal;
    for (const s of [-1, 1]) part(6, goal[0] + s * (bw * 1.5 + 32), goal[1], 30, 2.5, 0);
    cur = q[5];
    /* sandbox ring */
    r = S.ring;
    const R = small ? Math.min(r.w * 0.245, r.h * 0.4) : Math.min(r.w * 0.33, r.h * 0.4),
      c = [r.x + r.w * 0.5, r.y + r.h * 0.5],
      n = 11,
      al = (9 * Math.PI) / 11;
    enter(r, c[0]);
    const at = (k) => {
      const t = -Math.PI / 2 + k * al;
      return [c[0] + R * Math.cos(t), c[1] + R * Math.sin(t)];
    };
    const ring = part(4, c[0], c[1], R + 9, 7, 0),
      P = [];
    for (let k = 0; k <= 34; k++) P.push(at(k));
    ring.ring = true;
    const bend = (a, b, c2) => Math.atan2(c2[1] - b[1], c2[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    seq.push({
      op: 'bend',
      x: P[0][0],
      y: P[0][1],
      n: [0, -1],
      half: 40,
      a: bend([c[0], 0], P[0], P[1]),
      part: part(1, P[0][0], P[0][1] - 1, bw * 1.8, 9, 0),
    });
    const ports = { 2: 'read', 9: 'test', 3: 'del' };
    for (let k = 1; k < n; k++) {
      const e = mirror(seq, P[k - 1], P[k], P[k + 1], bw * 1.7);
      if (!ports[k]) continue;
      /* an open port lets part of the beam out to its tool; a closed one stays a mirror */
      const o = norm(P[k][0] - c[0], P[k][1] - c[1]),
        len = small ? 30 : 58,
        q = [P[k][0] + o[0] * len, P[k][1] + o[1] * len];
      e.tool = ports[k];
      e.tip = q;
      e.lamp = part(1, q[0] + o[0] * 4, q[1] + o[1] * 4, 4, small ? 9 : 13, Math.atan2(o[1], o[0]));
      const t = $('.port-' + e.tool);
      t.style.left = Math.max(38, Math.min(r.w - 42, q[0] - r.x + (small ? o[0] * 16 : 0))) + 'px';
      t.style.top = q[1] - r.y + (o[1] < 0 ? (small ? -34 : -44) : small ? 14 : 22) + 'px';
    }
    const trap = [];
    for (let k = n; k < 33; k++) {
      const i = norm(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]),
        t = norm(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
      trap.push({ op: 'mirror', x: P[k][0], y: P[k][1], n: norm(t[0] - i[0], t[1] - i[1]), half: 60 });
    }
    seq.push({
      op: 'gate',
      x: P[n][0],
      y: P[n][1],
      n: [0, -1],
      half: 40,
      a: bend(P[n - 1], P[n], [P[n][0], P[n][1] + 100]),
      trap,
      part: part(1, P[n][0], P[n][1] + 1, bw * 1.8, 9, 0),
    });
    cur = [c[0], P[n][1] + 10];
    /* one line per percent */
    r = S.fan;
    if (small) enter(r, W / 2);
    const g = [cur[0], r.y + (small ? 24 : 10)],
      out = [small ? W / 2 : S.race.x + S.race.w * 0.5, r.y + r.h - (small ? 26 : 20)],
      m = small ? 14 : W * 0.046;
    fan = { g, out, cells: [] };
    part(3, g[0], g[1], bw * 3, 6, 0);
    part(2, out[0], out[1], bw * 3, 11, 0);
    for (let k = 0; k < 100; k++) {
      const x = m + ((W - 2 * m) * k) / 99,
        y = r.y + r.h * (small ? 0.56 : 0.46);
      fan.cells.push({ x, y, dark: k === 23 || k === 88, part: part(7, x, y, small ? 1.1 : 2.2, small ? 9 : 14, 0) });
    }
    const near = fan.cells.filter((c) => !c.dark).sort((a, b) => Math.abs(a.x - g[0]) - Math.abs(b.x - g[0]));
    near.forEach((c, i) => (c.rank = i + 1));
    seq.push({ op: 'fan', x: g[0], y: g[1], n: [0, -1], half: 60, out });
    cur = out;
    /* five passes against three */
    r = S.race;
    const mx = small ? W / 2 : r.x + r.w * 0.5;
    if (small) enter(r, mx);
    const y0 = r.y + 26,
      pw = small ? r.w * 0.36 : r.w * 0.4,
      ph = (r.h - 80) / 5,
      lane = (s, k) => {
        const p = [[mx, y0]];
        for (let j = 1; j <= k; j++) p.push([mx + s * (22 + (j % 2 ? pw : 0)), y0 + ph * j]);
        return p;
      };
    const LA = lane(-1, 5),
      LB = lane(1, 3),
      la = [],
      lb = [];
    /* make the first pass as long as the others by starting it from the splitter edge */
    mirror(la, cur, LA[0], LA[1], bw * 1.6);
    mirror(lb, cur, LB[0], LB[1], bw * 1.6);
    parts.splice(-2);
    part(8, mx, y0, bw * 1.9, bw * 1.9, Math.PI / 4);
    for (let j = 1; j < 5; j++) mirror(la, LA[j - 1], LA[j], LA[j + 1], bw * 2);
    for (let j = 1; j < 3; j++) mirror(lb, LB[j - 1], LB[j], LB[j + 1], bw * 2);
    la.push({
      op: 'end',
      x: LA[5][0],
      y: LA[5][1],
      n: [1, 0],
      half: 80,
      part: part(1, LA[5][0] - 4, LA[5][1], 6, bw * 2, 0),
    });
    const lbEnd = LB[3];
    race = { la, t: 99, sA: 0, sB: 0 };
    seq.push({ op: 'split', x: mx, y: y0, n: lb[0].n, half: 60, a: lb[0], b: la[0] }, ...lb.slice(1));
    mirror(seq, LB[2], lbEnd, [lbEnd[0], lbEnd[1] + 100], bw * 2.2, { mark: 'B' });
    cur = lbEnd;
    const lab = (q2, p, dy) => {
      const e = $(q2);
      e.style.left = p[0] - r.x + 'px';
      e.style.top = p[1] - r.y + dy + 'px';
    };
    lab('.la', LA[5], 26);
    lab('.lb', [LB[3][0] - (small ? 44 : 58), LB[3][1]], small ? 4 : 6);
    /* down the margin, then open up into a page of light */
    const o = rectOf($('#open')),
      cl = rectOf($('#close'));
    if (small) down(gx, r.y + r.h + 14);
    else down(gx, r.y + r.h - 6);
    down(W / 2, o.y + 30);
    open1 = [W / 2, o.y + 74, o.y + o.h];
    close1 = [gx, cl.y, cl.y + cl.h - 60];
    part(2, open1[0], open1[1], bw * 3, 12, 0);
    part(2, close1[0], close1[2], bw * 2.2, 10, 0);
    seq.push({ op: 'page', x: open1[0], y: open1[1], n: [0, -1], half: 60, out: [close1[0], close1[2]] });
    cur = [close1[0], close1[2]];
    /* a line of light for each free-time project, tapped off the main beam */
    $$('.p').forEach((el) => {
      const q = rectOf(el),
        e = { op: 'tap', x: gx, y: q.y, n: [0, -1], half: 60, el, left: q.x };
      e.part = part(8, gx, q.y, bw, bw, 0);
      part(1, q.x - 3, q.y, 3, 8, 0);
      seq.push(e);
    });
    /* the first telescope upside down: the beam goes in small and comes out wide */
    r = S.end;
    const A2 = Math.min(r.w * (small ? 0.43 : 0.4), 300),
      F2 = A2 * 1.28;
    end = {
      cx: r.x + r.w * (small ? 0.5 : 0.52),
      y: small ? r.y + 60 : r.y + r.h * 0.2,
      f: F2,
      f2: (F2 * beam) / A2,
      out: r.y + r.h + 200,
    };
    down(end.cx, small ? r.y + 6 : r.y - 30);
    hero.segs.forEach((g) => {
      const k = A2 / A,
        x = (g.x0 * k) / 2 + (g.x1 * k) / 2,
        y = end.y + (x * x) / (4 * F2);
      const t = part(
        0,
        end.cx + x + Math.sin(-g.base) * 5,
        y - 5,
        ((g.x1 - g.x0) * k * 0.475) / Math.cos(g.base),
        5,
        -g.base,
      );
      t.end = true;
    });
    end.sec = part(5, end.cx, end.y + F2 - end.f2 + 5, bw * 1.5, 6, Math.PI);
    seq.push({ op: 'scope', x: end.cx, y: end.y, n: [0, -1], half: 60 });
    /* the way light goes when nothing is out of line */
    path = trace(2, { nominal: true }).pts;
    sTot = path[path.length - 1][2];
    handles();
    size();
    dirty = true;
  }

  /* ---------- tracing ---------- */
  const NMAX = 24000,
    F = 9;
  let buf = new Float32Array(NMAX * F),
    cnt = 0,
    dirty = true,
    light = { page: 1, end: 1 },
    over = null,
    tested = 0,
    passing = true;
  const seg = (ax, ay, bx, by, sa, sb, w, wd, k = 0) => {
    if (cnt >= NMAX) return;
    buf.set([ax, ay, bx, by, sa, sb, w, wd, k], cnt++ * F);
  };
  const refl = (d, n) => {
    const k = 2 * (d[0] * n[0] + d[1] * n[1]);
    return [d[0] - k * n[0], d[1] - k * n[1]];
  };
  const spin = (v, a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
  };
  /* follow ray i. opt.over: {id, a} tries one angle; opt.nominal ignores tilts; opt.draw emits segments */
  function trace(i, opt = {}) {
    const T = (id) => (opt.nominal ? 0 : opt.over && opt.over.id === id ? opt.over.a : tilt[id] || 0),
      pts = [],
      res = { pts, page: 0, end: 0, stop: null };
    const sg = hero.segs[(i / (N / 6)) | 0],
      u = ((i % (N / 6)) + 0.5) / (N / 6),
      x = mix(sg.x0, sg.x1, u),
      I = 1;
    let p = [hero.cx + x, hero.yp - (x * x) / (4 * hero.f)],
      d,
      s = 0,
      w = I,
      k = 0,
      lum = 0.15;
    const top = small ? hero.top : -40,
      put = (q, hide) => {
        const s1 = s + Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (opt.draw && !hide) {
          seg(p[0], p[1], q[0], q[1], s, s1, w * lum, 1.5, k);
          if (i % 6 === 3) seg(p[0], p[1], q[0], q[1], s, s1, w * lum * 0.5, 9, k);
        }
        p = q;
        s = s1;
        pts.push([q[0], q[1], s]);
      };
    const away = () => {
      res.stop = [p, d];
      put([p[0] + d[0] * 2600, p[1] + d[1] * 2600]);
      return res;
    };
    const hit = p;
    p = [hero.cx + x, top];
    pts.push([p[0], p[1], 0]);
    put(hit);
    if (opt.draw) sg.part.lit += w / 14;
    d = refl(
      [0, 1],
      spin(
        norm(-x / (2 * hero.f), -1).map((v) => v),
        T(sg.id),
      ),
    );
    {
      // secondary: a small parabola sharing the focus
      const X = p[0] - hero.cx,
        Y0 = hero.yp - hero.f + hero.f2,
        a = (d[0] * d[0]) / (4 * hero.f2),
        b = d[1] + (X * d[0]) / (2 * hero.f2),
        c = p[1] - Y0 + (X * X) / (4 * hero.f2);
      const di = b * b - 4 * a * c;
      let t = -1;
      if (di >= 0) t = Math.abs(a) < 1e-7 ? -c / b : (-b - Math.sqrt(di)) / (2 * a);
      const hx = X + d[0] * t;
      if (!(t > 0) || Math.abs(hx) > ((hero.f2 * hero.A) / hero.f) * 1.25) return away();
      put([hero.cx + hx, p[1] + d[1] * t]);
      d = refl(d, norm(-hx / (2 * hero.f2), -1));
      if (opt.draw) hero.sec.lit += w / N;
    }
    lum = small ? 0.075 : 0.062;
    let marked = 0;
    const run = (list) => {
      for (const e of list) {
        const n = e.id ? spin(e.n, T(e.id)) : e.n,
          dn = d[0] * n[0] + d[1] * n[1],
          t = ((e.x - p[0]) * n[0] + (e.y - p[1]) * n[1]) / dn;
        const q = [p[0] + d[0] * t, p[1] + d[1] * t],
          off = (q[0] - e.x) * -n[1] + (q[1] - e.y) * n[0];
        if (e.id && opt.over && e.id === opt.stopAt) {
          res.stop = [p, d];
        }
        if (!(t > 0) || Math.abs(off) > e.half) {
          if (e.op === 'hole' && t > 0) {
            put(q);
            res.miss = e;
            return false;
          }
          res.miss = e;
          away();
          return false;
        }
        if (e.op === 'split') {
          const s0 = s;
          put(q);
          race.s0 = s;
          const keep = [p, d, s, w];
          w *= 0.62;
          k = 1;
          d = refl(d, e.b.n);
          if (opt.draw || opt.nominal) run(race.la.slice(1));
          if (opt.nominal) race.sA = s;
          [p, d, s] = keep;
          k = 1;
          d = refl(d, e.a.n);
          continue;
        }
        put(q);
        if (opt.draw && e.op === 'hole') tested++;
        if (opt.draw && e.part) e.part.lit += w / N;
        if (e.op === 'mirror') {
          d = refl(d, n);
          if (k && !e.mark && list === seq && marked) k = 0;
          if (e.tool && opt.draw && can[e.tool] && i % 3 === 0) {
            seg(p[0], p[1], e.tip[0], e.tip[1], s, s + 60, w * lum * 1.6, 1.5);
            e.lamp.lit += (w * 3.6) / N;
          }
          if (e.mark) {
            marked = 1;
            w = Math.min(1, w / 0.62);
            if (opt.nominal) race.sB = s;
          }
        } else if (e.op === 'bend') d = spin(d, e.a);
        else if (e.op === 'gate') {
          if (!can.pr && !opt.nominal) {
            d = refl(d, [0, 1]);
            d = norm(e.trap[0].x * 0 + (e.trap[1].x - e.x), e.trap[1].y - e.y);
            w *= 0.27;
            run(e.trap.slice(1));
            return false;
          }
          d = spin(d, e.a);
        } else if (e.op === 'fan') {
          const o = p[0] - e.x;
          fan.s = s;
          fan.w = (fan.w || 0) + w / N;
          put([e.out[0] + o, e.out[1]], true);
          d = [0, 1];
          if (!opt.nominal) w *= 0.25 + (0.75 * roll) / 98;
        } else if (e.op === 'page') {
          const o = (p[0] - e.x) / hero.beam;
          res.page = w;
          if (opt.draw) seg(p[0], p[1], open1[0] + o * W * 0.7, open1[2], s, s + 600, w * 0.05, 3);
          put([e.out[0] + p[0] - e.x, e.out[1]], true);
          d = [0, 1];
        } else if (e.op === 'tap') {
          if (opt.draw && i % 4 === 0) {
            const y = e.y + (p[0] - e.x) * 0.22,
              k2 = e.el === over ? 0.34 : 0.17;
            seg(p[0], y, e.left, y, s, s + p[0] - e.left, w * k2, 1.2);
            if (i % 24 === 0) seg(p[0], y, e.left, y, s, s + p[0] - e.left, w * k2 * 0.5, 8);
          }
        } else if (e.op === 'scope') {
          const o = p[0] - e.x,
            X = (o * end.f) / end.f2;
          res.end = w;
          put([e.x + o, e.y + end.f - end.f2 + (o * o) / (4 * end.f2)]);
          lum = 0.15;
          put([e.x + X, e.y + (X * X) / (4 * end.f)]);
          put([p[0], end.out]);
          if (opt.draw) {
            end.sec.lit += w / N;
            end.w = (end.w || 0) + w / N;
          }
          return true;
        } else if (e.op === 'end') return true;
      }
      return true;
    };
    run(seq);
    return res;
  }
  function retrace() {
    cnt = 0;
    tested = 0;
    parts.forEach((p) => (p.lit = 0));
    for (const e of seq)
      if (e.tool) e.part.type = can[e.tool] ? 1 : 0;
      else if (e.op === 'gate') e.part.type = can.pr ? 1 : 0;
    fan.w = 0;
    let a = 0,
      b = 0;
    for (let i = 0; i < N; i++) {
      const r = trace(i, { draw: true });
      a += r.page;
      b += r.end;
    }
    light.page = a / N;
    light.end = b / N;
    parts.forEach((p) => {
      if (p.end) p.lit = light.end;
    });
    for (const c of fan.cells) {
      const on = !c.dark && c.rank <= Math.round(roll);
      c.part.lit = on ? fan.w * 1.4 : 0;
      if (!on || fan.w < 0.01) continue;
      const { g, out } = fan,
        w = fan.w * (small ? 0.3 : 0.42),
        l = Math.hypot(c.x - g[0], c.y - g[1]);
      for (const [wd, m] of [
        [1.3, 1],
        [6, 0.12],
      ]) {
        seg(g[0], g[1], c.x, c.y, fan.s, fan.s + l, w * m, wd);
        seg(c.x, c.y, out[0], out[1], fan.s + l, fan.s + l * 2, w * m, wd);
      }
    }
    for (const g of ghosts)
      for (let k = 1; k < g.p.length; k++)
        seg(g.p[k - 1][0], g.p[k - 1][1], g.p[k][0], g.p[k][1], 0, 0, g.life * 0.8, 1.6, 2);
    const ok = tested > N * 0.9;
    if (ok !== passing) {
      passing = ok;
      const t = $('.lt');
      t.textContent = ok ? 'Test passing' : 'Test failing';
      t.classList.toggle('bad', !ok);
    }
    dirty = false;
  }

  /* ---------- the small agent: find the mirror that moved, then try angles until light gets through ---------- */
  const ghosts = [];
  let job = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, calm ? 0 : ms)),
    step = (k) => $$('#steps li').forEach((e, i) => e.classList.toggle('on', i === k)),
    log = (t) => ($('#log').textContent = t);
  const mirrorsById = (id) => hero.segs.find((e) => e.id === id) || seq.find((e) => e.id === id);
  function measure(e, a) {
    // how far from its target the light lands with this mirror at angle a
    let ray, from;
    if (e.op) {
      const n = spin(e.n, a),
        inD = refl(norm(e.to[0] - e.x, e.to[1] - e.y), e.n);
      ray = refl(inD, n);
      from = [e.x, e.y];
    } else {
      const x = e.x - hero.cx;
      ray = refl([0, 1], spin(norm(-x / (2 * hero.f), -1), a));
      from = [e.x, e.y];
      e.to = [hero.cx, hero.yp - hero.f];
    }
    const v = [e.to[0] - from[0], e.to[1] - from[1]],
      miss = v[0] * ray[1] - v[1] * ray[0],
      L = Math.hypot(...v) * 1.15;
    return { miss: Math.abs(miss), pts: [from, [from[0] + ray[0] * L, from[1] + ray[1] * L]] };
  }
  const ease = (id, to, ms) =>
    new Promise((res) => {
      const a = tilt[id] || 0,
        t0 = performance.now(),
        me = job;
      (function f() {
        if (me !== job) return res();
        const t = calm ? 1 : clamp((performance.now() - t0) / ms, 0, 1),
          k = 1 - (1 - t) ** 3;
        tilt[id] = mix(a, to, k);
        dirty = true;
        sync(id);
        t < 1 ? requestAnimationFrame(f) : res();
      })();
    });
  async function repair() {
    const me = ++job;
    step(0);
    await wait(550);
    if (me !== job) return;
    const bad = Object.keys(tilt).filter((id) => Math.abs(tilt[id]) > 0.002);
    if (!bad.length) return;
    $('#knock').disabled = true;
    let tries = 0;
    for (const id of bad) {
      const e = mirrorsById(id);
      step(1);
      log('The test fails. Checking each step for the cause.');
      await wait(650);
      if (me !== job) return;
      step(2);
      let best = tilt[id],
        bm = measure(e, best).miss,
        turn = 0.16;
      while (bm > 0.6 && tries < 60) {
        let moved = false;
        for (const s of [turn, -turn]) {
          const m = measure(e, best + s);
          tries++;
          ghosts.push({ p: m.pts, life: 1 });
          dirty = true;
          log(`Fix ${tries}: still failing, off by ${m.miss < 10 ? m.miss.toFixed(1) : Math.round(m.miss)} pixels.`);
          await wait(105);
          if (me !== job) return;
          if (m.miss < bm) {
            bm = m.miss;
            best += s;
            moved = true;
            ease(id, best, 110);
            break;
          }
        }
        if (!moved) turn /= 2.6;
      }
      step(3);
      await ease(id, 0, 320);
      if (me !== job) return;
      tilt[id] = 0;
    }
    dirty = true;
    $('#knock').disabled = false;
    log(`Fixed. The test passes after ${tries} tries.`);
    setTimeout(() => me === job && step(-1), 1800);
    pulse();
  }
  let knockN = 0;
  $('#knock').onclick = () => {
    const id = 'a' + [2, 1, 3][knockN++ % 3];
    job++;
    log('Something moved, and the test broke.');
    ease(id, (knockN % 2 ? 1 : -1) * (0.2 + Math.random() * 0.16), 420).then(repair);
  };
  $$('.p').forEach((el) => {
    const on = (v) => () => {
      over = v ? el : null;
      dirty = true;
    };
    el.addEventListener('pointerenter', on(1));
    el.addEventListener('pointerleave', on(0));
    el.addEventListener('focusin', on(1));
    el.addEventListener('focusout', on(0));
  });
  let hs = {};
  const sync = (id) => {
    const h = hs[id];
    if (h) h.setAttribute('aria-valuenow', Math.round((tilt[id] || 0) * 57.3));
  };
  function handles() {
    const box = $('#handles');
    [...hero.segs, ...seq.filter((e) => e.id)].forEach((e, i) => {
      let h = hs[e.id];
      if (!h) {
        h = hs[e.id] = D.createElement('div');
        h.className = 'h';
        h.tabIndex = 0;
        h.setAttribute('role', 'slider');
        h.setAttribute('aria-label', i < 6 ? `Telescope mirror ${i + 1}, angle` : `Mirror ${i - 5}, angle`);
        h.setAttribute('aria-valuemin', -30);
        h.setAttribute('aria-valuemax', 30);
        h.setAttribute('aria-valuenow', 0);
        box.append(h);
        let g = null;
        const id = e.id,
          set = (a) => {
            tilt[id] = clamp(a, -0.52, 0.52);
            dirty = true;
            sync(id);
          };
        h.onpointerdown = (ev) => {
          job++;
          $('#knock').disabled = false;
          g = { x: ev.clientX, y: ev.clientY, a: tilt[id] || 0 };
          h.setPointerCapture(ev.pointerId);
        };
        h.onpointermove = (ev) => {
          if (g) set(g.a + (ev.clientX - g.x - (ev.clientY - g.y) * 0.5) / 150);
        };
        h.onpointerup = h.onpointercancel = (ev) => {
          if (!g) return;
          const still = Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 4;
          g = null;
          if (still && ev.type === 'pointerup') ease(id, 0.2, 260).then(repair);
          else repair();
        };
        h.onkeydown = (ev) => {
          const d = { ArrowLeft: -0.05, ArrowRight: 0.05, ArrowUp: 0.05, ArrowDown: -0.05 }[ev.key];
          if (d) {
            ev.preventDefault();
            job++;
            set((tilt[id] || 0) + d);
            clearTimeout(h.t);
            h.t = setTimeout(repair, 700);
          }
        };
      }
      h.style.left = e.x + 'px';
      h.style.top = e.y + 'px';
      if (i < 6) {
        h.style.width = (hero.A - hero.h) / 3 - 2 + 'px';
        h.style.marginLeft = -(hero.A - hero.h) / 6 + 1 + 'px';
        h.style.borderRadius = '14px';
      }
    });
  }
  const TOOLS = { read: 'read files', test: 'run tests', pr: 'open a pull request', del: 'delete files' };
  const allow = (k, v, quiet) => {
    can[k] = v;
    dirty = true;
    const box = $(`[data-tool=${k}]`);
    box.checked = v;
    $('.port-' + k).classList.toggle('shut', !v);
    if (!quiet)
      $('#allowed').textContent =
        k === 'pr' && !v
          ? 'The agent can keep working, but its work stays in the sandbox.'
          : `The agent ${v ? 'can now' : 'can no longer'} ${TOOLS[k]}.`;
  };
  $$('[data-tool]').forEach((b) => {
    b.onchange = () => allow(b.dataset.tool, b.checked);
    allow(b.dataset.tool, can[b.dataset.tool], true);
  });
  /* scrolling away restores the beam, so the rest of the page is never left dark */
  new IntersectionObserver((es) =>
    es.forEach((e) => {
      if (!e.isIntersecting && !can.pr) allow('pr', true);
    }),
  ).observe($('.runtime'));
  const also = $('.also');
  if (!calm) {
    also.classList.add('wait');
    new IntersectionObserver(
      (es, o) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            also.classList.remove('wait');
            o.disconnect();
          }
        }),
      { threshold: 0.35 },
    ).observe(also);
  }
  let rollT = 0;
  const setRoll = (v) => {
    roll = v;
    $('#roll').value = Math.round(v);
    $('#pct').textContent = Math.round(v);
    dirty = true;
  };
  $('#roll').oninput = (e) => {
    rollT = 0;
    setRoll(+e.target.value);
  };
  const startRoll = () => {
    if (calm) return setRoll(98);
    rollT = performance.now();
  };
  $('#rollgo').onclick = startRoll;
  const startRace = () => {
    race.t = calm ? 99 : 0;
  };
  $('#race').onclick = startRace;
  let once = {};
  const io = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting && !once[e.target.dataset.s]) {
          once[e.target.dataset.s] = 1;
          e.target.dataset.s === 'fan' ? startRoll() : startRace();
        }
      }),
    { threshold: 0.45 },
  );
  if (!calm) $$('[data-s=fan],[data-s=race]').forEach((e) => io.observe(e));

  /* ---------- drawing ---------- */
  const V2 = '#version 300 es\nprecision highp float;',
    FS = V2 + 'layout(location=0) in vec2 q;out vec2 v;void main(){v=q*.5+.5;gl_Position=vec4(q,0,1);}';
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const o = gl.createShader(t);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const a = gl.getActiveUniform(p, i);
      u[a.name] = gl.getUniformLocation(p, a.name);
    }
    return { p, u };
  };
  const NOI =
    'uniform sampler2D noi;float haze(vec2 p,float t){float a=texture(noi,p/620.+vec2(t*.011,-t*.006)).r,b=texture(noi,p/210.+vec2(-t*.017,t*.012)).r,c=texture(noi,p/61.+vec2(t*.02,t*.03)).r;return a*.5+b*.32+c*.18;}';
  const pRay = prog(
    V2 +
      `layout(location=0) in vec2 q;layout(location=1) in vec4 ab;layout(location=2) in vec4 sw;layout(location=3) in float k;uniform vec2 vp;uniform float sy;out vec4 v;out vec2 pg;flat out float kk;
void main(){vec2 a=ab.xy,b=ab.zw,d=b-a;float l=max(length(d),.001);d/=l;vec2 n=vec2(-d.y,d.x);float e=sw.w*2.2+1.;float t=q.x*.5+.5;vec2 p=a+d*(l*t)+n*q.y*e;pg=p;v=vec4(q.y*e,mix(sw.x,sw.y,t),sw.z,sw.w);kk=k;p.y-=sy;gl_Position=vec4(p/vp*2.-1.,0,1);gl_Position.y*=-1.;}`,
    V2 +
      NOI +
      `in vec4 v;in vec2 pg;flat in float kk;uniform float front,t,rs,rf;uniform vec4 pul;uniform float ht;out vec4 o;
void main(){float g=exp(-v.x*v.x/(v.w*v.w)*1.4);float a=v.z*g;if(kk>1.5){o=vec4(vec3(1.,.42,.16)*a,1);return;}
a*=smoothstep(front,front-90.,v.y);float d=v.y-pul.x;a*=1.+pul.y*exp(-d*d/26000.);
if(kk>.5){float x=v.y-rs;a*=smoothstep(rf,rf-26.,x)*(.5+2.8*exp(-(rf-x)*(rf-x)/9000.))+.05;}
a*=smoothstep(ht,ht+150.,pg.y);float h=haze(pg,t);a*=.28+1.5*h*h*1.9;o=vec4(vec3(1.,.9,.72)*a,1);}`,
  );
  const pBlur = prog(
    FS,
    V2 +
      'in vec2 v;uniform sampler2D s;uniform vec2 d;out vec4 o;void main(){vec3 c=texture(s,v).rgb*.2;c+=(texture(s,v+d*1.4).rgb+texture(s,v-d*1.4).rgb)*.2;c+=(texture(s,v+d*3.3).rgb+texture(s,v-d*3.3).rgb)*.12;c+=(texture(s,v+d*5.4).rgb+texture(s,v-d*5.4).rgb)*.08;o=vec4(c,1);}',
  );
  const TON = 'vec3 ton(vec3 l){return 1.-exp(-l*1.75);}';
  const pOut = prog(
    FS,
    V2 +
      NOI +
      TON +
      `in vec2 v;uniform sampler2D s,b1,b2;uniform vec2 vp;uniform float sy,t,pl;uniform vec4 op;uniform vec4 cl;out vec4 o;
float H(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 p=vec2(v.x*vp.x,(1.-v.y)*vp.y+sy);vec3 L=texture(s,v).rgb+texture(b1,v).rgb*.5+texture(b2,v).rgb*.85;
float n=haze(p*.6,t*.6);vec3 bg=mix(vec3(.083,.078,.07),vec3(.03,.028,.026),smoothstep(op.z,cl.z,p.y));bg*=.8+.45*n;vec3 c=bg+ton(L)*(1.-bg);
if(p.y>op.y&&p.y<cl.z){float a=clamp((p.y-op.y)/(op.z-op.y),0.,1.),b=clamp((p.y-cl.y)/(cl.z-cl.y),0.,1.);float cx=mix(op.x,cl.x,b);float hw=mix(7.,vp.x*.62,a);hw=mix(hw,8.,b);hw=b>0.?mix(max(cl.x,vp.x-cl.x)*1.08,8.,b):hw;float d=abs(p.x-cx)-hw;float k=max(a<1.?a:1.,0.);
vec3 pa=vec3(.957,.937,.89)*(.955+.07*haze(p*.8,t));pa=mix(pa,vec3(1.,.985,.94),(1.-a)*.8+b*.8);float dim=mix(.86,1.,pl);float inn=smoothstep(1.2,-1.2,d);float fade=mix(1.,.9,0.);float near=min(a<1.?pl:1.,b>0.?pl:1.);c=mix(c,pa*dim*fade,inn*mix(near,1.,min(smoothstep(.75,1.,a),1.-smoothstep(.0,.3,b))));c+=vec3(1.,.88,.66)*.2*pl*exp(-max(d,0.)/34.)*(1.-inn);}
c+=(H(gl_FragCoord.xy+fract(t)*61.)-.5)*.016;o=vec4(c,1);}`,
  );
  const pPart = prog(
    V2 +
      `layout(location=0) in vec2 q;layout(location=1) in vec4 a;layout(location=2) in vec4 b;uniform vec2 vp;uniform float sy;out vec2 l,sc;flat out vec4 B;flat out vec2 h;
void main(){h=a.zw;B=b;vec2 e=b.y>3.5&&b.y<4.5?vec2(a.z+4.):a.zw+6.;l=q*e;float c=cos(b.x),s=sin(b.x);vec2 p=a.xy+vec2(l.x*c-l.y*s,l.x*s+l.y*c);p.y-=sy;sc=p/vp;sc.y=1.-sc.y;gl_Position=vec4(sc*2.-1.,0,1);}`,
    V2 +
      TON +
      `in vec2 l,sc;flat in vec4 B;flat in vec2 h;uniform sampler2D s,b1;uniform vec2 vp;out vec4 o;
float bx(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
void main(){float ty=B.y,lit=clamp(B.z,0.,1.6),d;vec2 n;
if(ty<.5||ty>4.5&&ty<6.5){d=bx(l,h,2.);float a=smoothstep(.7,-.7,d);float f=clamp(l.y/h.y*.5+.5,0.,1.);vec3 g=ty>5.5?vec3(.42,.4,.36):mix(vec3(.95,.68,.27),vec3(.3,.19,.08),smoothstep(.0,.9,1.-f));if(ty>5.5)g*=.55;
g*=.5+.4*(1.-abs(l.x/h.x)*.4);float edge=smoothstep(h.y-2.2,h.y-.6,l.y);if(ty<5.5&&ty>4.5)g=mix(vec3(.4,.27,.12),vec3(.95,.7,.3),1.-f);g+=vec3(1.,.86,.55)*edge*(.25+lit*.9);o=vec4(g+ton(texture(b1,sc).rgb)*vec3(.6,.42,.18),1.)*a;return;}
if(ty>6.5&&ty<7.5){d=bx(l,h,1.);float a=smoothstep(.8,-.4,d);vec3 c=mix(vec3(.24,.23,.21),vec3(1.,.93,.76),min(lit,1.));o=vec4(c,1.)*a;o.rgb+=vec3(1.,.8,.45)*lit*.35*exp(-max(d,0.)*.5)*(1.-a);return;}
if(ty>3.5&&ty<4.5){float r=length(l);d=abs(r-(h.x-h.y))-h.y*.55;n=l/max(r,1.)*sign(r-(h.x-h.y));}
else if(ty>1.5&&ty<2.5){float R=(h.x*h.x+h.y*h.y)/(2.*h.y);d=max(length(l-vec2(0,R-h.y))-R,length(l+vec2(0,R-h.y))-R);n=normalize(vec2(l.x/h.x*.5,l.y/h.y)+1e-4);}
else{d=bx(l,h,3.);n=normalize(vec2(l.x/h.x,l.y/h.y)*abs(l/h)*abs(l/h)+1e-4);}
float a=smoothstep(.8,-.8,d),rim=smoothstep(-5.,-.3,d);float c=cos(B.x),q=sin(B.x);vec2 N=vec2(n.x*c-n.y*q,-(n.x*q+n.y*c));vec2 k=N*rim*16./vp;
vec3 L=vec3(texture(s,sc+k*.8).r,texture(s,sc+k).g,texture(s,sc+k*1.25).b)*.8+texture(b1,sc+k).rgb*.9;vec3 g=vec3(.1,.098,.09)+ton(L);g+=vec3(1.,.95,.85)*rim*(.1+.3*pow(max(dot(N,normalize(vec2(.5,.8))),0.),2.)+lit*.25);
if(ty>2.5&&ty<3.5)g*=.7+.3*step(.5,fract(l.x/3.));if(ty>7.5)g+=vec3(1.,.9,.7)*.35*smoothstep(1.3,.2,abs(l.x-l.y)*.7);o=vec4(g,1.)*a;}`,
  );
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = (b, sizes) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (b) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      const st = sizes.reduce((a, c) => a + c) * 4;
      let o = 0;
      sizes.forEach((n, i) => {
        gl.enableVertexAttribArray(i + 1);
        gl.vertexAttribPointer(i + 1, n, gl.FLOAT, false, st, o);
        gl.vertexAttribDivisor(i + 1, 1);
        o += n * 4;
      });
    }
    return v;
  };
  const rb = gl.createBuffer(),
    pb = gl.createBuffer(),
    vR = vao(rb, [4, 4, 1]),
    vP = vao(pb, [4, 4]),
    vQ = vao();
  const tex = (w, h, i, f, t, d, wrap = gl.CLAMP_TO_EDGE) => {
    const x = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, x);
    gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, d);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, wrap],
      [gl.TEXTURE_WRAP_T, wrap],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return x;
  };
  const NS = 128,
    nd = new Uint8Array(NS * NS);
  {
    let g = new Float32Array(NS * NS),
      amp = 1,
      tot = 0;
    for (let c = 4; c <= 64; c *= 2, amp *= 0.55) {
      const v = Array.from({ length: c * c }, Math.random),
        sm = (t) => t * t * (3 - 2 * t);
      tot += amp;
      for (let y = 0; y < NS; y++)
        for (let x = 0; x < NS; x++) {
          const u = (x / NS) * c,
            w = (y / NS) * c,
            i = u | 0,
            j = w | 0,
            a = sm(u - i),
            b = sm(w - j),
            V = (p, q) => v[(q % c) * c + (p % c)];
          g[y * NS + x] += amp * mix(mix(V(i, j), V(i + 1, j), a), mix(V(i, j + 1), V(i + 1, j + 1), a), b);
        }
    }
    g.forEach((v, i) => (nd[i] = clamp((v / tot - 0.5) * 1.7 + 0.5, 0, 1) * 255));
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const tN = tex(NS, NS, gl.R8, gl.RED, gl.UNSIGNED_BYTE, nd, gl.REPEAT);
  let T = [];
  const target = (w, h) => {
    const t = tex(w, h, okhf ? gl.RGBA16F : gl.RGBA8, gl.RGBA, okhf ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null),
      f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  let ch = 0;
  function size() {
    ch = cv.clientHeight;
    const w = Math.round(W * dpr),
      h = Math.round(ch * dpr);
    if (cv.width === w && cv.height === h && T.length) return;
    cv.width = w;
    cv.height = h;
    T.forEach((t) => {
      gl.deleteTexture(t.t);
      gl.deleteFramebuffer(t.f);
    });
    T = [target(w, h)];
    for (const k of [4, 4, 14, 14]) T.push(target(Math.max(2, (w / k) | 0), Math.max(2, (h / k) | 0)));
  }
  const bind = (p, o) => {
    let i = 0;
    for (const k in o) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, o[k]);
      gl.uniform1i(p.u[k], i++);
    }
  };
  const into = (t) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null);
    gl.viewport(0, 0, t ? t.w : cv.width, t ? t.h : cv.height);
  };
  const blur = (a, b, sx, sy) => {
    into(b);
    gl.useProgram(pBlur.p);
    bind(pBlur, { s: a.t });
    gl.uniform2f(pBlur.u.d, sx, sy);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  let front = calm ? 1e6 : 0,
    pul = [-1e4, 0],
    pl = 1,
    last = 0,
    partData,
    ls = -1,
    time = 40;
  function pulse() {
    pul = [sAt(scrollY), 1.6];
  }
  function sAt(y) {
    let b = 0;
    for (const p of path) {
      if (p[1] <= y) b = Math.max(b, p[2]);
    }
    return b;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (D.hidden) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const sy = scrollY;
    if (calm && !dirty && sy === ls) return;
    ls = sy;
    if (!calm) time += dt;
    if (rollT) {
      const t = (now - rollT) / 1000,
        v = t < 0.9 ? 1 : t < 1.7 ? 10 : t < 2.6 ? 50 : 98;
      roll = Math.abs(v - roll) < 0.5 ? v : roll + (v - roll) * Math.min(1, dt * 9);
      setRoll(roll);
      if (t > 3.6) {
        rollT = 0;
        setRoll(98);
      }
    }
    if (race.t < 99) race.t += dt;
    if (ghosts.length) {
      ghosts.forEach((g) => (g.life -= dt * 1.5));
      for (let i = ghosts.length; i--;) if (ghosts[i].life <= 0) ghosts.splice(i, 1);
      dirty = true;
    }
    if (dirty) retrace();
    if (!calm) {
      const goal = sAt(sy + H * 1.25) + 700,
        base = sAt(sy - H * 0.6);
      front = Math.max(front, base);
      if (goal > front) front += Math.min((goal - front) * dt * 3.4 + 260 * dt, 5200 * dt);
      pul[0] += 3600 * dt;
    }
    pl += (light.page - pl) * Math.min(1, dt * 5);
    if (calm) pl = light.page;
    gl.disable(gl.BLEND);
    into(T[0]);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pRay.p);
    gl.bindVertexArray(vR);
    gl.bindBuffer(gl.ARRAY_BUFFER, rb);
    gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, cnt * F), gl.DYNAMIC_DRAW);
    bind(pRay, { noi: tN });
    let u = pRay.u;
    gl.uniform2f(u.vp, W, ch);
    gl.uniform1f(u.sy, sy);
    gl.uniform1f(u.front, front);
    gl.uniform1f(u.ht, small ? hero.top : -200);
    gl.uniform1f(u.t, time);
    gl.uniform4f(u.pul, pul[0], pul[1], 0, 0);
    gl.uniform1f(u.rs, race.s0 || 0);
    const len = race.sA - race.s0;
    gl.uniform1f(u.rf, race.t >= 99 ? 1e6 : race.t < 0.5 ? -1e3 : ((race.t - 0.5) / 3.4) * len);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(vQ);
    const a = T[1],
      b = T[2],
      c = T[3],
      d = T[4];
    blur(T[0], a, 1 / a.w, 0);
    blur(a, b, 0, 1 / a.h);
    blur(b, a, 1.6 / a.w, 0);
    blur(a, b, 0, 1.6 / a.h);
    blur(b, c, 1.2 / c.w, 0);
    blur(c, d, 0, 1.2 / c.h);
    blur(d, c, 1.7 / c.w, 0);
    blur(c, d, 0, 1.7 / c.h);
    into(null);
    gl.useProgram(pOut.p);
    bind(pOut, { s: T[0].t, b1: b.t, b2: d.t, noi: tN });
    u = pOut.u;
    gl.uniform2f(u.vp, W, ch);
    gl.uniform1f(u.sy, sy);
    gl.uniform1f(u.t, time);
    gl.uniform1f(u.pl, pl);
    gl.uniform4f(u.op, open1[0], open1[1], open1[2], 0);
    gl.uniform4f(u.cl, close1[0], close1[1], close1[2], 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const vis = parts.filter((p) => p.y > sy - 420 && p.y < sy + ch + 420),
      arr = new Float32Array(vis.length * 8);
    vis.forEach((p, i) => {
      const e = p.e,
        tl = e && e.id ? tilt[e.id] || 0 : 0;
      arr.set([p.x, p.y, p.hx, p.hy, p.rot + tl, p.type, p.lit, 0], i * 8);
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pPart.p);
    gl.bindVertexArray(vP);
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    bind(pPart, { s: T[0].t, b1: b.t });
    u = pPart.u;
    gl.uniform2f(u.vp, W, ch);
    gl.uniform1f(u.sy, sy);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, vis.length);
  }
  /* ---------- page ---------- */
  const nav = $$('.bar nav a');
  function onScroll() {
    const y = scrollY;
    root.classList.toggle('moved', y > 6);
    root.classList.toggle('scrolled', y > H * 0.6);
    root.classList.toggle('on-paper', y + 34 > open1[1] + (open1[2] - open1[1]) * 0.8 && y + 34 < close1[1] + 40);
    const m = y + H * 0.45;
    let cur = '';
    for (const id of ['work', 'reading', 'side-projects']) if (rectOf(D.getElementById(id)).y <= m) cur = id;
    nav.forEach((a) =>
      a.hash.slice(1) === cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'),
    );
  }
  let lw = 0,
    lh = 0;
  const re = () => {
    layout();
    onScroll();
  };
  layout();
  onScroll();
  addEventListener('scroll', onScroll, { passive: true });
  new ResizeObserver(() => {
    const h = D.body.offsetHeight;
    if (root.clientWidth !== lw || h !== lh) {
      lw = root.clientWidth;
      lh = h;
      re();
    }
  }).observe(D.body);
  D.fonts.ready.then(re);
  cv.addEventListener('webglcontextlost', () => root.classList.add('no-gl'));
  addEventListener('load', () => setTimeout(() => root.classList.add('ready'), 400));
  requestAnimationFrame(frame);
})();
