// Clicks through every control of the page and reports what each one shows. Run with shot.mjs --eval.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = (sel) => { const el = document.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; };
  const out = { waypoints: [], severity: [], pipeline: [], topo: [], skills: [], problems: [] };
  const need = (cond, what) => { if (!cond) out.problems.push(what); };

  // Route: the six cards, then the arrow buttons, then the arrow keys.
  const cards = [...document.querySelectorAll('[data-wp-btn]')];
  need(cards.length === 6, 'expected 6 waypoint cards, found ' + cards.length);
  for (const [i, c] of cards.entries()) {
    c.click(); await wait(40);
    const pressed = cards.map((x) => x.getAttribute('aria-pressed')).join('');
    need(pressed.split('true').length === 2 && c.getAttribute('aria-pressed') === 'true', 'card ' + i + ' pressed state: ' + pressed);
    need(document.querySelectorAll('.svg-wp-group.is-active').length === 1, 'card ' + i + ': one active marker expected');
    out.waypoints.push({ kicker: text('#wp-readout-k'), desc: text('#wp-readout-desc'), cta: text('#wp-readout-jump'), href: document.querySelector('#wp-readout-jump').getAttribute('href') });
    need(!!document.querySelector(document.querySelector('#wp-readout-jump').getAttribute('href')), 'card ' + i + ': jump target missing');
  }
  document.querySelector('#wp-next').click(); await wait(40);
  need(text('#wp-readout-k').startsWith('WP01'), 'next after the last card should wrap to WP01, got ' + text('#wp-readout-k'));
  document.querySelector('#wp-prev').click(); await wait(40);
  need(text('#wp-readout-k').startsWith('DEST'), 'previous from WP01 should wrap to DEST, got ' + text('#wp-readout-k'));
  cards[2].focus();
  cards[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await wait(40);
  need(text('#wp-readout-k').startsWith('WP04') && document.activeElement === cards[3], 'ArrowRight from card 3 should select and focus WP04');
  cards[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); await wait(40);
  need(text('#wp-readout-k').startsWith('WP01'), 'Home should select WP01');
  document.querySelectorAll('.svg-wp-group')[4].dispatchEvent(new MouseEvent('click', { bubbles: true })); await wait(40);
  need(text('#wp-readout-k').startsWith('WP05'), 'click on the fifth marker should select WP05');
  await wait(900);
  out.aircraft = document.querySelector('#aircraft-rig').getAttribute('transform');

  // Pause button.
  const motion = document.querySelector('#motion-toggle'), plate = document.querySelector('#flight-plate');
  out.motionStart = [plate.dataset.motion, motion.textContent];
  motion.click(); await wait(30); const afterOne = [plate.dataset.motion, motion.textContent, motion.getAttribute('aria-label')];
  motion.click(); await wait(30); out.motion = [afterOne, [plate.dataset.motion, motion.textContent, motion.getAttribute('aria-label')]];
  need(afterOne[0] !== out.motion[1][0], 'pause button does not change the state');

  // Pointer over the chart moves the two parallax planes (through element.style, which the policy allows).
  const stage = document.querySelector('#plate-stage'), box = stage.getBoundingClientRect();
  stage.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: box.left + box.width * 0.9, clientY: box.top + box.height * 0.2, bubbles: true }));
  out.parallax = [stage.style.getPropertyValue('--px'), stage.style.getPropertyValue('--py')];
  stage.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));

  for (const b of document.querySelectorAll('[data-sev]')) { b.click(); await wait(30); out.severity.push({ button: b.textContent.trim(), note: text('#findings-note'), dim: document.querySelectorAll('[data-row-sev].is-dim').length }); }
  for (const b of document.querySelectorAll('[data-pipe]')) { b.click(); await wait(30); out.pipeline.push(text('#pipe-detail')); need(b.getAttribute('aria-pressed') === 'true', 'pipeline button not pressed'); }
  for (const b of document.querySelectorAll('[data-topo-btn]')) { b.click(); await wait(30); out.topo.push({ button: b.textContent.trim(), note: text('#topo-detail'), active: document.querySelectorAll('.topo-node.is-active').length, hot: document.querySelectorAll('.topo-wire.is-hot').length }); }
  document.querySelector('.topo-node[data-topo="agents"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); await wait(30);
  need(document.querySelector('[data-topo-btn="agents"]').getAttribute('aria-pressed') === 'true', 'click on the agents node should press its button');
  for (const b of document.querySelectorAll('[data-skill-filter]')) { b.click(); await wait(30); out.skills.push({ button: b.textContent.trim(), muted: document.querySelectorAll('.skill-group.is-muted').length }); }

  // Theme switch: twice, and the choice is saved.
  const root = document.documentElement, toggle = document.querySelector('#theme-toggle');
  const before = getComputedStyle(document.body).backgroundColor;
  toggle.click(); await wait(900);
  const mid = [root.dataset.theme, getComputedStyle(document.body).backgroundColor, localStorage.getItem('mp-theme'), toggle.getAttribute('aria-label')];
  toggle.click(); await wait(900);
  out.theme = [before, mid, [root.dataset.theme, getComputedStyle(document.body).backgroundColor, localStorage.getItem('mp-theme'), toggle.getAttribute('aria-label')]];
  need(mid[1] !== before, 'theme switch does not change the background');

  // Email: assembled into a mailto link, copy button shown.
  const mails = [...document.querySelectorAll('a[data-mail-user]')];
  out.mail = mails.map((a) => [a.getAttribute('href').replace(/[^:@.]/g, '*'), a.textContent.includes('@')]);
  need(mails.length === 2 && mails.every((a) => a.getAttribute('href').startsWith('mailto:')), 'email links were not assembled');
  const copy = document.querySelector('#copy-email');
  out.copyShown = !copy.hidden;
  copy.click(); await wait(400);
  out.copyStatus = text('#copy-status');

  // Scroll: the progress line and the section marker in the navigation.
  document.documentElement.style.scrollBehavior = 'auto';
  document.querySelector('#experience').scrollIntoView({ block: 'start' }); await wait(500);
  out.scroll = { progress: document.querySelector('#course-progress-bar').style.getPropertyValue('--scroll-p'), current: [...document.querySelectorAll('.nav-list a[aria-current]')].map((a) => a.textContent) };
  need(Number(out.scroll.progress) > 0.3, 'progress line did not move');
  need(out.scroll.current.join() === 'Experience', 'navigation marker should be on Experience, got ' + out.scroll.current.join());

  out.details = document.querySelectorAll('details').length;
  for (const d of document.querySelectorAll('details')) d.open = true;
  await wait(100);
  out.overflowX = document.documentElement.scrollWidth - innerWidth;
  const all = document.body.innerText + JSON.stringify(out);
  out.emDashes = all.split(String.fromCharCode(8212)).length - 1;
  out.semicolons = (document.body.innerText.match(/;/g) || []).length + JSON.stringify([out.waypoints, out.severity, out.pipeline, out.topo]).split(';').length - 1;
  out.violations = window.__csp || [];
  return JSON.stringify(out);
})()
