// georgejacob.ca: opens one part of the site at a time.
// The first part is chosen by the inline script in <head>, before anything is drawn.
(function () {
  'use strict';

  const root = document.documentElement;
  const sentence = document.getElementById('sentence');
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const sections = Array.from(document.querySelectorAll('main > section'));
  const names = sections.map((section) => section.id);

  const partInUrl = () => {
    const name = location.hash.slice(1);
    if (names.includes(name)) return name;
    // #contact is on every part, so stay where we are
    return name ? root.dataset.part : 'work';
  };

  function show(name) {
    root.dataset.part = name;
    sentence.querySelectorAll('a').forEach((link) => {
      if (link.hash === '#' + name) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    themeColor.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }

  // Links to a part switch to it without jumping past the sentence
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const name = link.hash.slice(1);
    if (!names.includes(name)) return;

    event.preventDefault();
    if (name !== root.dataset.part) history.pushState(null, '', link.hash);
    show(name);
    if (!sentence.contains(link)) {
      window.scrollTo(0, 0);
      document.getElementById(name).focus({ preventScroll: true });
    }
  });

  // Back and forward change the part and leave the scroll position alone
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => show(partInUrl()));

  show(partInUrl());
  // A shared link such as /#movies should open at the top, not at the section
  if (names.includes(location.hash.slice(1))) requestAnimationFrame(() => window.scrollTo(0, 0));
})();
