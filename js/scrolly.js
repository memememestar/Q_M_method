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

  // nav height comes from CSS (--nav), it is smaller on short landscape screens
  const navH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav')) || 52;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phoneMQ = window.matchMedia('(max-width: 760px), (max-height: 520px) and (orientation: landscape)');
  let steps = [];
  let ticking = false;

  // Scroll distance per beat: long steps get compressed so they don't take forever.
  function pxPerBeat(n) {
    return Math.max(28, Math.min(80, 4200 / Math.max(1, n)));
  }

  function layout(st) {
    // measure the sticky workspace itself (CSS gives it a stable height), not
    // innerHeight, which changes whenever a phone's address bar slides in or out
    const ws = st.sec.querySelector('.workspace');
    const stageH = (ws && ws.offsetHeight) || window.innerHeight - navH();
    const perStep = new Map();
    st.beats.forEach((b) => perStep.set(b.step, (perStep.get(b.step) || 0) + 1));
    st.offsets = [];
    let y = 0;
    // phones show the rule only on a step's first beat: give it time to be read
    const introBoost = phoneMQ.matches ? 2.5 : 1;
    st.beats.forEach((b, i) => {
      st.offsets[i] = y;
      y += b.len * pxPerBeat(perStep.get(b.step)) * (st.stepStart[b.step] === i ? introBoost : 1);
    });
    st.length = st.offsets[st.offsets.length - 1];
    const tail = stageH * 0.4; // linger on the finished state a little
    st.sec.style.height = stageH + st.length + tail + 'px';
  }

  // flow = { steps: [{source, target}], beats: [{caption, active, step, len}] }
  function register(sec, flow) {
    const firstUse = new Map();
    flow.steps.forEach((s, i) => {
      for (const id of [s.source, s.target]) if (!firstUse.has(id)) firstUse.set(id, i);
    });
    const stepStart = [];
    flow.beats.forEach((b, i) => {
      if (stepStart[b.step] === undefined) stepStart[b.step] = i;
    });
    const st = {
      sec,
      beats: flow.beats,
      steps: flow.steps,
      stepStart,
      firstUse,
      blocks: [...sec.querySelectorAll('.tblock')],
      panels: [...sec.querySelectorAll('.panel')],
      onEls: [...sec.querySelectorAll('[data-on]')].map((el) => ({ el, b: +el.dataset.on })),
      addEls: [...sec.querySelectorAll('[data-add]')].flatMap((el) =>
        el.dataset.add.split(' ').map((x) => {
          const i = x.indexOf(':');
          return { el, b: +x.slice(0, i), c: x.slice(i + 1) };
        })
      ),
      cur: -1,
      curStep: -1,
      activeEls: [],
    };
    steps.push(st);
    layout(st);
    apply(st, 0, true);
    requestAnimationFrame(() => requestAnimationFrame(() => sec.classList.add('ready')));
  }

  function setStep(st, s) {
    st.curStep = s;
    st.blocks.forEach((b, i) => {
      b.classList.toggle('t-past', i < s);
      b.classList.toggle('t-cur', i === s);
      b.classList.toggle('t-next', i > s);
    });
    const def = st.steps[s];
    for (const p of st.panels) {
      const id = p.dataset.panel;
      let pos;
      if (id === def.target) pos = 'p-tgt';
      else if (id === def.source) pos = 'p-src';
      else pos = st.firstUse.get(id) < s ? 'p-out' : 'p-in';
      p.classList.remove('p-tgt', 'p-src', 'p-out', 'p-in');
      p.classList.add(pos);
    }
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

    if (bt.step !== st.curStep) setStep(st, bt.step);
    const block = st.blocks[bt.step];
    block.querySelector('.hint').innerHTML = bt.caption || '';
    const first = st.stepStart[bt.step];
    const last = (st.stepStart[bt.step + 1] || st.beats.length) - 1;
    const total = last - first;
    const done = beat - first;
    block.classList.toggle('intro', beat === first);
    block.querySelector('.progress i').style.width = (total ? (done / total) * 100 : 100) + '%';
    block.querySelector('.beat-count').textContent = total ? `· ${done}/${total}` : '';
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
      const dx = (left + right) / 2 - (sr.left + sr.right) / 2; // works in LTR and RTL
      sc.scrollTo({
        top: Math.max(0, y),
        left: right - left < sc.clientWidth ? sc.scrollLeft + dx : sc.scrollLeft,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    }
  }

  function update() {
    ticking = false;
    const y = window.scrollY;
    const vh = window.innerHeight;
    const nav = navH();
    for (const st of steps) {
      const rect = st.sec.getBoundingClientRect();
      if (rect.bottom < -vh || rect.top > 2 * vh) continue; // far away: leave as is
      const rel = -(rect.top - nav);
      // last beat whose offset we've scrolled past (binary search)
      let lo = 0, hi = st.offsets.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (st.offsets[mid] <= rel) lo = mid;
        else hi = mid - 1;
      }
      apply(st, lo);
    }
  }

  function requestUpdate() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }

  window.addEventListener('scroll', requestUpdate, { passive: true });
  // Re-layout on real size changes (rotation, window resize), but not for the
  // small height wobble of a phone's collapsing address bar.
  let lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    if (w === lastW && Math.abs(h - lastH) < 140) return;
    lastW = w;
    lastH = h;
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
      btn.setAttribute('aria-label', I18N.t(p ? 'player.pause' : 'player.start'));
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
      if (e.target.closest && e.target.closest('.practice')) return; // practice mode has its own keys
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
        const top = target.getBoundingClientRect().top + window.scrollY - navH();
        window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });
  }

  // Jump so that a given beat of a flow is showing (handy for links and debugging).
  function scrollToBeat(sec, beat) {
    const st = steps.find((s) => s.sec === sec);
    if (!st) return;
    const top = sec.getBoundingClientRect().top + window.scrollY - navH();
    window.scrollTo(0, top + st.offsets[Math.max(0, Math.min(beat, st.offsets.length - 1))] + 1);
  }

  function stepStarts(sec) {
    const st = steps.find((s) => s.sec === sec);
    return st ? st.stepStart.slice() : [];
  }

  root.Scrolly = { register, prune, update: requestUpdate, initPlayer, initNav, scrollToBeat, stepStarts };
})(window);
