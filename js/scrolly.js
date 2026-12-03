/*
 * Scroll engine.
 * Each step is a tall <section class="pin"> whose .stage sticks to the screen.
 * While it is pinned, scrolling advances "beats" instead of moving the page.
 *
 * Inside a step, elements declare when they change:
 *   data-on="5"               -> visible from beat 5 on
 *   data-add="5:cls 9:cls2"   -> gets class "cls" from beat 5, "cls2" from beat 9
 *   data-k="key1 key2"        -> names that a beat can mark as "active" (highlighted)
 * Each beat = { caption: html, active: [keys] }.
 */
(function (root) {
  'use strict';

  const NAV = 52;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let steps = [];
  let ticking = false;

  function pxPerBeat(n) {
    return Math.max(26, Math.min(80, 5200 / Math.max(1, n)));
  }

  function layout(st) {
    const stageH = window.innerHeight - NAV;
    st.ppb = pxPerBeat(st.beats.length);
    const tail = stageH * 0.35; // linger on the finished state a little
    st.sec.style.height = stageH + (st.beats.length - 1) * st.ppb + tail + 'px';
  }

  function register(sec, beats) {
    const st = {
      sec,
      beats,
      now: sec.querySelector('.now-body'),
      bar: sec.querySelector('.progress i'),
      count: sec.querySelector('.beat-count'),
      onEls: [...sec.querySelectorAll('[data-on]')].map((el) => ({ el, b: +el.dataset.on })),
      addEls: [...sec.querySelectorAll('[data-add]')].flatMap((el) =>
        el.dataset.add.split(' ').map((x) => {
          const i = x.indexOf(':');
          return { el, b: +x.slice(0, i), c: x.slice(i + 1) };
        })
      ),
      cur: -1,
      activeEls: [],
    };
    steps.push(st);
    layout(st);
    apply(st, 0, true);
  }

  // Forget sections that were removed from the page (e.g. user re-solved).
  function prune() {
    steps = steps.filter((st) => document.body.contains(st.sec));
  }

  function apply(st, beat, initial) {
    if (beat === st.cur) return;
    st.cur = beat;
    for (const o of st.onEls) o.el.classList.toggle('on', o.b <= beat);
    for (const o of st.addEls) o.el.classList.toggle(o.c, o.b <= beat);

    st.activeEls.forEach((e) => e.classList.remove('active'));
    const bt = st.beats[beat];
    st.activeEls = (bt.active || []).flatMap((k) => [...st.sec.querySelectorAll(`[data-k~="${k}"]`)]);
    st.activeEls.forEach((e) => e.classList.add('active'));

    st.now.innerHTML = bt.caption || '';
    const total = st.beats.length - 1;
    if (st.bar) st.bar.style.width = (total ? (beat / total) * 100 : 100) + '%';
    if (st.count) st.count.textContent = total ? `${beat} / ${total}` : '';
    if (!initial) focus(st, beat);
  }

  // Keep whatever is happening visible inside scrollable table areas.
  function focus(st, beat) {
    let els = st.activeEls.length ? st.activeEls : st.onEls.filter((o) => o.b === beat).map((o) => o.el);
    const byScroller = new Map();
    for (const el of els) {
      const sc = el.closest('.scroller');
      if (!sc) continue;
      if (!byScroller.has(sc)) byScroller.set(sc, []);
      byScroller.get(sc).push(el);
    }
    for (const [sc, list] of byScroller) {
      const sr = sc.getBoundingClientRect();
      let top = Infinity, bot = -Infinity, left = Infinity, right = -Infinity;
      for (const el of list) {
        const r = el.getBoundingClientRect();
        top = Math.min(top, r.top);
        bot = Math.max(bot, r.bottom);
        left = Math.min(left, r.left);
        right = Math.max(right, r.right);
      }
      const y = (top + bot) / 2 - sr.top + sc.scrollTop - sc.clientHeight / 2;
      const x = (left + right) / 2 - sr.left + sc.scrollLeft - sc.clientWidth / 2;
      sc.scrollTo({
        top: Math.max(0, y),
        left: right - left < sc.clientWidth ? Math.max(0, x) : sc.scrollLeft,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    }
  }

  function update() {
    ticking = false;
    const y = window.scrollY;
    const vh = window.innerHeight;
    for (const st of steps) {
      const rect = st.sec.getBoundingClientRect();
      if (rect.bottom < -vh || rect.top > 2 * vh) continue; // far away: leave as is
      const start = rect.top + y - NAV;
      const rel = y - start;
      let beat = Math.floor(rel / st.ppb);
      beat = Math.max(0, Math.min(st.beats.length - 1, beat));
      apply(st, beat);
    }
  }

  function requestUpdate() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }

  window.addEventListener('scroll', requestUpdate, { passive: true });
  window.addEventListener('resize', () => {
    steps.forEach(layout);
    requestUpdate();
  });

  // ---------- auto-scroll player ----------
  function initPlayer() {
    const btn = document.getElementById('play');
    const slider = document.getElementById('speed');
    const val = document.getElementById('speed-val');
    if (!btn) return;

    let playing = false;
    let last = 0;
    let acc = 0;
    const speed = () => 25 * Math.pow(1.55, +slider.value - 1); // px per second

    function frame(t) {
      if (!playing) return;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
      last = t;
      acc += speed() * dt;
      const px = Math.floor(acc);
      if (px >= 1) {
        acc -= px;
        window.scrollBy(0, px);
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        setPlaying(false);
        return;
      }
      requestAnimationFrame(frame);
    }

    function setPlaying(p) {
      playing = p;
      btn.textContent = p ? '❚❚' : '▶';
      btn.setAttribute('aria-label', p ? 'Pause auto-scroll' : 'Start auto-scroll');
      document.body.classList.toggle('autoplaying', p);
      if (p) {
        last = 0;
        acc = 0;
        requestAnimationFrame(frame);
      }
    }

    btn.addEventListener('click', () => setPlaying(!playing));
    slider.addEventListener('input', () => (val.textContent = slider.value));
    val.textContent = slider.value;

    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (['input', 'select', 'textarea', 'button'].includes(tag)) return;
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setPlaying(!playing);
      } else if (e.key === '+' || e.key === '=') {
        slider.value = Math.min(10, +slider.value + 1);
        val.textContent = slider.value;
      } else if (e.key === '-' || e.key === '_') {
        slider.value = Math.max(1, +slider.value - 1);
        val.textContent = slider.value;
      }
    });
  }

  // Smooth jumps for nav links (the page itself has no CSS smooth scrolling,
  // so the auto-scroller can move it pixel by pixel).
  function initNav() {
    document.querySelectorAll('a[href^="#"]').forEach((a) => {
      a.addEventListener('click', (e) => {
        const target = document.querySelector(a.getAttribute('href'));
        if (!target) return;
        e.preventDefault();
        const top = target.getBoundingClientRect().top + window.scrollY - NAV;
        window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });
  }

  root.Scrolly = { register, prune, update: requestUpdate, initPlayer, initNav };
})(window);
