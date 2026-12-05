/* Roomies landing: the nav, the hero's copy button and its rail. No dependencies.
   - a dark block slides under the link you point at, and rests on the link of the section in view;
   - the bar turns solid once the page moves;
   - under 900px the links move into a full-screen sheet behind the menu button.
   The hero has no loop: its rail flies once (about 4s) on load, on hover and on coming back into view. */

const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (motion) document.documentElement.classList.add('rm-motion');

/* ---------------------------------------------------------------- the clone box: copy the command */
document.querySelectorAll('[data-copy]').forEach(btn => {
  const label = btn.getAttribute('aria-label');
  let timer = 0;
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(btn.dataset.copy); } catch { return; }
    btn.setAttribute('data-done', ''); btn.setAttribute('aria-label', 'Copied');
    clearTimeout(timer);
    timer = setTimeout(() => { btn.removeAttribute('data-done'); btn.setAttribute('aria-label', label); }, 1600);
  });
});

/* ---------------------------------------------------------------- the rail: the app's sidebar rail (RailToc), ported
   Same geometry as src/components/ui/rare/rail-toc.tsx: the rail at x 5, nested rows 18px in, straight runs with a
   diagonal jog (30% of the row gap at each end) where the depth changes; stops cut out of the rail (r 4), the plane
   cut out of rail and stops; the plane is centred on the rail and turns with it. Same springs: travel stiffness 140,
   damping 26, mass .6; turn stiffness 260, damping 30. It flies top to bottom once, resting 180ms on each stop
   (about 4s, under the 5s after which moving content needs a pause control): on load, on hover, and each time the
   hero comes back into view. The line behind it turns solid and each stop fills as the plane passes it. */
const rail = document.querySelector('[data-rm-rail]');
if (rail) {
  const NS = 'http://www.w3.org/2000/svg';
  const RAIL_X = 5, INDENT = 18, HOLE = 4, HOLD = 180;
  const list = rail.querySelector('.rm-rail__list');
  const rows = [...list.children];
  const el = (tag, attrs = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
  const svg = el('svg', { class: 'rm-rail__svg', 'aria-hidden': 'true' });
  const defs = el('defs', {}, svg);
  const fade = el('linearGradient', { id: 'rm-rail-fade', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el('stop', { offset: 0, 'stop-color': 'black' }, fade); el('stop', { offset: 1, 'stop-color': 'white' }, fade);
  const railMask = el('mask', { id: 'rm-rail-mask', maskUnits: 'userSpaceOnUse' }, defs);
  const railRect = el('rect', { fill: 'url(#rm-rail-fade)' }, railMask);
  const railHoles = el('g', {}, railMask);
  const railPlaneHole = el('circle', { r: HOLE, fill: 'black' }, railMask);
  const dotMask = el('mask', { id: 'rm-rail-dots', maskUnits: 'userSpaceOnUse' }, defs);
  const dotRect = el('rect', { fill: 'white' }, dotMask);
  const dotPlaneHole = el('circle', { r: HOLE, fill: 'black' }, dotMask);
  const lines = el('g', { mask: 'url(#rm-rail-mask)' }, svg);
  const dash = el('path', { class: 'rm-rail__dash' }, lines);
  const done = el('path', { class: 'rm-rail__done' }, lines);
  const dotsG = el('g', { mask: 'url(#rm-rail-dots)' }, svg);
  const plane = document.createElement('div');
  plane.className = 'rm-rail__plane'; plane.setAttribute('aria-hidden', 'true');
  plane.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2 20.5 21 12 17.5 3.5 21z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  list.prepend(svg); list.appendChild(plane);

  let geo = null, dots = [];
  const measure = () => {
    const nodes = rows.map(r => ({ x: RAIL_X + (r.dataset.depth ? +r.dataset.depth : 0) * INDENT, y: r.offsetTop + r.offsetHeight / 2 }));
    // the rail's own path: down from the top to the first stop, straight runs, a diagonal jog where the depth changes
    const pts = [{ x: nodes[0].x, y: 0 }, nodes[0]];
    for (let i = 1; i < nodes.length; i++) {
      const from = nodes[i - 1], to = nodes[i];
      if (from.x !== to.x) { const bend = (to.y - from.y) * 0.3; pts.push({ x: from.x, y: from.y + bend }, { x: to.x, y: to.y - bend }); }
      pts.push(to);
    }
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
    const w = Math.max(...nodes.map(n => n.x)) + RAIL_X + 4, ht = list.offsetHeight;
    svg.setAttribute('width', w); svg.setAttribute('height', ht);
    for (const r of [railRect, dotRect]) { r.setAttribute('x', -8); r.setAttribute('y', -8); r.setAttribute('width', w + 16); r.setAttribute('height', ht + 16); }
    for (const m of [railMask, dotMask]) { m.setAttribute('x', -8); m.setAttribute('y', -8); m.setAttribute('width', w + 16); m.setAttribute('height', ht + 16); }
    fade.setAttribute('y2', nodes[0].y - 4);
    dash.setAttribute('d', d); done.setAttribute('d', d);
    railHoles.replaceChildren(...nodes.map(n => el('circle', { cx: n.x, cy: n.y, r: HOLE, fill: 'black' })));
    dots = nodes.map(n => el('circle', { class: 'rm-rail__dot', cx: n.x, cy: n.y, r: 3.25 }));
    dotsG.replaceChildren(...dots);
    const total = dash.getTotalLength();
    done.style.strokeDasharray = `${total} ${total}`;
    // the rail only runs downward, so each stop's length is found by its y
    const lengthAtY = y => { let lo = 0, hi = total; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (dash.getPointAtLength(mid).y < y) lo = mid; else hi = mid; } return hi; };
    geo = { total, stops: nodes.map(n => lengthAtY(n.y)) };
  };

  // the plane's state: where it is on the rail, and which way it faces (both on springs, as in the sidebar)
  let pos = 0, vel = 0, target = 0, queue = [], restUntil = 0;
  let head = 180, headVel = 0, headTarget = 180;
  let raf = 0, last = 0, running = false;
  const aimAt = l => {
    const at = dash.getPointAtLength(l);
    const behind = dash.getPointAtLength(Math.max(0, l - 1)), ahead = dash.getPointAtLength(Math.min(geo.total, l + 1));
    const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180 / Math.PI + 90;
    headTarget = angle + 360 * Math.round((head - angle) / 360);
    return at;
  };
  const draw = (at, l) => {
    plane.style.transform = `translate(${at.x}px, ${at.y}px) rotate(${head}deg)`;
    for (const hole of [railPlaneHole, dotPlaneHole]) { hole.setAttribute('cx', at.x); hole.setAttribute('cy', at.y); }
    done.style.strokeDashoffset = geo.total - l;
    const reached = geo.stops.filter(s => s <= l + .5).length;
    dots.forEach((dot, i) => dot.classList.toggle('is-covered', i < reached));
    rows.forEach((r, i) => r.classList.toggle('is-on', i === reached - 1));
    rail.dataset.step = reached;
  };
  const settle = l => { pos = target = l; vel = 0; const at = aimAt(l); head = headTarget; headVel = 0; draw(at, l); };
  const tick = now => {
    const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
    vel += ((-140 * (pos - target) - 26 * vel) / 0.6) * dt; pos += vel * dt;
    if (Math.abs(pos - target) < 1.5 && Math.abs(vel) < 18) {
      pos = target; vel = 0;
      if (!restUntil) restUntil = now + HOLD;
      else if (now >= restUntil && queue.length) { target = queue.shift(); restUntil = 0; }
    }
    const at = aimAt(pos);
    headVel += (-260 * (head - headTarget) - 30 * headVel) * dt; head += headVel * dt;
    draw(at, pos);
    if (queue.length || pos !== target || Math.abs(head - headTarget) > .5 || Math.abs(headVel) > .5) raf = requestAnimationFrame(tick);
    else running = false;
  };
  let wait = 0;
  const fly = (delay = 0) => {
    if (!geo) return;
    cancelAnimationFrame(raf); clearTimeout(wait);
    settle(0); running = true;
    queue = geo.stops.slice(); target = queue.shift(); restUntil = 0;
    wait = setTimeout(() => { last = performance.now(); raf = requestAnimationFrame(tick); }, delay);
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const rest = () => { cancelAnimationFrame(raf); clearTimeout(wait); running = false; settle(geo.stops[geo.stops.length - 1]); };

  rail.dataset.live = '';
  measure();
  if (still.matches) rest(); else fly(350);
  if (document.fonts) document.fonts.ready.then(() => { measure(); if (!running) rest(); });
  if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); if (!running) rest(); }).observe(list);
  rail.addEventListener('pointerenter', () => { if (!running && !still.matches) fly(); });
  const hero = rail.closest('.hero');
  let away = false;
  if (hero && 'IntersectionObserver' in window) new IntersectionObserver(([en]) => {
    if (!en.isIntersecting) away = true;
    else if (away && en.intersectionRatio > .5 && !still.matches) { away = false; fly(200); }
  }, { threshold: [0, .55] }).observe(hero);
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

  // solid once the page moves
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      nav.toggleAttribute('data-scrolled', scrollY > 24);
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
