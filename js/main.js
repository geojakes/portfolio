/*
 * The beam of light behind the page.
 *
 * layout()  reads the .stage boxes and lists, in order, every optic the light meets.
 * trace()   follows one ray through that list. 84 rays make the beam.
 * grow()    says how much of a stop's picture to show. Each one plays when it comes into view.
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
    pics,
    fans,
    end,
    path,
    open1,
    close1,
    small,
    loop = null,
    gate = null;
  const t0 = {}; // stage name -> seconds since it came into view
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
    $$('.stage').forEach((e) => {
      S[e.dataset.s] = rectOf(e);
      const a = e.closest('.stop');
      S[e.dataset.s].top = a ? rectOf(a).y : 0;
    });
    pics = [];
    fans = {};
    const gx = W - (small ? 15 : Math.max(38, W * 0.035)),
      bw = small ? 7 : 12,
      beam = small ? 4.5 : 7;
    /* telescope */
    let r = S.hero;
    const A = Math.min(r.w * (small ? 0.43 : 0.4), 300, (small ? r.h - 50 : r.h * 0.7) / 1.28),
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
    /* cross to the next stop in the gap above it; on a phone, run down the right edge beside the text first */
    const enter = (st, x) => {
      if (small) {
        down(gx, cur[1] + 34);
        down(x, st.y - 10);
      } else down(x, st.top + 6);
    };
    /* before and after: the beam feeds two pictures, side by side */
    const pair = (k) => {
      const r = S[k],
        x = r.x + (small ? 28 : r.w * 0.06),
        kind = $(`[data-s=${k}]`).dataset.pic;
      enter(r, x);
      const f = $$(`[data-s=${k}] .row`).map((el) => {
        const q = rectOf(el),
          h = q.h - (small ? 40 : 52);
        return { x: q.x + q.w / 2, y: q.y + h / 2, r: Math.min(q.w, h) / 2 - 8, f: +el.dataset.f };
      });
      const y = kind === 'stack' ? f[0].y + f[0].r + 6 : f[0].y,
        pic = { k, kind, f, s: 0, w: 0 };
      pics.push(pic);
      seq.push({ op: 'feed', x, y, n: [0, -1], half: 60, pic, part: part(8, x, y, bw, bw, 0) });
      cur = [x, r.y + r.h];
    };
    /* lines that spread from one point and meet again */
    const spread = (k, n, half, dark = []) => {
      const r = S[k],
        x = small ? W / 2 : k === 'fan' ? cur[0] : r.x + r.w / 2,
        mid = r.x + r.w / 2;
      enter(r, x);
      const g = [x, r.y + (small ? 24 : 10)],
        out = [x, r.y + r.h - 22],
        w = small ? r.w - 28 : r.w * half,
        f = (fans[k] = { g, out, n, cells: [], w: 0, s: 0 });
      part(3, g[0], g[1], bw * 3, 6, 0);
      part(2, out[0], out[1], bw * 3, 11, 0);
      for (let i = 0; i < n; i++) {
        const cx = mid - w / 2 + (w * (i + 0.5)) / n,
          y = r.y + r.h * 0.5;
        f.cells.push({
          x: cx,
          y,
          dark: dark.includes(i),
          part:
            n > 20
              ? part(7, cx, y, small ? 1.1 : 2.2, small ? 9 : 14, 0)
              : part(2, cx, y, small ? 15 : 24, small ? 6 : 8, 0),
        });
      }
      f.cells
        .filter((c) => !c.dark)
        .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
        .forEach((c, i, l) => (c.rank = i / l.length));
      seq.push({ op: 'fan', x: g[0], y: g[1], n: [0, -1], half: 60, out, f });
      cur = out;
    };
    /* an agent's tools: lines that meet three layers of permissions, and some are blocked */
    const gates = (k) => {
      const r = S[k],
        x = small ? W / 2 : r.x + r.w / 2;
      enter(r, x);
      const g = [x, r.y + (small ? 24 : 10)],
        out = [x, r.y + r.h - 22],
        w = small ? r.w - 84 : r.w * 0.72,
        n = 14,
        stops = { 2: 0, 9: 0, 5: 1, 12: 1, 7: 2 },
        at = (q) => r.y + r.h * q,
        ys = [0.4, 0.52, 0.64].map(at);
      part(3, g[0], g[1], bw * 3, 6, 0);
      part(2, out[0], out[1], bw * 3, 11, 0);
      ys.forEach((y) => part(1, x, y, w / 2 + 14, small ? 5 : 7, 0));
      gate = {
        k,
        g,
        out,
        y1: at(0.32),
        y2: at(0.72),
        w: 0,
        s: 0,
        lines: Array.from({ length: n }, (_, i) => {
          const cx = x - w / 2 + (w * (i + 0.5)) / n,
            y = i in stops ? ys[stops[i]] - (small ? 9 : 13) : 0;
          return { x: cx, y, part: y ? part(0, cx, y, small ? 8 : 13, 4, Math.PI) : null };
        }),
      };
      seq.push({ op: 'fan', x: g[0], y: g[1], n: [0, -1], half: 60, out, f: gate });
      cur = out;
    };
    spread('six', 6, 0.9);
    gates('agent');
    spread('fan', 100, 0.94, [23, 88]);
    pair('m3');
    pair('m2');
    r = S.m2;
    /* down the margin, then open up into a page of light */
    const o = rectOf($('#open')),
      cl = rectOf($('#close'));
    down(gx, r.y + r.h + 14);
    down(W / 2, o.y + 30);
    open1 = [W / 2, o.y + 74, o.y + o.h];
    close1 = [gx, cl.y, cl.y + cl.h - 60];
    part(2, open1[0], open1[1], bw * 3, 12, 0);
    part(2, close1[0], close1[2], bw * 2.2, 10, 0);
    seq.push({ op: 'page', x: open1[0], y: open1[1], n: [0, -1], half: 60, out: [close1[0], close1[2]] });
    cur = [close1[0], close1[2]];
    /* a line of light for each group of projects, tapped off the main beam */
    $$('.p').forEach((el) => {
      const q = rectOf(el),
        e = { op: 'tap', x: gx, y: q.y, n: [0, -1], half: 60, el, left: q.x };
      e.part = part(8, gx, q.y, bw, bw, 0);
      part(1, q.x - 3, q.y, 3, 8, 0);
      seq.push(e);
      if (el.querySelector('.loop')) {
        // the OrcaFit pipeline: light enters at the bottom right and goes round clockwise
        const b = S.loop,
          x0 = b.x + 12,
          x1 = b.x + b.w - 12,
          y0 = b.y + 12,
          y1 = b.y + b.h - 12,
          c = [
            [x1, y1],
            [x0, y1],
            [x0, y0],
            [x1, y0],
            [x1, y1],
          ];
        chain([], c, bw * 1.7);
        part(8, x1, y1, bw, bw, 0);
        part(8, gx, y1, bw, bw, 0);
        loop = { c, x1, y1, w: 0, s: 0, len: 2 * (x1 - x0 + y1 - y0), a: x1 - x0, b: y1 - y0 };
        seq.push({ op: 'loop', x: gx, y: y1, n: [0, -1], half: 60 });
      }
    });
    /* the first telescope upside down: the beam goes in small and comes out wide */
    r = S.end;
    const A2 = Math.min(r.w * (small ? 0.43 : 0.4), 300, (small ? r.h - 90 : r.h * 0.7) / 1.28),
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
    path = trace(2).pts;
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
    over = null;
  const seg = (ax, ay, bx, by, sa, sb, w, wd, k = 0) => {
    if (cnt >= NMAX) return;
    buf.set([ax, ay, bx, by, sa, sb, w, wd, k], cnt++ * F);
  };
  const refl = (d, n) => {
    const k = 2 * (d[0] * n[0] + d[1] * n[1]);
    return [d[0] - k * n[0], d[1] - k * n[1]];
  };
  /* follow ray i; opt.draw emits the segments to draw */
  function trace(i, opt = {}) {
    const pts = [],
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
    d = refl([0, 1], norm(-x / (2 * hero.f), -1));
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
    const run = (list) => {
      for (const e of list) {
        const n = e.n,
          dn = d[0] * n[0] + d[1] * n[1],
          t = ((e.x - p[0]) * n[0] + (e.y - p[1]) * n[1]) / dn;
        const q = [p[0] + d[0] * t, p[1] + d[1] * t],
          off = (q[0] - e.x) * -n[1] + (q[1] - e.y) * n[0];
        if (!(t > 0) || Math.abs(off) > e.half) {
          away();
          return false;
        }
        put(q);
        if (opt.draw && e.part) e.part.lit += w / N;
        if (e.op === 'mirror') d = refl(d, n);
        else if (e.op === 'feed') {
          if (opt.draw) {
            const g = e.pic,
              y = e.y + p[0] - e.x,
              a = g.f[0],
              b = g.f[1];
            g.s = s;
            g.w += w / N;
            const runs =
              g.kind === 'stack'
                ? [[p[0], b.x + b.r * 0.62]]
                : [
                    [p[0], a.x - a.r],
                    [a.x + a.r, b.x - b.r],
                  ];
            if (i % 4 === 0) for (const [x1, x2] of runs) seg(x1, y, x2, y, s, s + x2 - p[0], w * lum * 1.1, 1.3);
          }
        } else if (e.op === 'fan') {
          const o = p[0] - e.x;
          e.f.s = s;
          if (opt.draw) e.f.w += w / N;
          put([e.out[0] + o, e.out[1]], true);
          d = [0, 1];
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
        } else if (e.op === 'loop') {
          loop.s = s;
          if (opt.draw) {
            loop.w += w / N;
            if (i % 4 === 0) {
              const y = e.y + (p[0] - e.x) * 0.3;
              seg(p[0], y, loop.x1, y, s, s, w * 0.17, 1.2);
            }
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
  /* the before-and-after pictures; g runs from 0 to 1 as the stop plays */
  function draw(p, g) {
    const L = (ax, ay, bx, by, w, wd = small ? 2.2 : 3, glow = true) => {
      seg(ax, ay, bx, by, p.s, p.s, w, wd);
      if (glow && w > 0.4) seg(ax, ay, bx, by, p.s, p.s, w * 0.13, wd * 4);
    };
    const at = (c, t, r) => [c.x + Math.sin(t) * r, c.y - Math.cos(t) * r];
    const ring = (c, r, w, wd = small ? 2.2 : 3) => {
      seg(c.x - r, c.y, c.x + r, c.y, p.s, p.s, w, wd, r);
      seg(c.x - r, c.y, c.x + r, c.y, p.s, p.s, w * 0.13, wd * 4, r);
    }; // one piece, so there are no joins
    const ticks = (c, r1, r2, w) => {
      for (let i = 0; i < 12; i++) L(...at(c, (i * TAU) / 12, r1), ...at(c, (i * TAU) / 12, r2), w, 1.5);
    };
    const hand = (c, t, l, w, wd) => L(c.x, c.y, ...at(c, t, l), w, wd);
    if (p.kind === 'setup') {
      // a calendar, then a clock
      const [a, b] = p.f,
        w = a.r * 0.92,
        x0 = a.x - w,
        x1 = a.x + w,
        y0 = a.y - w * 0.88,
        y1 = a.y + w * 0.95,
        yh = y0 + w * 0.42;
      for (const q of [
        [x0, y0, x1, y0],
        [x1, y0, x1, y1],
        [x1, y1, x0, y1],
        [x0, y1, x0, y0],
        [x0, yh, x1, yh],
      ])
        L(...q, 0.85);
      for (const u of [-0.5, 0.5]) L(a.x + w * u, y0 - w * 0.13, a.x + w * u, y0 + w * 0.13, 0.85);
      for (let i = 0; i < 20; i++) {
        const cx = x0 + (w * 2 * ((i % 5) + 0.8)) / 5.6,
          cy = yh + ((y1 - yh) * (Math.floor(i / 5) + 0.75)) / 4.5;
        L(cx - w * 0.08, cy, cx + w * 0.08, cy, i / 20 < g ? 0.9 : 0.13, small ? 1.8 : 3, false);
      }
      const m = (g * TAU) / 6;
      ring(b, b.r, 0.85);
      ticks(b, b.r * 0.8, b.r * 0.9, 0.5);
      hand(b, m, b.r * 0.7, 1.1);
      hand(b, -TAU / 6, b.r * 0.42, 0.8);
    } else
      for (const c of p.f)
        for (let i = 0; i < 10; i++) {
          // ten blocks are the old build time
          const h = c.r / 5,
            y = c.y + c.r - h * (i + 0.5),
            w = c.r * 0.62,
            on = i < c.f * 10 && i < g * 10;
          L(c.x - w, y, c.x + w, y, on ? 1.15 : 0.1, on ? h * 0.2 : 1.5, false);
        }
  }
  /* a point on the loop, l pixels after the bottom right corner */
  function onLoop(l) {
    const { c, len } = loop;
    l = ((l % len) + len) % len;
    for (let i = 0; i < 4; i++) {
      const d = Math.abs(c[i + 1][0] - c[i][0]) + Math.abs(c[i + 1][1] - c[i][1]);
      if (l <= d) return [mix(c[i][0], c[i + 1][0], l / d), mix(c[i][1], c[i + 1][1], l / d)];
      l -= d;
    }
    return c[4];
  }
  const LAP = 9,
    stepEls = $$('.loop li');
  let base = 0,
    step = -2;
  function drawLoop() {
    cnt = base;
    if (!loop || loop.w < 0.01) return;
    const { c, len, a, b, s, w } = loop,
      g = grow('loop'),
      wd = small ? 2 : 3;
    let left = len * g;
    for (let i = 0; i < 4 && left > 0; i++) {
      const d = i % 2 ? b : a,
        k = Math.min(1, left / d),
        x = mix(c[i][0], c[i + 1][0], k),
        y = mix(c[i][1], c[i + 1][1], k);
      seg(...c[i], x, y, s, s, w * 0.5, wd);
      seg(...c[i], x, y, s, s, w * 0.07, wd * 4);
      left -= d;
    }
    if (g === 1)
      for (let i = 0; i < 4; i++) {
        // an arrow on each side shows which way round to read the steps
        const [ax, ay] = c[i],
          [bx, by] = c[i + 1],
          [dx, dy] = norm(bx - ax, by - ay),
          mx = (ax + bx) / 2 + dx * 6,
          my = (ay + by) / 2 + dy * 6,
          z = small ? 9 : 12;
        for (const q of [-1, 1])
          seg(mx - dx * z - dy * z * q, my - dy * z + dx * z * q, mx, my, s, s, w * 1.3, wd * 0.8);
      }
    let now = -1;
    if (!calm && g === 1) {
      // one pulse keeps going round; the step it has reached is highlighted
      const h = ((t0.loop - RUN) / LAP) * len;
      for (let i = 0; i < 16; i++) {
        const k = Math.min(1, (i + 1) / 5) * (1 - i / 16),
          p = onLoop(h - i * 9),
          q = onLoop(h - i * 9 - 9);
        seg(...p, ...q, s, s, w * 1.5 * k, wd * 1.2);
        seg(...p, ...q, s, s, w * 0.22 * k, wd * 5);
      }
      const m = (h + 30) % len;
      now = m < a ? 2 : m < a + b ? 3 : m < 2 * a + b ? 0 : 1;
    }
    if (now !== step) {
      step = now;
      stepEls.forEach((e, i) => e.classList.toggle('dim', now >= 0 && i !== now));
    }
  }
  /* the permissions picture: lines spread, go down through the layers, and the ones let through meet again */
  function drawGate() {
    const { g, out, y1, y2, lines, s, w, k } = gate;
    if (w < 0.01) return;
    const t = grow(k) * 3,
      wd = small ? 1.8 : 2.4;
    const L = (ax, ay, bx, by, q) => {
      q = clamp(q, 0, 1);
      if (q <= 0) return;
      const x = mix(ax, bx, q),
        y = mix(ay, by, q);
      seg(ax, ay, x, y, s, s, w * 0.8, wd);
      seg(ax, ay, x, y, s, s, w * 0.09, wd * 4);
    };
    for (const l of lines) {
      L(...g, l.x, y1, t);
      const e = l.y || y2,
        q = ((t - 1) * (y2 - y1)) / (e - y1);
      L(l.x, y1, l.x, e, q);
      if (l.y) l.part.lit = q >= 1 ? w : 0;
      else L(l.x, y2, ...out, t - 2);
    }
  }
  function retrace() {
    cnt = 0;
    if (loop) loop.w = 0;
    gate.w = 0;
    parts.forEach((p) => (p.lit = 0));
    for (const k in fans) fans[k].w = 0;
    for (const p of pics) p.w = 0;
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
    for (const p of pics) if (p.w > 0.01) draw(p, grow(p.k));
    for (const k in fans) {
      const f = fans[k],
        { g, out } = f,
        m0 = f.n > 20 ? (small ? 0.3 : 0.42) : 1.3;
      for (const c of f.cells) {
        if (c.dark || c.rank > grow(k) || f.w < 0.01) continue;
        const w = f.w * m0,
          l = Math.hypot(c.x - g[0], c.y - g[1]);
        c.part.lit = f.w * 1.4;
        for (const [wd, m] of [
          [f.n > 20 ? 1.3 : 2.4, 1],
          [f.n > 20 ? 6 : 10, 0.12],
        ]) {
          seg(g[0], g[1], c.x, c.y, f.s, f.s + l, w * m, wd);
          seg(c.x, c.y, out[0], out[1], f.s + l, f.s + l * 2, w * m, wd);
        }
      }
    }
    drawGate();
    base = cnt;
    drawLoop();
    dirty = false;
  }

  /* ---------- each stop plays when it comes into view ---------- */
  const RUN = 2.4,
    grow = (k) => (calm ? 1 : Math.min(1, (t0[k] ?? 0) / RUN)),
    playing = new Set();
  if (!calm) {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          const k = e.target.dataset.s;
          if (e.isIntersecting && e.intersectionRatio > 0.35 && !t0[k]) {
            t0[k] = 0.001;
            playing.add(k);
          } else if (!e.isIntersecting && t0[k]) {
            t0[k] = 0;
            playing.delete(k);
            dirty = true;
          }
        }),
      { threshold: [0, 0.4] },
    );
    $$('.stop .stage,.loop').forEach((e) => io.observe(e));
  }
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
      `layout(location=0) in vec2 q;layout(location=1) in vec4 ab;layout(location=2) in vec4 sw;layout(location=3) in float k;uniform vec2 vp;uniform float sy;out vec4 v;out vec2 pg;flat out float kk;flat out vec2 cc;
void main(){cc=(ab.xy+ab.zw)*.5;vec2 a=ab.xy,b=ab.zw,d=b-a;float l=max(length(d),.001);d/=l;vec2 n=vec2(-d.y,d.x);float e=sw.w*2.2+1.;float t=q.x*.5+.5;vec2 p=a+d*(l*t)+n*q.y*e;pg=p;v=vec4(q.y*e,mix(sw.x,sw.y,t),sw.z,sw.w);kk=k;if(k>0.){p=cc+q*(k+e);pg=p;v.x=0.;}p.y-=sy;gl_Position=vec4(p/vp*2.-1.,0,1);gl_Position.y*=-1.;}`,
    V2 +
      NOI +
      `in vec4 v;in vec2 pg;flat in float kk;flat in vec2 cc;uniform float front,t;uniform vec4 pul;uniform float ht;out vec4 o;
void main(){float x=kk>0.?length(pg-cc)-kk:v.x,g=exp(-x*x/(v.w*v.w)*1.4);float a=v.z*g;a*=smoothstep(front,front-90.,v.y);float d=v.y-pul.x;a*=1.+pul.y*exp(-d*d/26000.);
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
    time = 40,
    act = 0,
    moving = true;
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
    if (scrollY !== ls || dirty || moving || playing.size || t0.loop) act = now;
    else if (now - act > 1500 && now - last < 48) return; // nothing is happening, so draw 20 times a second
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const sy = scrollY;
    if (calm && !dirty && sy === ls) return;
    ls = sy;
    if (!calm) time += dt;
    for (const k of playing) {
      t0[k] += dt;
      dirty = true;
      if (t0[k] > RUN) playing.delete(k);
    }
    if (loop && t0.loop && !playing.has('loop')) {
      t0.loop += dt;
      if (!dirty) drawLoop();
    }
    if (dirty) retrace();
    if (!calm) {
      const goal = sAt(sy + H * 1.25) + 700,
        base = sAt(sy - H * 0.6);
      front = Math.max(front, base);
      moving = goal > front + 1;
      if (moving) front += Math.min((goal - front) * dt * 3.4 + 260 * dt, 5200 * dt);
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
      arr.set([p.x, p.y, p.hx, p.hy, p.rot, p.type, p.lit, 0], i * 8);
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
      cur && (a.dataset.id || a.hash.slice(1)) === cur
        ? a.setAttribute('aria-current', 'true')
        : a.removeAttribute('aria-current'),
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
