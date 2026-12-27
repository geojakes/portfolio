// georgejacob.ca: plays one tape, or part of the site, at a time.
// The first part is chosen by the inline script in <head>, before anything is drawn.
(function () {
  'use strict';

  const root = document.documentElement;
  const player = document.getElementById('player');
  const slot = document.getElementById('slot');
  const counter = document.getElementById('counter');
  const reels = ['reel-left', 'reel-right'].map((id) => document.getElementById(id));
  const tapes = Array.from(document.querySelectorAll('.tape'));
  const menus = [...tapes, ...document.querySelectorAll('.mini a[href^="#"]')];
  const mini = document.getElementById('mini');
  const names = tapes.map((tape) => tape.hash.slice(1));
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = window.matchMedia('(max-width: 860px)');
  const OUT = 'cubic-bezier(.16,1,.3,1)';
  const MOVE = 'cubic-bezier(.65,0,.35,1)';

  const partInUrl = () => {
    const name = location.hash.slice(1);
    if (names.includes(name)) return name;
    // #contact is on every part, so stay where we are
    return name ? root.dataset.part : 'work';
  };

  // --- Tapes ---

  const HOME = { transform: 'none', filter: 'brightness(1)' };

  // Where the tape sits inside the player: slightly smaller and in shadow
  function inSlot(tape) {
    const from = tape.getBoundingClientRect();
    const to = slot.getBoundingClientRect();
    const x = to.left + to.width / 2 - from.left - from.width / 2;
    const y = to.top + to.height / 2 - from.top - from.height / 2;
    return {
      front: { transform: `translate(${x}px, ${y}px)`, filter: 'brightness(1)' },
      back: { transform: `translate(${x}px, ${y}px) scale(${to.width / from.width})`, filter: 'brightness(0.85)' },
    };
  }

  // Runs an animation from wherever the tape is now, so a second click never jumps
  function move(tape, frames, options, className, done) {
    const shell = tape.firstElementChild;
    const running = shell.getAnimations().find((a) => a.id === 'travel');
    if (running) {
      const { transform, filter } = getComputedStyle(shell);
      frames = [{ transform, filter, easing: MOVE }, frames[frames.length - 1]];
      running.cancel();
    }
    tape.classList.remove('is-loaded', 'is-moving', 'is-leaving');
    tape.classList.add(className);
    const animation = shell.animate(frames, { fill: 'both', ...options });
    animation.id = 'travel';
    animation.onfinish = () => {
      tape.classList.remove(className);
      done();
      animation.cancel();
    };
  }

  // The slot shows a copy of the tape that is playing
  function fillSlot(tape) {
    slot.dataset.tape = tape.hash.slice(1);
    slot.replaceChildren(tape.firstElementChild.cloneNode(true));
  }

  function load(tape, before) {
    const { front, back } = inSlot(tape);
    move(tape, [
      { ...HOME, easing: OUT },
      { transform: 'translateX(34px)', filter: 'brightness(1)', offset: 0.24 },
      // Waits here while the last tape gets out of the way
      { transform: 'translateX(34px)', filter: 'brightness(1)', offset: before ? 0.4 : 0.24, easing: MOVE },
      { ...front, offset: 0.84, easing: MOVE },
      back,
    ], { duration: before ? 950 : 780 }, 'is-moving', () => {
      tape.classList.add('is-loaded');
      fillSlot(tape);
      player.classList.remove('is-open');
      player.classList.add('is-playing');
    });
  }

  function eject(tape) {
    const { front, back } = inSlot(tape);
    slot.replaceChildren();
    move(tape, [
      { ...back, easing: OUT },
      { ...front, offset: 0.25, easing: MOVE },
      HOME,
    ], { duration: 460 }, 'is-leaving', () => {});
  }

  // Puts every tape where it belongs, with no animation
  function settle() {
    tapes.forEach((tape) => {
      const current = tape.hash === '#' + root.dataset.part;
      tape.firstElementChild.getAnimations().forEach((a) => a.id === 'travel' && a.cancel());
      tape.classList.remove('is-moving', 'is-leaving');
      tape.classList.toggle('is-loaded', current && !narrow.matches);
      if (current) fillSlot(tape);
    });
    player.classList.remove('is-open');
    player.classList.add('is-playing');
  }

  function play(name, before, animate) {
    if (!animate || still.matches || narrow.matches) {
      settle();
      return;
    }
    player.classList.remove('is-playing');
    player.classList.add('is-open');
    tapes.forEach((tape) => {
      const part = tape.hash.slice(1);
      if (part === name) load(tape, before);
      else if (part === before) eject(tape);
    });
  }

  // --- Parts ---

  function show(name, animate) {
    const before = root.dataset.part;
    const changed = name !== before;
    root.dataset.part = name;
    menus.forEach((tape) => {
      if (tape.hash === '#' + name) tape.setAttribute('aria-current', 'true');
      else tape.removeAttribute('aria-current');
    });
    const section = document.getElementById(name);
    section.classList.remove('entering');
    if (changed) {
      section.getBoundingClientRect();
      section.classList.add('entering');
    }
    if (changed || !animate) play(name, before, animate);
    count();
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const name = link.hash.slice(1);
    if (!names.includes(name)) return;

    event.preventDefault();
    if (name !== root.dataset.part) history.pushState(null, '', link.hash);
    window.scrollTo(0, 0);
    show(name, true);
    if (!link.classList.contains('tape')) {
      document.getElementById(name).focus({ preventScroll: true });
    }
  });

  // Back and forward land on the finished state
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => show(partInUrl(), false));
  narrow.addEventListener('change', settle);

  // --- Counter and reels ---

  const pad = (n) => String(n).padStart(2, '0');
  function count() {
    const y = Math.max(0, window.scrollY);
    const s = Math.round(y / 3);
    counter.textContent = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;

    const done = Math.min(y / Math.max(1, root.scrollHeight - window.innerHeight), 1);
    reels.forEach((reel, i) => {
      const full = i ? done : 1 - done;
      // Tape area is shared between the reels, so the radius follows its square root
      const radius = Math.sqrt(64 + 225 * full);
      reel.querySelector('.pack').setAttribute('r', radius.toFixed(2));
      if (!still.matches) reel.querySelector('.hub').setAttribute('transform', `rotate(${(y * 9 / radius).toFixed(1)})`);
    });
  }
  let queued = false;
  window.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; count(); });
    mini.classList.toggle('is-on', window.scrollY > player.offsetTop);
  }, { passive: true });

  // Rules draw in as rows arrive
  const seen = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-seen');
      seen.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -6% 0px' });
  document.querySelectorAll('.rows li, .picks li').forEach((row) => seen.observe(row));

  // --- Start ---

  const direct = names.includes(location.hash.slice(1));
  let visited = false;
  try {
    visited = sessionStorage.getItem('visited') === '1';
    sessionStorage.setItem('visited', '1');
  } catch (err) { /* storage blocked */ }

  show(root.dataset.part, false);
  if (!direct && !visited && !still.matches && !narrow.matches) {
    slot.replaceChildren();
    play('work', null, true);
  }
  // A shared link such as /#reading should open at the top, not at the section
  if (direct) requestAnimationFrame(() => window.scrollTo(0, 0));
})();
