/* Roomies landing: the nav, and the hero window's fit. No dependencies.
   - a dark block slides under the link you point at, and rests on the link of the section in view;
   - the bar turns solid once the page moves, with a hairline showing how far down you are;
   - under 900px the links move into a full-screen sheet behind the menu button.
   The hero's one loop (the house approving a chore) runs through the kit's layout.js (data-ly-steps). */

const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (motion) document.documentElement.classList.add('rm-motion');

/* ---------------------------------------------------------------- the hero window: whole rows only
   The house page shows as many chores as its window holds; a row that would not fit is hidden, never cut
   (without script, the list's column wrap moves it out of view instead). */
const list = document.querySelector('.rmh__list');
if (list) {
  const rows = [...list.children];
  const fit = () => {
    rows.forEach(r => { r.hidden = false; });
    const room = list.clientHeight;
    let used = parseFloat(getComputedStyle(list).paddingTop) || 0;
    rows.forEach((r, i) => { used += r.offsetHeight; if (i > 0 && used > room + 1) r.hidden = true; });
  };
  fit();
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(list);
  if (document.fonts) document.fonts.ready.then(fit);
}

const nav = document.querySelector('[data-rm-nav]');
if (nav) {
  const links = nav.querySelector('.rm-nav__links');
  const items = links ? [...links.querySelectorAll('a')] : [];
  const pill = links && links.querySelector('.rm-nav__pill');
  let here = null, hover = null;
  const place = a => {
    items.forEach(x => x.classList.toggle('is-lit', x === a));
    if (!links || !pill) return;
    if (!a) { links.removeAttribute('data-on'); return; }
    pill.style.setProperty('--px', `${a.offsetLeft}px`);
    pill.style.setProperty('--pw', `${a.offsetWidth}px`);
    links.setAttribute('data-on', '');
  };
  items.forEach(a => {
    a.addEventListener('pointerenter', () => { hover = a; place(a); });
    a.addEventListener('focus', () => { hover = a; place(a); });
    a.addEventListener('blur', () => { hover = null; place(here); });
  });
  links && links.addEventListener('pointerleave', () => { hover = null; place(here); });

  // the section in view keeps the block when nothing is hovered
  const sections = items.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  const spy = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) here = items.find(a => a.getAttribute('href') === `#${en.target.id}`) || null; });
    if (!sections.some(s => { const r = s.getBoundingClientRect(); return r.top < innerHeight * .5 && r.bottom > innerHeight * .5; })) here = null;
    items.forEach(a => a.classList.toggle('is-here', a === here));
    if (!hover) place(here);
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach(s => spy.observe(s));

  // solid once the page moves; the hairline shows how far down the page you are
  const bar = nav.querySelector('.rm-nav__progress');
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
      nav.toggleAttribute('data-scrolled', y > 24);
      if (bar) bar.style.setProperty('--rm-progress', max > 0 ? (y / max).toFixed(4) : 0);
      if (here === null && !hover) place(null);
    });
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  addEventListener('resize', () => place(hover || here));

  // the phone menu
  const burger = nav.querySelector('.rm-nav__burger');
  const sheet = nav.querySelector('.rm-sheet');
  const setOpen = open => {
    nav.toggleAttribute('data-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    sheet.toggleAttribute('inert', !open);
    document.documentElement.style.overflow = open ? 'hidden' : '';
  };
  if (burger && sheet) {
    setOpen(false);
    burger.addEventListener('click', () => setOpen(!nav.hasAttribute('data-open')));
    sheet.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && nav.hasAttribute('data-open')) { setOpen(false); burger.focus(); } });
    matchMedia('(min-width: 900px)').addEventListener('change', e => { if (e.matches) setOpen(false); });
  }
}
