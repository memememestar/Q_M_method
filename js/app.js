(function () {
  'use strict';

  // The tutorial example: SOP and POS both need essentials + a real choice at the end.
  const EXAMPLE = { n: 4, ones: [1, 4, 5, 6, 8, 9, 10, 13], dcs: [0, 7, 15] };

  // ---------- gentle reveal-on-scroll (the only animation for now) ----------
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const observer =
    'IntersectionObserver' in window && !reduceMotion
      ? new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (e.isIntersecting) {
                e.target.classList.add('visible');
                observer.unobserve(e.target);
              }
            }
          },
          { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
        )
      : null;

  function watchReveals(scope) {
    scope.querySelectorAll('.reveal:not(.visible)').forEach((el) => {
      if (observer) observer.observe(el);
      else el.classList.add('visible');
    });
  }

  // ---------- tutorial ----------
  const sopTrace = QM.solve({ ...EXAMPLE, form: 'SOP' });
  const posTrace = QM.solve({ ...EXAMPLE, form: 'POS' });
  const nota = QMRender.notation(sopTrace);
  document.getElementById('example-notation').textContent = nota.sigma;
  document.getElementById('example-notation-pos').textContent = nota.pi;
  QMRender.renderFlow(document.getElementById('sop-steps'), sopTrace);
  QMRender.renderFlow(document.getElementById('pos-steps'), posTrace);

  // ---------- user form ----------
  const form = document.getElementById('qm-form');
  const nSel = document.getElementById('f-n');
  const termsIn = document.getElementById('f-terms');
  const dcsIn = document.getElementById('f-dcs');
  const termsLabel = document.getElementById('terms-label');
  const preview = document.getElementById('f-preview');
  const errorBox = document.getElementById('f-error');
  const userSteps = document.getElementById('user-steps');

  const radio = (name) => form.querySelector(`input[name="${name}"]:checked`).value;

  // Read the form; returns { spec } or { error }.
  function readForm() {
    const n = +nSel.value;
    const size = 1 << n;
    const terms = QM.parseList(termsIn.value, size);
    if (terms.error) return { error: terms.error };
    const dcs = QM.parseList(dcsIn.value, size);
    if (dcs.error) return { error: "Don't-cares: " + dcs.error };
    const overlap = terms.values.filter((m) => dcs.values.includes(m));
    if (overlap.length) return { error: `${overlap.join(', ')} can't be both a term and a don't-care.` };

    let ones;
    if (radio('given') === 'min') {
      ones = terms.values;
    } else {
      const zeros = new Set(terms.values);
      const dcSet = new Set(dcs.values);
      ones = [];
      for (let m = 0; m < size; m++) if (!zeros.has(m) && !dcSet.has(m)) ones.push(m);
    }
    return { spec: { n, ones, dcs: dcs.values, form: radio('form') } };
  }

  function updatePreview() {
    termsLabel.textContent = radio('given') === 'min' ? 'Minterms (rows where Y = 1)' : 'Maxterms (rows where Y = 0)';
    errorBox.textContent = '';
    if (!termsIn.value.trim() && !dcsIn.value.trim()) {
      preview.textContent = '';
      return;
    }
    const r = readForm();
    if (r.error) {
      preview.textContent = '';
      errorBox.textContent = r.error;
      return;
    }
    const tmp = QM.solve({ ...r.spec, form: 'SOP' });
    const no = QMRender.notation(tmp);
    preview.innerHTML = `<div>${no.sigma}</div><div class="muted">${no.pi}</div>`;
  }

  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);

  const submitBtn = document.getElementById('f-submit');
  const practiceEl = document.getElementById('practice');

  function syncModeButton() {
    submitBtn.textContent = radio('mode') === 'practice' ? 'Start solving ✎' : 'Solve step by step';
  }
  form.addEventListener('change', syncModeButton);

  function scrollToEl(el) {
    const top = el.getBoundingClientRect().top + window.scrollY - 60;
    window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  function randomize() {
    const n = Math.min(+nSel.value, 5) < 3 ? 3 : Math.min(+nSel.value, 5);
    nSel.value = String(n);
    const spec = QM.randomSpec(n);
    form.querySelector('input[name="given"][value="min"]').checked = true;
    termsIn.value = spec.ones.join(', ');
    dcsIn.value = spec.dcs.join(', ');
    updatePreview();
  }

  function setMode(mode) {
    form.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
    syncModeButton();
  }

  function run() {
    const r = readForm();
    if (r.error) {
      errorBox.textContent = r.error;
      return;
    }
    if (!termsIn.value.trim()) {
      errorBox.textContent = 'Enter at least one term (or a range like 0-3).';
      return;
    }
    errorBox.textContent = '';
    const trace = QM.solve(r.spec);

    if (radio('mode') === 'practice') {
      userSteps.innerHTML = '';
      Scrolly.prune();
      Practice.start(trace, {
        onAgain: () => {
          randomize();
          run();
        },
        onWatch: () => {
          setMode('watch');
          run();
        },
        onClose: () => scrollToEl(form),
      });
      scrollToEl(practiceEl);
    } else {
      Practice.stop();
      QMRender.renderFlow(userSteps, trace);
      Scrolly.prune();
      scrollToEl(userSteps);
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run();
  });

  document.getElementById('f-random').addEventListener('click', randomize);
  syncModeButton();

  watchReveals(document);
  Scrolly.initPlayer();
  Scrolly.initNav();
  Scrolly.update();
})();
