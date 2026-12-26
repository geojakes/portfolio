// georgejacob.ca: bus horn, route bus and the bus game
(function () {
  'use strict';

  // --- Horn ---
  const bus = document.getElementById('bus');
  let audio;

  function playHorn() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = audio || new Ctx();
    audio.resume();
    // A short run of two-note chords, like a musical air horn
    [[392, 494], [523, 659], [392, 494], [587, 740]].forEach((chord, i) => {
      const at = audio.currentTime + i * 0.16;
      const length = i === 3 ? 0.42 : 0.13;
      chord.forEach((freq) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(0.05, at + 0.02);
        gain.gain.setValueAtTime(0.05, at + length - 0.03);
        gain.gain.linearRampToValueAtTime(0, at + length);
        osc.connect(gain).connect(audio.destination);
        osc.start(at);
        osc.stop(at + length);
      });
    });
  }

  function honk() {
    bus.classList.remove('honk');
    bus.getBoundingClientRect(); // restart the animation
    bus.classList.add('honk');
    playHorn();
  }

  if (bus) {
    bus.addEventListener('click', honk);
    bus.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        honk();
      }
    });
  }

  // --- Bus that follows you down the route ---
  const stops = document.getElementById('stops');
  const stopsBus = document.getElementById('stops-bus');

  if (stops && stopsBus) {
    let queued = false;
    const moveBus = () => {
      queued = false;
      const box = stops.getBoundingClientRect();
      const travel = box.height - stopsBus.getBoundingClientRect().height;
      const y = Math.min(Math.max(window.innerHeight * 0.45 - box.top, 0), travel);
      stopsBus.style.transform = `translateY(${y}px)`;
    };
    const queueMove = () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(moveBus);
      }
    };
    window.addEventListener('scroll', queueMove, { passive: true });
    window.addEventListener('resize', queueMove);
    moveBus();
  }

  // --- Bus game ---
  const canvas = document.getElementById('game');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const startButton = document.getElementById('game-start');
  const scoreText = document.getElementById('game-score');
  const H = 320;
  const GROUND = 262;
  const BUS = { x: 70, w: 104, h: 54 };
  const SNOW_AT = 500; // metres until Kerala gives way to Waterloo
  const BEST_KEY = 'bus-best';
  let W = 960;
  let frame = 0;
  let last = 0;
  let state;

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch (err) { /* storage blocked */ }

  function reset(mode) {
    state = { mode, metres: 0, y: 0, vy: 0, speed: 330, nextIn: 1.3, things: [] };
  }

  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c) => `rgb(${c.join(',')})`;

  function shape(fill, draw) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    draw();
    ctx.fill();
  }

  function drawPalm(x) {
    shape('#7a4a2b', () => { ctx.moveTo(x - 5, GROUND); ctx.quadraticCurveTo(x, GROUND - 70, x + 14, GROUND - 124); ctx.lineTo(x + 20, GROUND - 122); ctx.quadraticCurveTo(x + 8, GROUND - 70, x + 7, GROUND); });
    [[-58, 8], [-44, 42], [-30, -28], [60, 8], [48, 44], [34, -28]].forEach(([dx, dy]) => {
      const cx = x + 17;
      const cy = GROUND - 124;
      shape('#12633f', () => { ctx.moveTo(cx, cy - 3); ctx.quadraticCurveTo(cx + dx * 0.6, cy + dy - 34, cx + dx, cy + dy); ctx.quadraticCurveTo(cx + dx * 0.5, cy + dy - 14, cx, cy + 6); });
    });
  }

  function drawPine(x) {
    [[0, 44], [32, 36], [62, 26]].forEach(([up, half]) => {
      const base = GROUND - 12 - up;
      shape('#1d5a5c', () => { ctx.moveTo(x - half, base); ctx.quadraticCurveTo(x - 8, base - 18, x, base - 58); ctx.quadraticCurveTo(x + 8, base - 18, x + half, base); });
      shape('#ffffff', () => { ctx.moveTo(x - half * 0.5, base - 21); ctx.quadraticCurveTo(x - 5, base - 30, x, base - 58); ctx.quadraticCurveTo(x + 5, base - 32, x + half * 0.4, base - 24); ctx.quadraticCurveTo(x, base - 14, x - half * 0.5, base - 21); });
    });
    ctx.fillStyle = '#5a3a2a';
    ctx.fillRect(x - 4, GROUND - 12, 8, 12);
  }

  function drawCoconut(x) {
    shape('#5a331b', () => ctx.arc(x + 17, GROUND - 16, 17, 0, 7));
    shape('#8a5630', () => ctx.arc(x + 13, GROUND - 21, 9, 0, 7));
    shape('#2c170b', () => { ctx.arc(x + 21, GROUND - 20, 2.5, 0, 7); ctx.arc(x + 27, GROUND - 15, 2.5, 0, 7); ctx.arc(x + 20, GROUND - 11, 2.5, 0, 7); });
  }

  // A Canada goose, walking at you
  function drawGoose(x) {
    ctx.strokeStyle = '#17213d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 24, GROUND - 12); ctx.lineTo(x + 22, GROUND); ctx.moveTo(x + 33, GROUND - 12); ctx.lineTo(x + 35, GROUND);
    ctx.stroke();
    shape('#8b6b4e', () => { ctx.moveTo(x + 10, GROUND - 22); ctx.quadraticCurveTo(x + 24, GROUND - 40, x + 54, GROUND - 28); ctx.quadraticCurveTo(x + 40, GROUND - 6, x + 22, GROUND - 9); ctx.quadraticCurveTo(x + 12, GROUND - 12, x + 10, GROUND - 22); });
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 15, GROUND - 24); ctx.quadraticCurveTo(x + 6, GROUND - 38, x + 11, GROUND - 51);
    ctx.stroke();
    ctx.lineCap = 'butt';
    shape('#17213d', () => { ctx.arc(x + 10, GROUND - 53, 7, 0, 7); ctx.moveTo(x + 5, GROUND - 56); ctx.lineTo(x - 5, GROUND - 51); ctx.lineTo(x + 5, GROUND - 49); });
    shape('#ffffff', () => ctx.arc(x + 13, GROUND - 50, 3.5, 0, 7));
  }

  function drawBus(y) {
    const { x, w, h } = BUS;
    const top = GROUND - 12 - h - y;
    ctx.fillStyle = 'rgba(12,18,40,.45)';
    ctx.fillRect(x + 6, GROUND + 6, w - 12 - Math.min(y * 0.3, 40), 5);
    shape('#cf2430', () => { ctx.moveTo(x, top + 8); ctx.quadraticCurveTo(x, top, x + 8, top); ctx.lineTo(x + w - 12, top); ctx.quadraticCurveTo(x + w - 5, top + 2, x + w, top + 28); ctx.lineTo(x + w, top + h); ctx.lineTo(x, top + h); });
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 5, top, w - 18, 4);
    ctx.fillStyle = '#ffc423'; ctx.fillRect(x, top + 30, w, 9);
    ctx.fillStyle = '#17213d';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 6 + i * 18, top + 9, 14, 16);
    ctx.fillStyle = '#bfe8f6'; ctx.fillRect(x + 80, top + 9, 15, 18);
    [x + 22, x + w - 22].forEach((cx) => {
      shape('#17213d', () => ctx.arc(cx, top + h, 12, 0, 7));
      shape('#ffc423', () => ctx.arc(cx, top + h, 5, 0, 7));
    });
  }

  function label(big, small) {
    ctx.fillStyle = '#17213d';
    ctx.textAlign = 'center';
    ctx.font = "800 38px 'Baloo Chettan 2', sans-serif";
    ctx.fillText(big, W / 2, 66);
    ctx.font = "500 20px 'Anek Malayalam', sans-serif";
    ctx.fillText(small, W / 2, 96);
  }

  function draw() {
    const { metres, mode } = state;
    const cold = Math.min(Math.max((metres - SNOW_AT + 120) / 120, 0), 1);
    const px = metres * 24;

    ctx.fillStyle = rgb(mix([255, 216, 115], [169, 221, 242], cold));
    ctx.fillRect(0, 0, W, H);
    shape('#fff3c4', () => ctx.arc(W - 120, 74, 34, 0, 7));
    shape(rgb(mix([95, 181, 138], [238, 248, 252], cold)), () => {
      ctx.moveTo(0, H);
      for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, 196 + Math.sin((x + px * 0.15) / 120) * 20);
      ctx.lineTo(W, H);
    });

    // Trees sit at fixed places in the world, so each keeps its kind as it passes
    const gap = 230;
    const scroll = px * 0.5;
    for (let i = Math.floor(scroll / gap) - 1; i * gap - scroll < W + 80; i++) {
      const x = i * gap - scroll + (i % 3) * 34;
      const passesAt = (i * gap - W * 0.6) / 12;
      if (passesAt > SNOW_AT - 60) drawPine(x); else drawPalm(x);
    }

    ctx.fillStyle = '#3a4260';
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#ffffff';
    for (let x = -(px % 90); x < W; x += 90) ctx.fillRect(x, GROUND + 32, 50, 5);

    state.things.forEach((t) => (t.goose ? drawGoose(t.x) : drawCoconut(t.x)));
    drawBus(state.y);

    if (cold > 0) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 34 * cold; i++) {
        const x = (((i * 97 - px * 0.7) % W) + W) % W;
        ctx.fillRect(x, (i * 53 + metres * 9) % GROUND, 4, 4);
      }
    }

    if (mode === 'ready') label('All aboard?', 'Next stop, Waterloo');
    if (mode === 'over') label(state.hitGoose ? 'The goose wins' : 'Bonk. Coconut.', `You drove ${Math.floor(metres)} m. Best ${best} m.`);
    if (mode === 'play' && metres > SNOW_AT && metres < SNOW_AT + 90) label('Welcome to Waterloo', 'Watch out for geese');
  }

  function end(goose) {
    state.mode = 'over';
    state.hitGoose = goose;
    best = Math.max(best, Math.floor(state.metres));
    try { localStorage.setItem(BEST_KEY, best); } catch (err) { /* storage blocked */ }
    startButton.textContent = 'Drive again';
    startButton.disabled = false;
  }

  function step(dt) {
    state.metres += (state.speed * dt) / 24;
    state.speed = Math.min(330 + state.metres * 0.28, 640);
    scoreText.textContent = `${Math.floor(state.metres)} m`;

    if (state.y > 0 || state.vy > 0) {
      state.vy -= 2100 * dt;
      state.y = Math.max(state.y + state.vy * dt, 0);
      if (state.y === 0) state.vy = 0;
    }

    state.nextIn -= dt;
    if (state.nextIn <= 0) {
      const goose = state.metres > SNOW_AT;
      state.things.push({ x: W + 20, goose, w: goose ? 48 : 34, h: goose ? 50 : 31 });
      state.nextIn = 1.05 + Math.random() * 1.1;
    }

    for (const t of state.things) {
      t.x -= state.speed * dt;
      const overlaps = t.x + 7 < BUS.x + BUS.w - 8 && t.x + t.w - 7 > BUS.x + 8;
      if (overlaps && state.y < t.h - 8) {
        end(t.goose);
        break;
      }
    }
    state.things = state.things.filter((t) => t.x > -70);
  }

  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.034);
    last = now;
    step(dt);
    draw();
    frame = state.mode === 'play' ? requestAnimationFrame(loop) : 0;
  }

  function run() {
    if (!frame && state.mode === 'play') {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }

  function start() {
    reset('play');
    startButton.textContent = 'Driving';
    startButton.disabled = true;
    canvas.focus({ preventScroll: true });
    run();
  }

  function press() {
    if (state.mode !== 'play') start();
    else if (state.y === 0) state.vy = 760;
  }

  startButton.addEventListener('click', start);
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    press();
  });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) press();
    }
  });

  // Pause while the game is off screen
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) run();
    else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }).observe(canvas);

  // Phones get a narrower field so that everything stays readable
  function fit() {
    const box = canvas.getBoundingClientRect();
    if (!box.width) return;
    W = Math.round((H * box.width) / box.height);
    const scale = Math.min(window.devicePixelRatio || 1, 2) * (box.width / W);
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    draw();
  }

  reset('ready');
  fit();
  window.addEventListener('resize', fit);
  if (document.fonts) document.fonts.ready.then(fit);
})();
