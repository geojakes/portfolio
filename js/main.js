// georgejacob.ca: plays one tape, or part of the site, at a time.
// The first part is chosen by the inline script in <head>, before anything is drawn.
(function () {
  'use strict';

  const root = document.documentElement;
  const main = document.querySelector('main');
  const tapes = Array.from(document.querySelectorAll('.tape'));
  const counter = document.getElementById('counter');
  const names = tapes.map((tape) => tape.hash.slice(1));

  const partInUrl = () => {
    const name = location.hash.slice(1);
    if (names.includes(name)) return name;
    // #contact is on every part, so stay where we are
    return name ? root.dataset.part : 'work';
  };

  function show(name) {
    const changed = name !== root.dataset.part;
    root.dataset.part = name;
    tapes.forEach((tape) => {
      if (tape.hash === '#' + name) tape.setAttribute('aria-current', 'true');
      else tape.removeAttribute('aria-current');
    });
    if (changed) {
      main.classList.remove('loading');
      main.getBoundingClientRect(); // restart the animation
      main.classList.add('loading');
    }
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const name = link.hash.slice(1);
    if (!names.includes(name)) return;

    event.preventDefault();
    if (name !== root.dataset.part) history.pushState(null, '', link.hash);
    show(name);
    window.scrollTo(0, 0);
    if (!link.classList.contains('tape')) {
      document.getElementById(name).focus({ preventScroll: true });
    }
  });

  // Back and forward change the part and leave the scroll position alone
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => show(partInUrl()));

  // Tape counter
  const pad = (n) => String(n).padStart(2, '0');
  function count() {
    const s = Math.max(0, Math.round(window.scrollY / 3));
    counter.textContent = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  }
  window.addEventListener('scroll', count, { passive: true });

  show(root.dataset.part);
  count();
  // A shared link such as /#movies should open at the top, not at the section
  if (names.includes(location.hash.slice(1))) requestAnimationFrame(() => window.scrollTo(0, 0));
})();
