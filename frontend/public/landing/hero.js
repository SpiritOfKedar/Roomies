/* Roomies landing: the nav, the hero's copy button and rail, and on a phone the turn's stack and the house cards' reel. No dependencies.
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

/* ---------------------------------------------------------------- the turn's steps on a phone: a stack (the user's call)
   Under 640px the pinned moment stands still (its own phone mode). Here each step becomes a card that sticks under
   the bar, each one 12px lower than the one before, so as you scroll the next card slides up over the last and the
   three settle into a stack. A card being covered shrinks a little and dims (--rm-cover, 0 to 1). Phones only,
   never with reduced motion, and never on the live (pinned) moment of a wider screen. */
const turns = document.querySelector('#turns');
if (turns) {
  const phone = matchMedia('(max-width: 639px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const cards = [...turns.querySelectorAll('.mo-pc__step')];
  let on = false, raf = 0;
  const frame = () => {
    raf = 0;
    cards.forEach((card, i) => {
      const next = cards[i + 1];
      let cover = 0;
      if (next) {
        const r = card.getBoundingClientRect(), n = next.getBoundingClientRect();
        cover = Math.min(1, Math.max(0, (r.bottom - n.top) / r.height));
      }
      card.style.setProperty('--rm-cover', cover.toFixed(3));
    });
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const sync = () => {
    const want = phone.matches && !calm.matches && !turns.classList.contains('is-live');
    if (want === on) { if (on) ask(); return; }
    on = want;
    turns.classList.toggle('rm-stack', on);
    if (on) { addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); ask(); }
    else { removeEventListener('scroll', ask); removeEventListener('resize', ask); cards.forEach(c => c.style.removeProperty('--rm-cover')); }
  };
  sync();
  phone.addEventListener('change', sync); calm.addEventListener('change', sync);
}

/* ---------------------------------------------------------------- the house cards: a reel, and a story each (the user's call)
   The four cards ride a reel on every width (stacked on a phone and a tablet, a split from 1024px): the section holds under the bar and the scroll slides them sideways one
   at a time (each rests centred a moment, the one leaving and the one coming shrink a little; no fade, so their words keep their contrast), with four
   dots for where you are. Each card's screen plays its own small story as it slides in (the first as the reel
   comes up), and plays back when you scroll back:
   - bills: the total counts up as the bill is added, then Aditi's and Mei's shares turn from Owes to Paid;
   - swap: the arrow turns, Accept is pressed, and the two chores change hands (the chip turns to Swapped);
   - points: the table counts up from 0;
   - chat: the messages arrive one by one.
   Never with reduced motion: the markup holds the finished state and the usual grid, so no script and reduced
   motion show the cards as they are. */
const house = document.querySelector('#house');
if (house) {
  const phone = matchMedia('(max-width: 639px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = v => Math.min(1, Math.max(0, v));
  const easeOut = t => 1 - (1 - t) ** 3;
  const smooth = t => t * t * (3 - 2 * t);
  const inr = n => `₹${n.toLocaleString('en-IN')}`;
  const flip = el => { el.classList.remove('rm-flip'); void el.offsetWidth; el.classList.add('rm-flip'); };
  const say = (el, text) => { if (el && el.textContent !== text) { el.textContent = text; flip(el); } };
  const chip = (el, text, cls) => { if (el && el.textContent !== text) { el.textContent = text; el.className = cls; flip(el); } };
  const cards = [...house.querySelectorAll('article.card')];
  const stories = [];
  const story = (el, run, reset) => stories.push({ index: cards.indexOf(el.closest('article.card')), run, reset });

  // 1. bills
  const big = house.querySelector('.rm-frag__big');
  if (big) {
    const frag = big.closest('.rm-frag'), total = +big.textContent.replace(/\D/g, '');
    const paid = [...frag.querySelectorAll('.rm-line .rm-chip')].slice(0, 4).filter(c => c.textContent.trim() === 'Paid');
    const was = paid.map(c => c.className);
    story(frag, p => {
      big.textContent = inr(Math.round(total * easeOut(clamp(p / .5)) / 10) * 10);
      paid.forEach((c, i) => p >= .58 + i * .14 ? chip(c, 'Paid', was[i]) : chip(c, 'Owes', 'rm-chip rm-chip--warning'));
    }, () => { big.textContent = inr(total); paid.forEach((c, i) => { c.textContent = 'Paid'; c.className = was[i]; }); });
  }

  // 2. swap
  const swap = house.querySelector('.rm-swap');
  if (swap) {
    const frag = swap.closest('.rm-frag');
    const [a, b] = swap.querySelectorAll(':scope > div');
    const la = a.querySelector('small'), va = a.querySelector('span'), lb = b.querySelector('small'), vb = b.querySelector('span');
    const arrow = swap.querySelector('svg');
    const tag = frag.querySelector('.rm-frag__head .rm-chip');
    const accept = frag.querySelector('.rm-actions .rm-btn:not(.rm-btn--line)');
    const note = frag.querySelector(':scope > .rm-actions + .rm-muted');
    const o = { la: la.textContent, va: va.textContent, lb: lb.textContent, vb: vb.textContent, tag: tag.textContent, tagCls: tag.className, note: note ? note.textContent : '' };
    story(frag, p => {
      arrow.style.transform = `rotate(${Math.round(180 * easeOut(clamp((p - .25) / .35)))}deg)`;
      if (accept) accept.classList.toggle('is-pressed', p >= .48 && p < .6);
      const done = p >= .6;
      say(la, done ? 'Leo does' : o.la); say(va, done ? o.vb : o.va);
      say(lb, done ? 'You do' : o.lb); say(vb, done ? o.va : o.vb);
      chip(tag, done ? 'Swapped' : o.tag, done ? 'rm-chip rm-chip--success' : o.tagCls);
      say(note, done ? 'Swapped. The laundry is yours on Saturday.' : o.note);
    }, () => {
      arrow.style.transform = ''; if (accept) accept.classList.remove('is-pressed');
      la.textContent = o.la; va.textContent = o.va; lb.textContent = o.lb; vb.textContent = o.vb;
      tag.textContent = o.tag; tag.className = o.tagCls; if (note) note.textContent = o.note;
    });
  }

  // 3. points
  const ranks = [...house.querySelectorAll('.rm-rank')];
  if (ranks.length) {
    const nums = ranks.map(r => r.parentElement.querySelector(':scope > b')).filter(Boolean);
    const vals = nums.map(n => +n.textContent);
    story(ranks[0], p => { const k = easeOut(clamp((p - .1) / .55)); nums.forEach((n, i) => { n.textContent = String(Math.round(vals[i] * k / 10) * 10); }); },
      () => nums.forEach((n, i) => { n.textContent = String(vals[i]); }));
  }

  // 4. chat
  const msgs = house.querySelector('.rm-msgs');
  if (msgs) {
    const items = [...msgs.children];
    story(msgs, p => items.forEach((m, i) => m.classList.toggle('is-later', p < .18 + i * .12)), () => items.forEach(m => m.classList.remove('is-later')));
  }

  // the reel: built on a phone, taken apart on a wider screen (every card goes back where it was)
  const head = house.querySelector('.section-head');
  const home = cards.map(c => [c, c.parentNode, c.nextSibling]);
  const headHome = head ? [head.parentNode, head.nextSibling] : null;
  const reel = document.createElement('div');
  reel.className = 'rm-reel';
  reel.innerHTML = '<div class="rm-reel__stage"><div class="rm-reel__track"></div><div class="rm-reel__dots" aria-hidden="true"></div></div>';
  const stage = reel.querySelector('.rm-reel__stage'), track = reel.querySelector('.rm-reel__track'), dotsBox = reel.querySelector('.rm-reel__dots');
  const dots = cards.map(() => dotsBox.appendChild(document.createElement('i')));
  const navH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav')) || 56;
  // the stage holds just under the bar, where it arrives (no blank above it, as at the first and the last card), and
  // the reel is its height plus one step of scroll per card after the first
  let stickTop = 56;
  // a step of scroll per card: about a third of a screen
  let reelStep = 270;
  const gapOf = () => parseFloat(getComputedStyle(track).columnGap) || 16;
  const size = () => {
    const nav = navH(), vh = innerHeight, small = phone.matches;
    stickTop = nav + (small ? 16 : 32);
    // the cards' pictures grow to fill the held screen down to a small margin, so nothing blank shows under the dots
    // (measured: the panel is its --p-h plus a fixed frame, the rest of the stage is the heading, words and dots)
    const panel = cards[0].querySelector('.panel');
    if (panel) {
      house.style.setProperty('--rm-reel-p', '300px');
      const frameH = panel.offsetHeight - 300, rest = stage.offsetHeight - panel.offsetHeight;
      const want = vh - stickTop - rest - frameH - (small ? 16 : 32);
      house.style.setProperty('--rm-reel-p', `${Math.round(Math.min(small ? 560 : 600, Math.max(small ? 190 : 380, want)))}px`);
    }
    const h = stage.offsetHeight;
    if (stickTop + h > vh - 8) stickTop = Math.max(nav, vh - 8 - h);
    stage.style.top = `${stickTop}px`;
    // one step of scroll for every card, the first and the last included, so each holds as long as the others
    reelStep = vh * (small ? .34 : .38);
    reel.style.height = `${h + cards.length * reelStep}px`;
  };

  // one card at a time, atomically: the scroll only picks which card is current (each card has an equal step of
  // scroll, the first and the last included); a change is one eased slide
  // of a set length, the same at any scroll speed, and it always ends on a whole card, never between two
  const EASE = 'cubic-bezier(.65, 0, .35, 1)';
  let current = 0;
  const show = (to, animate = true) => {
    const dur = animate ? 620 + 140 * Math.max(0, Math.abs(to - current) - 1) : 0;
    current = to;
    const w = cards[0].offsetWidth + gapOf();
    track.style.transition = dur ? `transform ${dur}ms ${EASE}` : 'none';
    track.style.transform = `translate3d(${-to * w}px, 0, 0)`;
    cards.forEach((c, j) => { c.style.transition = dur ? `transform ${dur}ms ${EASE}` : 'none'; c.style.transform = j === to ? 'scale(1)' : 'scale(.92)'; });
    dots.forEach((dot, j) => dot.classList.toggle('is-on', j === to));
    play(to, dur * .45);
  };

  // each card's story is a timed run (about 1.5s) that starts as its card lands; a card yet to come shows its story's
  // start, a card already seen keeps its end, and all of them start over once the reel is well off screen above
  const played = new Set(), runs = new Map();
  const play = (i, delay = 0) => {
    const s = stories.find(x => x.index === i);
    if (!s || played.has(i)) return;
    played.add(i);
    const t0 = performance.now() + delay;
    const tick = now => {
      const p = clamp((now - t0) / 1500);
      s.run(p);
      if (p < 1) runs.set(i, requestAnimationFrame(tick)); else runs.delete(i);
    };
    runs.set(i, requestAnimationFrame(tick));
  };
  const rewind = () => {
    runs.forEach(id => cancelAnimationFrame(id)); runs.clear(); played.clear();
    stories.forEach(s => s.run(0));
  };

  // the section's heading rides in the stage too, so it stays in view above the cards while they slide
  const build = () => { head.after(reel); stage.prepend(head); cards.forEach(c => track.appendChild(c)); house.classList.add('rm-reeled'); size(); rewind(); show(0, false); };
  const unbuild = () => {
    [...home].reverse().forEach(([c, parent, next]) => parent.insertBefore(c, next && next.parentNode === parent ? next : null));
    headHome[0].insertBefore(head, headHome[1] && headHome[1].parentNode === headHome[0] ? headHome[1] : null);
    reel.remove(); reel.style.height = ''; stage.style.top = ''; house.classList.remove('rm-reeled');
    track.style.transform = ''; track.style.transition = '';
    cards.forEach(c => { c.style.transform = ''; c.style.transition = ''; c.style.opacity = ''; });
    runs.forEach(id => cancelAnimationFrame(id)); runs.clear(); played.clear(); current = 0;
  };

  let mode = 'off', raf = 0, wasOn = false;
  const frame = () => {
    raf = 0;
    const n = cards.length, vh = innerHeight;
    const sr = stage.getBoundingClientRect(), onScreen = sr.bottom > 0 && sr.top < vh;
    // where the reel is: below 0 before it holds, 0 to n while it holds (one step of scroll per card)
    const raw = (stickTop - reel.getBoundingClientRect().top) / reelStep;
    // card i holds through its own step of scroll (the first from the moment the stage holds, the last until it
    // lets go); it changes only once the scroll is 8% of a step past the boundary, so a scroll resting there never flickers
    const k = Math.max(0, Math.min(n - .001, raw)), t = Math.floor(k);
    let to = current;
    if (t > current && k >= t + .08) to = t;
    else if (t < current && k < current - .08) to = t;
    // arriving by a jump (a link, a reload, a fling past the reel) shows the right card at once; only a change made
    // while the reel is on screen slides
    if (to !== current) show(to, wasOn);
    wasOn = onScreen;
    // the first card's story plays as the reel comes up the screen
    const top = sr.top;
    if (top < vh * .7) play(current);
    // well off screen above (scrolled back past the section): everything starts over for the next visit
    if (top > vh * 1.2 && played.size) { rewind(); if (current) show(0, false); }
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const onResize = () => { size(); show(current, false); ask(); };
  const sync = () => {
    const want = calm.matches || cards.length < 2 || !head ? 'off' : 'reel';
    if (want === mode) { if (mode !== 'off') onResize(); return; }
    if (mode === 'reel') unbuild();
    if (mode !== 'off') { removeEventListener('scroll', ask); removeEventListener('resize', onResize); stories.forEach(s => s.reset()); house.classList.remove('rm-story'); }
    mode = want;
    if (mode === 'off') return;
    house.classList.add('rm-story');
    if (mode === 'reel') build();
    addEventListener('scroll', ask, { passive: true }); addEventListener('resize', onResize); ask();
  };
  sync();
  phone.addEventListener('change', sync); calm.addEventListener('change', sync);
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
