/*
 * "Solve it myself" mode.
 * The user does every step; each answer is checked the moment it's entered.
 *
 * Keys:  Enter = submit / next step   Shift+Enter or Alt+← = back   Alt+→ = next
 *        Tab = next field             Esc = clear selection          ? = hint
 */
(function (root) {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const coarse = window.matchMedia('(pointer: coarse)');
  const R = () => root.QMRender;
  let S = null; // current session state
  let els = null; // DOM refs

  // ---------- small helpers ----------

  const $ = (sel, ctx) => (ctx || document).querySelector(sel);
  const $$ = (sel, ctx) => [...(ctx || document).querySelectorAll(sel)];
  const plural = (k, one, many) => `${k} ${k === 1 ? one : many || one + 's'}`;
  const bits = (b) => R().bitsHTML(b);
  const expr = (s) => R().exprHTML(s);

  function minsHTML(mins) {
    const dc = new Set(S.tr.dcs);
    return mins.map((m) => (dc.has(m) ? `<span class="dc">d${m}</span>` : m)).join(', ');
  }

  function feedback(html, kind) {
    const f = els.feedback;
    f.className = 'pr-feedback ' + (kind || 'info');
    f.innerHTML = html;
    // restart the entrance / shake animation
    void f.offsetWidth;
    f.classList.add('show');
    if (kind === 'error') {
      S.mistakes++;
      if (coarse.matches && navigator.vibrate) navigator.vibrate(25);
    }
    if (html && isSheet()) setRuleOpen(false); // phones: once answering, the rule folds away
    if (html) reveal(f); // on phones the side card scrolls: keep the message in view
  }

  function flash(el, kind) {
    if (!el) return;
    const cls = kind === 'bad' ? 'flash-bad' : kind === 'good' ? 'flash-good' : 'flash-hint';
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 900);
  }

  function toast(html) {
    const t = els.toast;
    t.innerHTML = html;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // Scroll `el` into view inside the practice panel's own scroll area (never the page).
  function reveal(el) {
    const sc = el && el.closest('.pr-col, .pr-view.paned, .pr-stage, .pr-side');
    if (!sc || el.closest('.compose')) return; // the compose bar is sticky: always visible
    const r = el.getBoundingClientRect();
    const s = sc.getBoundingClientRect();
    const sticky = sc.querySelector('.pr-view:not([hidden]) .compose');
    const topPad = (sticky && sc.classList.contains('pr-stage') ? sticky.offsetHeight : 0) + 24;
    const botPad = 24;
    let delta = 0;
    if (r.top < s.top + topPad) delta = r.top - s.top - topPad;
    else if (r.bottom > s.bottom - botPad) delta = r.bottom - s.bottom + botPad;
    if (delta) sc.scrollTo({ top: sc.scrollTop + delta, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  function focusEl(el) {
    if (!el) return;
    el.focus({ preventScroll: true });
    reveal(el);
    srcHighlight(el);
    if (coarse.matches) {
      if (el.matches('.pr-stage input') && !el.readOnly) showKeypad(el);
      else hideKeypad();
    }
  }

  // Bring the whole practice panel on screen if part of it is hidden.
  // Phones show practice as a full-screen sheet (position: fixed): nothing to fit.
  const isSheet = () => els && getComputedStyle(els.root).position === 'fixed';

  function fitPanel() {
    if (isSheet()) return;
    const r = els.root.getBoundingClientRect();
    const NAV = 52;
    if (r.top < NAV || r.bottom > window.innerHeight) {
      window.scrollTo({ top: r.top + window.scrollY - NAV - 12, behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  function highlightFn(ms) {
    $$('.fn-num', els.fn).forEach((n) => n.classList.toggle('active', ms.includes(+n.dataset.m)));
  }

  // Arrow-key movement between cells of a grid of focusable elements.
  function gridNav(container, selector) {
    container.addEventListener('keydown', (e) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) || e.altKey) return;
      const cell = e.target.closest(selector);
      if (!cell) return;
      const row = cell.parentElement;
      const rows = [...row.parentElement.children].filter((r) => r.querySelector(selector));
      const cells = [...row.querySelectorAll(selector)];
      let ri = rows.indexOf(row);
      let ci = cells.indexOf(cell);
      if (e.key === 'ArrowUp') ri--;
      if (e.key === 'ArrowDown') ri++;
      if (e.key === 'ArrowLeft') ci--;
      if (e.key === 'ArrowRight') ci++;
      const r = rows[ri];
      if (!r) return;
      const c = r.querySelectorAll(selector)[Math.max(0, ci)];
      if (c) {
        e.preventDefault();
        focusEl(c);
      }
    });
  }

  // ---------- steps ----------

  function stepTruth() {
    const tr = S.tr;
    const sop = tr.form === 'SOP';
    const dc = new Set(tr.dcs);
    const ones = new Set(tr.ones);
    const val = (m) => (ones.has(m) ? '1' : dc.has(m) ? 'X' : '0');
    let inputs;
    let left;

    function why(m) {
      const exp = val(m);
      if (exp === 'X') return `${m} is in d(…), so row ${m} is a don't-care: <b>X</b>.`;
      if (sop) return exp === '1' ? `${m} is in Σm(…), so Y = <b>1</b>.` : `${m} isn't in Σm(…) or d(…), so Y = <b>0</b>.`;
      return exp === '0' ? `${m} is in ΠM(…), so Y = <b>0</b>.` : `${m} isn't in ΠM(…) or d(…), so Y = <b>1</b>.`;
    }

    function check(inp) {
      const m = +inp.dataset.m;
      const v = inp.value.trim().toUpperCase();
      if (!v) return;
      if (!['0', '1', 'X'].includes(v)) {
        feedback('Type <b>0</b>, <b>1</b> or <b>X</b> (for a don\'t-care).', 'error');
        flash(inp, 'bad');
        inp.select();
        return;
      }
      if (v !== val(m)) {
        feedback(`Row ${m}: not ${v}. ${why(m)}`, 'error');
        flash(inp, 'bad');
        inp.select();
        return;
      }
      inp.value = v;
      inp.readOnly = true;
      inp.classList.add('ok');
      const rowCls = v === 'X' ? 'is-dc' : v === (sop ? '1' : '0') ? 'is-target' : '';
      if (rowCls) inp.closest('tr').classList.add(rowCls);
      left--;
      if (left === 0) return api.done(`Truth table complete.`);
      const next = inputs.find((x) => !x.readOnly && +x.dataset.m > m) || inputs.find((x) => !x.readOnly);
      focusEl(next);
    }

    const api = {
      short: 'Truth table',
      title: 'Fill in the truth table',
      instr: `For each row, read the function in the blue box: is the row's number listed? Type <b>1</b>, <b>0</b> or <b>X</b> for a don't-care. A correct answer jumps to the next row.`,
      init(view) {
        let h = `<table class="qm-table truth pr-table"><thead><tr><th class="muted">#</th>${tr.vars
          .map((v) => `<th>${v}</th>`)
          .join('')}<th class="out">Y</th></tr></thead><tbody>`;
        for (let m = 0; m < tr.size; m++) {
          h += `<tr><td class="muted">${m}</td>${[...QM.toBits(m, tr.n)].map((c) => `<td>${c}</td>`).join('')}<td class="out"><input class="cell-in" data-m="${m}" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Y for row ${m}"></td></tr>`;
        }
        view.innerHTML = h + '</tbody></table>';
        inputs = $$('input', view);
        left = inputs.length;
        inputs.forEach((inp) => {
          const m = +inp.dataset.m;
          inp.addEventListener('focus', () => {
            highlightFn([m]);
            if (!inp.readOnly) inp.select();
          });
          inp.addEventListener('input', () => check(inp));
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !inp.readOnly && !S.steps[S.idx].complete) {
              e.preventDefault();
              e.stopPropagation();
              if (inp.value) check(inp);
              else feedback(`Row ${m}: type 0, 1 or X.`, 'info');
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const t = inputs[m + (e.key === 'ArrowDown' ? 1 : -1)];
              focusEl(t);
            }
          });
        });
      },
      focus() {
        const f = inputs.find((x) => !x.readOnly);
        focusEl(f || inputs[0]);
      },
      hint() {
        const f = inputs.find((x) => !x.readOnly);
        if (!f) return;
        const m = +f.dataset.m;
        focusEl(f);
        highlightFn([m]);
        feedback(`Row ${m}: look for the number <b>${m}</b> in the function (blue box). Is it in ${sop ? 'Σm' : 'ΠM'}(…), in d(…), or not listed at all?`, 'info');
      },
      solve() {
        inputs.forEach((inp) => {
          if (!inp.readOnly) {
            inp.value = val(+inp.dataset.m);
            check(inp);
          }
        });
      },
      onEnter() {
        feedback(`${plural(left, 'row')} still empty.`, 'info');
        api.focus();
      },
    };
    return api;
  }

  function stepGroup() {
    const tr = S.tr;
    const dc = new Set(tr.dcs);
    const all = [...tr.targets, ...tr.dcs].sort((a, b) => a - b);
    let inputs;
    let left;

    function check(inp) {
      const m = +inp.dataset.m;
      const v = inp.value.trim();
      if (!v) return;
      const b = QM.toBits(m, tr.n);
      const k = [...b].filter((c) => c === '1').length;
      if (!/^\d$/.test(v) || +v !== k) {
        feedback(`Count the 1s in ${bits(b)} again.`, 'error');
        flash(inp, 'bad');
        inp.select();
        return;
      }
      inp.readOnly = true;
      inp.classList.add('ok');
      const chip = inp.parentElement.nextElementSibling;
      chip.innerHTML = `→ group ${k}`;
      chip.classList.add('show');
      left--;
      if (left === 0) return api.done(`Every term is in its group.`);
      const next = inputs.find((x) => !x.readOnly && +x.dataset.i > +inp.dataset.i) || inputs.find((x) => !x.readOnly);
      focusEl(next);
    }

    const api = {
      short: 'Count 1s',
      source: () => ({ title: 'Truth table', prev: true }),
      srcKey: (t) => (t.dataset.m != null ? `[data-src-m="${t.dataset.m}"]` : null),
      title: 'Count the 1s',
      instr: `Here is every ${tr.form === 'SOP' ? 'minterm' : 'maxterm'} we must cover, plus the don't-cares, in binary. Type how many <b>1s</b> each one has — that's its group. Only neighboring groups can merge.`,
      init(view) {
        let h = `<table class="qm-table pr-table"><thead><tr><th>Term</th><th>${tr.vars.join(' ')}</th><th># of 1s</th><th></th></tr></thead><tbody>`;
        all.forEach((m, i) => {
          h += `<tr><td>${dc.has(m) ? `<span class="dc">d${m}</span>` : 'm' + m}</td><td>${bits(QM.toBits(m, tr.n))}</td><td><input class="cell-in" data-m="${m}" data-i="${i}" maxlength="1" inputmode="numeric" autocomplete="off" aria-label="number of ones in ${m}"></td><td class="chip"></td></tr>`;
        });
        view.innerHTML = h + '</tbody></table>';
        inputs = $$('input', view);
        left = inputs.length;
        inputs.forEach((inp) => {
          inp.addEventListener('focus', () => !inp.readOnly && inp.select());
          inp.addEventListener('input', () => check(inp));
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !inp.readOnly) {
              e.preventDefault();
              e.stopPropagation();
              check(inp);
            }
          });
        });
      },
      focus() {
        focusEl(inputs.find((x) => !x.readOnly) || inputs[0]);
      },
      hint() {
        const f = inputs.find((x) => !x.readOnly);
        if (!f) return;
        focusEl(f);
        feedback(`Look at ${bits(QM.toBits(+f.dataset.m, tr.n))} and count only the <b>1</b> digits.`, 'info');
      },
      solve() {
        inputs.forEach((inp) => {
          if (!inp.readOnly) {
            inp.value = [...QM.toBits(+inp.dataset.m, tr.n)].filter((c) => c === '1').length;
            check(inp);
          }
        });
      },
      onEnter() {
        feedback(`${plural(left, 'term')} left to count.`, 'info');
        api.focus();
      },
    };
    return api;
  }

  function stepCombine(r, roundIndex) {
    const tr = S.tr;
    const left = tr.columns[r.from];
    const expected = new Map(r.produced.map((t) => [t.bits, t]));
    const mustTick = new Set(left.filter((t) => t.checked).map((t) => t.id));
    const found = new Map(); // bits -> term
    const ticked = new Set();
    let sel = [];
    let view, rightBody, compose, composeLabel, composeIn, pending;

    const rowOf = (t) => $(`tr[data-id="${t.id}"]`, view);

    function renderSel() {
      $$('tr.term-row', view).forEach((tr_) => tr_.classList.toggle('selected', sel.some((t) => String(t.id) === tr_.dataset.id)));
    }

    function clearSel() {
      sel = [];
      pending = null;
      renderSel();
      compose.classList.remove('open');
      composeLabel.innerHTML = 'Pick two terms from <b>neighboring</b> groups.';
      composeIn.value = '';
    }

    function pick(t) {
      if (api.isComplete()) return;
      if (sel.includes(t)) {
        sel = sel.filter((x) => x !== t);
        pending = null;
        compose.classList.remove('open');
        renderSel();
        return;
      }
      if (sel.length >= 2) sel = [];
      sel.push(t);
      renderSel();
      if (sel.length < 2) {
        composeLabel.innerHTML = `${minsHTML(t.mins)} = ${bits(t.bits)} — now pick a term from a neighboring group.`;
        return;
      }
      const [a, b] = [...sel].sort((x, y) => x.ones - y.ones);
      if (Math.abs(a.ones - b.ones) !== 1) {
        feedback(
          a.ones === b.ones
            ? `Both have ${plural(a.ones, 'one', 'ones')} — terms in the same group always differ in at least 2 bits. Compare with the <b>next</b> group.`
            : `Only <b>neighboring</b> groups can merge: these have ${a.ones} and ${b.ones} ones.`,
          'error'
        );
        sel.forEach((x) => flash(rowOf(x), 'bad'));
        return clearSel();
      }
      const res = QM.combine(a.bits, b.bits);
      if (!res) {
        const diffs = [...a.bits].filter((c, i) => c !== b.bits[i]).length;
        const dash = [...a.bits].some((c, i) => (c === '-') !== (b.bits[i] === '-'));
        feedback(
          `${bits(a.bits)} and ${bits(b.bits)} can't merge: ${dash ? 'their dashes are in different places' : `they differ in ${diffs} bits`}.`,
          'error'
        );
        sel.forEach((x) => flash(rowOf(x), 'bad'));
        return clearSel();
      }
      pending = { a, b, res };
      composeLabel.innerHTML = `${bits(a.bits)} + ${bits(b.bits)} =`;
      compose.classList.add('open');
      composeIn.value = '';
      composeIn.placeholder = 'e.g. ' + '0'.repeat(tr.n - 2) + '-1';
      focusEl(composeIn);
    }

    function submit() {
      if (!pending) return;
      const v = composeIn.value.replace(/\s/g, '').replace(/[–—_xX]/g, '-');
      if (v.length !== tr.n || /[^01-]/.test(v)) {
        feedback(`Type ${tr.n} characters: 0, 1 or – (a dash, the minus key).`, 'error');
        flash(composeIn, 'bad');
        return;
      }
      const { a, b, res } = pending;
      if (v !== res) {
        feedback(`Not quite. Copy the bits that are the same, and put <b>–</b> where ${bits(a.bits)} and ${bits(b.bits)} differ.`, 'error');
        flash(composeIn, 'bad');
        composeIn.select();
        return;
      }
      tick(a);
      tick(b);
      if (found.has(res)) {
        feedback(`${bits(res)} is already in the new column — just tick ✓ both and move on.`, 'info');
        flash($(`tr[data-bits="${res}"]`, rightBody), 'hint');
      } else {
        addRight(expected.get(res));
        feedback(`✓ ${bits(res)} goes into column ${r.from + 2}.`, 'ok');
      }
      const focusBack = rowOf(b);
      clearSel();
      focusEl(focusBack);
      maybeDone();
    }

    function tick(t) {
      if (ticked.has(t.id)) return;
      ticked.add(t.id);
      const cell = $(`tr[data-id="${t.id}"] .tick`, view);
      cell.innerHTML = '<span class="ok pop">✓</span>';
    }

    function addRight(t) {
      found.set(t.bits, t);
      const terms = [...found.values()].sort((x, y) => x.ones - y.ones);
      let h = '';
      let g = -1;
      for (const x of terms) {
        if (x.ones !== g) {
          g = x.ones;
          h += `<tr class="grp"><td colspan="2">${plural(g, 'one', 'ones')}</td></tr>`;
        }
        h += `<tr data-bits="${x.bits}" class="${x === t ? 'row-new' : ''}"><td class="mins">${minsHTML(x.mins)}</td><td>${bits(x.bits)}</td></tr>`;
      }
      rightBody.innerHTML = h;
      const nw = $('.row-new', rightBody);
      nw && reveal(nw);
    }

    function missing() {
      const newOnes = [...expected.keys()].filter((b) => !found.has(b));
      const ticks = left.filter((t) => mustTick.has(t.id) && !ticked.has(t.id));
      return { newOnes, ticks };
    }

    function maybeDone() {
      const m = missing();
      if (m.newOnes.length || m.ticks.length) return;
      left.filter((t) => !t.checked).forEach((t) => {
        $(`tr[data-id="${t.id}"] .tick`, view).innerHTML = '<span class="star pop">★</span>';
        rowOf(t).classList.add('is-unchecked');
      });
      api.done(`Column ${r.from + 2} is complete. Terms without ✓ got a ★ — they're prime implicants.`);
    }

    const api = {
      short: `Round ${roundIndex + 1}`,
      title: `Combine neighbors — round ${roundIndex + 1}`,
      instr:
        (roundIndex === 0
          ? `Pick two terms from <b>neighboring</b> groups (click, or Tab to a row and press Enter). If they differ in exactly one bit, type the merged term with a <b>–</b> where they differ.`
          : `Same as before, one level up: terms merge only if their dashes are in <b>the same places</b> and they differ in exactly one other bit.`) +
        ` Every term that merges gets a ✓ — even if the result is already written. <span class="muted">Esc clears the selection.</span>`,
      init(v) {
        view = v;
        view.classList.add('split-view'); // each column scrolls on its own
        const groups = new Map();
        left.forEach((t) => {
          if (!groups.has(t.ones)) groups.set(t.ones, []);
          groups.get(t.ones).push(t);
        });
        let lh = `<table class="qm-table col-table pr-table"><thead><tr><th colspan="3">Column ${r.from + 1}</th></tr></thead><tbody>`;
        for (const [k, list] of groups) {
          lh += `<tr class="grp"><td colspan="3">${plural(k, 'one', 'ones')}</td></tr>`;
          for (const t of list) {
            lh += `<tr class="term-row" tabindex="0" data-id="${t.id}"><td class="mins">${minsHTML(t.mins)}</td><td>${bits(t.bits)}</td><td class="tick"></td></tr>`;
          }
        }
        lh += '</tbody></table>';
        view.innerHTML = `
          <div class="compose" aria-live="polite">
            <span class="compose-label"></span>
            <input class="compose-in" maxlength="${tr.n + 2}" autocomplete="off" spellcheck="false" aria-label="merged term">
            <button class="btn small compose-ok" type="button">Add ↵</button>
          </div>
          <div class="pr-cols">
            <div class="pr-col">${lh}</div>
            <div class="arrow">→</div>
            <div class="pr-col"><table class="qm-table col-table pr-table"><thead><tr><th colspan="2">Column ${r.from + 2}</th></tr></thead><tbody class="right-body"><tr class="empty-row"><td colspan="2" class="muted">empty</td></tr></tbody></table></div>
          </div>`;
        rightBody = $('.right-body', view);
        compose = $('.compose', view);
        composeLabel = $('.compose-label', view);
        composeIn = $('.compose-in', view);
        clearSel();
        const byId = new Map(left.map((t) => [String(t.id), t]));
        $$('tr.term-row', view).forEach((row) => {
          row.addEventListener('click', () => pick(byId.get(row.dataset.id)));
          row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              if (api.isComplete() && e.key === 'Enter') return go(S.idx + 1);
              pick(byId.get(row.dataset.id));
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const rows = $$('tr.term-row', view);
              const t = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
              focusEl(t);
            }
          });
        });
        composeIn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            submit();
          }
        });
        $('.compose-ok', view).addEventListener('click', submit);
      },
      focus() {
        const first = $('tr.term-row', view);
        focusEl(first);
      },
      onEscape: () => clearSel(),
      hint() {
        const m = missing();
        const p =
          r.pairs.find((p) => !found.has(p.result.bits)) || r.pairs.find((p) => !ticked.has(p.a.id) || !ticked.has(p.b.id));
        if (!p) return;
        flash(rowOf(p.a), 'hint');
        flash(rowOf(p.b), 'hint');
        focusEl(rowOf(p.a));
        feedback(
          `${m.newOnes.length ? plural(m.newOnes.length, 'new term') + ' still missing. ' : ''}Try ${minsHTML(p.a.mins)} with ${minsHTML(p.b.mins)}.`,
          'info'
        );
      },
      solve() {
        for (const p of r.pairs) {
          tick(p.a);
          tick(p.b);
          if (!found.has(p.result.bits)) addRight(p.result);
        }
        clearSel();
        maybeDone();
      },
      onEnter() {
        const m = missing();
        if (m.newOnes.length) {
          feedback(`Not done yet: ${plural(m.newOnes.length, 'merged term')} still missing. Keep comparing neighboring groups, top to bottom.`, 'info');
        } else if (m.ticks.length) {
          feedback(
            `All new terms are written, but ${m.ticks.map((t) => minsHTML(t.mins)).join('; ')} can still merge with something. Find ${
              m.ticks.length === 1 ? 'its partner' : 'their partners'
            } to tick ✓.`,
            'info'
          );
        }
      },
    };
    return api;
  }

  function stepPrimes() {
    const tr = S.tr;
    const sop = tr.form === 'SOP';
    let inputs;
    let left;

    function check(inp) {
      const p = tr.primes[+inp.dataset.i];
      let node;
      try {
        node = QM.parseExpr(inp.value, tr.n);
      } catch (err) {
        feedback(err.message, 'error');
        flash(inp, 'bad');
        return;
      }
      const lits = QM.literalsOf(node, tr.form);
      if (!lits) {
        feedback(sop ? `Write a single <b>product</b>, like ${expr("AB'D")}.` : `Write a single <b>sum</b>, like ${expr("A + B' + D")}.`, 'error');
        flash(inp, 'bad');
        return;
      }
      const have = new Map(lits.map((l) => [l.v, l.neg]));
      for (let v = 0; v < tr.n; v++) {
        const c = p.bits[v];
        const name = tr.vars[v];
        const wantNeg = sop ? c === '0' : c === '1';
        const want = expr(wantNeg ? name + "'" : name);
        if (c === '-' && have.has(v)) {
          feedback(`Leave out ${name}: its bit is <b>–</b>.`, 'error');
          flash(inp, 'bad');
          return;
        }
        if (c !== '-' && !have.has(v)) {
          feedback(`${name} is missing — its bit is <b>${c}</b>, so it becomes ${want}.`, 'error');
          flash(inp, 'bad');
          return;
        }
        if (c !== '-' && have.get(v) !== wantNeg) {
          feedback(`${name}'s bit is <b>${c}</b>, so it should be ${want}${sop ? '' : ' (in POS, 0 → the variable, 1 → its complement)'}.`, 'error');
          flash(inp, 'bad');
          return;
        }
      }
      inp.readOnly = true;
      inp.classList.add('ok');
      inp.nextElementSibling.innerHTML = expr(p.expr);
      inp.nextElementSibling.classList.add('show');
      left--;
      if (left === 0) return api.done(`All prime implicants written.`);
      const next = inputs.find((x) => !x.readOnly && +x.dataset.i > +inp.dataset.i) || inputs.find((x) => !x.readOnly);
      focusEl(next);
    }

    const api = {
      short: 'Primes',
      source: () => ({ title: 'All columns · ★ = never merged', html: columnsHTML() }),
      srcKey: (t) => (t.dataset.i != null ? `[data-src-id="${tr.primes[+t.dataset.i].id}"]` : null),
      title: 'Write the prime implicants',
      instr: `The terms with ★ (from every column) are the <b>prime implicants</b>. Write each as a ${
        sop ? 'product: 1 → the variable, 0 → its complement, – → leave it out' : 'sum: 0 → the variable, 1 → its complement, – → leave it out'
      }. Type a complement with <b>'</b> (A' = ${expr("A'")}).`,
      init(view) {
        let h = `<table class="qm-table pr-table"><thead><tr><th></th><th>Covers</th><th>${tr.vars.join(' ')}</th><th>${sop ? 'Product' : 'Sum'}</th></tr></thead><tbody>`;
        tr.primes.forEach((p, i) => {
          h += `<tr><td><b>${p.label}</b></td><td class="mins">${minsHTML(p.mins)}</td><td>${bits(p.bits)}</td><td class="expr-cell"><input class="expr-in" data-i="${i}" autocomplete="off" spellcheck="false" placeholder="${
            sop ? "e.g. AB'" : "e.g. A + B'"
          }" aria-label="term for ${p.label}"><span class="pretty"></span></td></tr>`;
        });
        view.innerHTML = h + '</tbody></table>';
        inputs = $$('input', view);
        left = inputs.length;
        inputs.forEach((inp) => {
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !inp.readOnly) {
              e.preventDefault();
              e.stopPropagation();
              check(inp);
            }
          });
        });
      },
      focus() {
        focusEl(inputs.find((x) => !x.readOnly) || inputs[0]);
      },
      hint() {
        const f = inputs.find((x) => !x.readOnly);
        if (!f) return;
        const p = tr.primes[+f.dataset.i];
        focusEl(f);
        const firstVar = [...p.bits].findIndex((c) => c !== '-');
        feedback(`${p.label} = ${bits(p.bits)}. Go bit by bit: ${tr.vars[firstVar]} is <b>${p.bits[firstVar]}</b>, so…`, 'info');
      },
      solve() {
        inputs.forEach((inp) => {
          if (!inp.readOnly) {
            inp.value = tr.primes[+inp.dataset.i].expr;
            check(inp);
          }
        });
      },
      onEnter() {
        feedback(`${plural(left, 'term')} left to write.`, 'info');
        api.focus();
      },
    };
    return api;
  }

  // Every combining column, ★ on the terms that never merged (read-only).
  function columnsHTML() {
    const tr = S.tr;
    const label = new Map(tr.primes.map((p) => [p.id, p.label]));
    return tr.columns
      .map((col, c) => {
        let h = `<table class="qm-table col-table pr-table"><thead><tr><th colspan="3">Column ${c + 1}</th></tr></thead><tbody>`;
        let g = -1;
        for (const t of [...col].sort((a, b) => a.ones - b.ones)) {
          if (t.ones !== g) {
            g = t.ones;
            h += `<tr class="grp"><td colspan="3">${plural(g, 'one', 'ones')}</td></tr>`;
          }
          const mark = t.checked ? '<span class="ok">✓</span>' : label.has(t.id) ? `<span class="star">★ ${label.get(t.id)}</span>` : '<span class="muted">★ d</span>';
          h += `<tr data-src-id="${t.id}" class="${t.checked ? '' : 'is-unchecked'}"><td class="mins">${minsHTML(t.mins)}</td><td>${bits(t.bits)}</td><td class="tick">${mark}</td></tr>`;
        }
        return h + '</tbody></table>';
      })
      .join('');
  }

  // A frozen, read-only copy of a finished step's table.
  function snapshot(view) {
    const c = view.cloneNode(true);
    c.className = 'pr-snap';
    c.removeAttribute('hidden');
    $$('[tabindex]', c).forEach((x) => x.removeAttribute('tabindex'));
    $$('[id]', c).forEach((x) => x.removeAttribute('id'));
    $$('input', c).forEach((inp) => {
      const row = inp.closest('tr');
      if (row) {
        if (inp.dataset.m != null) row.dataset.srcM = inp.dataset.m;
        if (inp.dataset.i != null) row.dataset.srcI = inp.dataset.i;
      }
      if (inp.classList.contains('expr-in')) return inp.remove(); // the pretty term next to it stays
      const v = document.createElement('b');
      v.className = 'snap-val';
      v.textContent = inp.value;
      inp.replaceWith(v);
    });
    $$('tr[data-i]', c).forEach((row) => (row.dataset.srcI = row.dataset.i));
    return c;
  }

  function buildSource(s, i) {
    if (!s.source) return null;
    const def = s.source();
    const pane = document.createElement('div');
    pane.className = 'pr-src';
    pane.innerHTML = `<div class="pr-src-head"><span class="pr-tag">Reading</span><span class="pr-src-title">${def.title}</span></div><div class="pr-src-body"></div>`;
    const body = $('.pr-src-body', pane);
    if (def.prev && S.views[i - 1]) body.appendChild(snapshot(S.views[i - 1]));
    else body.innerHTML = def.html || '';
    els.stage.prepend(pane);
    return pane;
  }

  // Highlight, in the reading pane, what the focused field is about.
  function srcHighlight(target) {
    const s = S && S.steps[S.idx];
    const pane = S && S.srcs[S.idx];
    if (!s || !pane || !s.srcKey) return;
    $$('.src-active', pane).forEach((x) => x.classList.remove('src-active'));
    const sel = target && s.srcKey(target);
    const row = sel && $(sel, pane);
    if (!row) return;
    row.classList.add('src-active');
    const body = $('.pr-src-body', pane);
    const r = row.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    body.scrollTo({ top: body.scrollTop + (r.top + r.bottom) / 2 - (b.top + b.bottom) / 2, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  // A chart; mode 'fill' | 'ess' | 'cover'
  function chartHTML(mode) {
    const tr = S.tr;
    let h = '<table class="qm-table chart pr-table"><thead><tr><th></th><th>Term</th><th class="muted">bits</th>';
    for (const m of tr.targets) h += `<th data-m="${m}">${m}</th>`;
    h += '</tr></thead><tbody>';
    tr.primes.forEach((p, i) => {
      const rowAttr = mode === 'fill' ? '' : ` tabindex="0" class="pick-row"`;
      h += `<tr data-i="${i}"${rowAttr}><td><b>${p.label}</b></td><td>${expr(p.expr)}</td><td>${bits(p.bits)}</td>`;
      for (const m of tr.targets) {
        if (mode === 'fill') h += `<td class="cell-btn" tabindex="0" data-m="${m}" aria-label="${p.label} column ${m}"></td>`;
        else h += `<td data-m="${m}">${p.covers.includes(m) ? '<span class="x">×</span>' : ''}</td>`;
      }
      h += '</tr>';
    });
    return h + '</tbody></table>';
  }

  function stepChart() {
    const tr = S.tr;
    let view;
    let left = tr.primes.reduce((s, p) => s + p.covers.length, 0);

    function mark(cell) {
      if (api.isComplete() || cell.classList.contains('marked')) return;
      const p = tr.primes[+cell.parentElement.dataset.i];
      const m = +cell.dataset.m;
      if (!p.covers.includes(m)) {
        feedback(`${p.label} = ${bits(p.bits)} doesn't cover ${m} = ${bits(QM.toBits(m, tr.n))}: they differ where ${p.label} has no dash.`, 'error');
        flash(cell, 'bad');
        return;
      }
      cell.classList.add('marked');
      cell.innerHTML = '<span class="x pop">×</span>';
      left--;
      const rowLeft = p.covers.filter((x) => !$(`tr[data-i="${cell.parentElement.dataset.i}"] td[data-m="${x}"]`, view).classList.contains('marked'));
      if (!rowLeft.length) flash(cell.parentElement, 'good');
      if (left === 0) api.done(`The chart is complete.`);
    }

    const api = {
      short: 'Chart',
      source: () => ({ title: 'Prime implicants', prev: true }),
      srcKey: (t) => {
        const row = t.closest('tr[data-i]');
        return row ? `[data-src-i="${row.dataset.i}"]` : null;
      },
      title: 'Build the prime implicant chart',
      instr: `Put an <b>×</b> where a prime implicant covers that ${tr.form === 'SOP' ? 'minterm' : 'maxterm'}: the column's binary matches the implicant's bits everywhere except the dashes. Click a cell, or move with the arrow keys and press Enter / Space.`,
      init(v) {
        view = v;
        view.innerHTML = chartHTML('fill');
        $$('.cell-btn', view).forEach((c) => {
          c.addEventListener('click', () => mark(c));
          c.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              if (api.isComplete() && e.key === 'Enter') return go(S.idx + 1);
              mark(c);
            }
          });
        });
        gridNav(view, '.cell-btn');
      },
      focus() {
        const c = $('.cell-btn', view);
        focusEl(c);
      },
      hint() {
        for (const [i, p] of tr.primes.entries()) {
          const miss = p.covers.find((m) => !$(`tr[data-i="${i}"] td[data-m="${m}"]`, view).classList.contains('marked'));
          if (miss !== undefined) {
            const row = $(`tr[data-i="${i}"]`, view);
            flash(row, 'hint');
            focusEl($('td.cell-btn', row));
            feedback(`${p.label} = ${bits(p.bits)} covers ${minsHTML(p.mins)}. Which of those are columns here?`, 'info');
            return;
          }
        }
      },
      solve() {
        tr.primes.forEach((p, i) => p.covers.forEach((m) => mark($(`tr[data-i="${i}"] td[data-m="${m}"]`, view))));
      },
      onEnter() {
        feedback(`${plural(left, '×')} still missing.`, 'info');
      },
    };
    return api;
  }

  function stepEssentials() {
    const tr = S.tr;
    const ess = new Set(tr.essentials);
    const marked = new Set();
    let view;

    function crossOff(p) {
      p.covers.forEach((m) => $$(`[data-m="${m}"]`, view).forEach((c) => c.classList.add('col-covered')));
    }

    function pick(row) {
      if (api.isComplete()) return;
      const p = tr.primes[+row.dataset.i];
      if (marked.has(p)) return;
      if (!ess.has(p)) {
        const col = p.covers[0];
        const other = col !== undefined ? tr.coverers.get(col).find((q) => q !== p) : null;
        feedback(
          `${p.label} isn't essential: every column it covers also has another ×${other ? ` (e.g. column ${col} also has ${other.label})` : ''}.`,
          'error'
        );
        flash(row, 'bad');
        return;
      }
      marked.add(p);
      row.classList.add('row-ess');
      const col = tr.singleCols.find((m) => tr.coverers.get(m)[0] === p);
      $(`thead th[data-m="${col}"]`, view).classList.add('col-single');
      feedback(`✓ Column ${col} has only ${p.label}'s × — so ${p.label} is essential. Its columns are crossed off.`, 'ok');
      crossOff(p);
      if (marked.size === ess.size) {
        api.done(
          tr.remaining.length ? `All essentials found. Still uncovered: <b>${tr.remaining.join(', ')}</b>.` : `All essentials found — and they cover every column!`
        );
      }
    }

    const api = {
      short: 'Essentials',
      title: 'Find the essential prime implicants',
      instr: `Look for columns with <b>exactly one ×</b> — that row must be in the answer. Click each essential row (or Tab to it and press Enter).`,
      init(v) {
        view = v;
        view.innerHTML = chartHTML('ess');
        $$('tr.pick-row', view).forEach((row) => {
          row.addEventListener('click', () => pick(row));
          row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              if (api.isComplete() && e.key === 'Enter') return go(S.idx + 1);
              pick(row);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const rows = $$('tr.pick-row', view);
              const t = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
              focusEl(t);
            }
          });
        });
        if (!ess.size) {
          setTimeout(() => api.done('No column has a single × — there are no essential implicants here.'), 300);
        }
      },
      focus() {
        const r = $('tr.pick-row', view);
        focusEl(r);
      },
      hint() {
        const m = tr.singleCols.find((m) => !marked.has(tr.coverers.get(m)[0]));
        if (m === undefined) return;
        const th = $(`thead th[data-m="${m}"]`, view);
        flash(th, 'hint');
        $$(`td[data-m="${m}"]`, view).forEach((c) => flash(c, 'hint'));
        feedback(`Look at column <b>${m}</b>: how many ×s does it have?`, 'info');
      },
      solve() {
        tr.essentials.forEach((p) => pick($(`tr[data-i="${tr.primes.indexOf(p)}"]`, view)));
      },
      onEnter() {
        feedback(`${plural(ess.size - marked.size, 'essential implicant')} still to find.`, 'info');
      },
    };
    return api;
  }

  function stepCover() {
    const tr = S.tr;
    const ess = new Set(tr.essentials);
    const chosen = new Set();
    const best = tr.petrick ? tr.petrick.best : null;
    let view;

    function refresh() {
      const covered = new Set(tr.coveredByEss);
      chosen.forEach((p) => p.covers.forEach((m) => covered.add(m)));
      tr.remaining.forEach((m) => {
        $$(`[data-m="${m}"]`, view).forEach((c) => c.classList.toggle('col-covered', covered.has(m)));
      });
      return covered;
    }

    function pick(row) {
      if (api.isComplete()) return;
      const p = tr.primes[+row.dataset.i];
      if (ess.has(p)) {
        feedback(`${p.label} is essential — it's already in.`, 'info');
        return;
      }
      if (chosen.has(p)) {
        chosen.delete(p);
        row.classList.remove('row-chosen');
        refresh();
        feedback(`Removed ${p.label}.`, 'info');
        return;
      }
      if (!p.covers.some((m) => tr.remaining.includes(m))) {
        feedback(`${p.label} doesn't cover any of the uncovered columns (${tr.remaining.join(', ')}).`, 'error');
        flash(row, 'bad');
        return;
      }
      chosen.add(p);
      row.classList.add('row-chosen');
      const covered = refresh();
      if (tr.remaining.every((m) => covered.has(m))) {
        const lits = [...chosen].reduce((s, q) => s + q.literals, 0);
        if (chosen.size === best.count && lits === best.literals) {
          api.done(`Minimal! ${[...chosen].map((q) => q.label).join(' + ')} ${chosen.size === 1 ? 'finishes' : 'finish'} the cover.`);
        } else {
          feedback(
            `That covers everything with ${plural(chosen.size, 'extra term')} (${plural(lits, 'literal')}) — but it can be done with ${plural(best.count, 'term')} (${plural(
              best.literals,
              'literal'
            )}). Click a row again to remove it.`,
            'error'
          );
        }
      } else {
        const rest = tr.remaining.filter((m) => !covered.has(m));
        feedback(`Still uncovered: <b>${rest.join(', ')}</b>.`, 'info');
      }
    }

    const api = {
      short: 'Cover',
      title: 'Cover what is left',
      instr: tr.remaining.length
        ? `The green rows are essential and their columns are crossed off. Choose extra rows to cover the rest — as <b>few terms</b> (then as few literals) as possible. Click a row again to remove it.`
        : `The essential implicants already cover every column.`,
      init(v) {
        view = v;
        view.innerHTML = chartHTML('cover');
        tr.essentials.forEach((p) => $(`tr[data-i="${tr.primes.indexOf(p)}"]`, view).classList.add('row-ess'));
        tr.targets.forEach((m) => {
          if (tr.coveredByEss.has(m)) $$(`[data-m="${m}"]`, view).forEach((c) => c.classList.add('col-covered'));
        });
        tr.remaining.forEach((m) => $(`thead th[data-m="${m}"]`, view).classList.add('col-single'));
        $$('tr.pick-row', view).forEach((row) => {
          row.addEventListener('click', () => pick(row));
          row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              if (api.isComplete() && e.key === 'Enter') return go(S.idx + 1);
              pick(row);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const rows = $$('tr.pick-row', view);
              const t = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
              focusEl(t);
            }
          });
        });
        if (!tr.remaining.length) setTimeout(() => api.done('Nothing left to choose.'), 300);
      },
      focus() {
        const r = $('tr.pick-row', view);
        focusEl(r);
      },
      hint() {
        const covered = refresh();
        const m = tr.remaining.find((x) => !covered.has(x));
        if (m === undefined) {
          feedback(`Try a different combination — the cheapest uses ${plural(best.count, 'term')}.`, 'info');
          return;
        }
        const opts = tr.coverers.get(m).filter((p) => !ess.has(p));
        $$(`td[data-m="${m}"]`, view).forEach((c) => flash(c, 'hint'));
        feedback(`Column ${m} can be covered by ${opts.map((p) => p.label).join(' or ')}. Which choice also helps the other columns?`, 'info');
      },
      solve() {
        if (!best) return;
        [...chosen].forEach((p) => {
          chosen.delete(p);
          $(`tr[data-i="${tr.primes.indexOf(p)}"]`, view).classList.remove('row-chosen');
        });
        best.list.forEach((p) => pick($(`tr[data-i="${tr.primes.indexOf(p)}"]`, view)));
      },
      onEnter() {
        const covered = refresh();
        const rest = tr.remaining.filter((m) => !covered.has(m));
        feedback(rest.length ? `Still uncovered: <b>${rest.join(', ')}</b>.` : `Covered, but not with the fewest terms yet.`, 'info');
      },
    };
    return api;
  }

  function stepFinal() {
    const tr = S.tr;
    const sop = tr.form === 'SOP';
    let inp, preview;

    function check() {
      let node;
      try {
        node = QM.parseExpr(inp.value, tr.n);
      } catch (err) {
        feedback(err.message, 'error');
        flash(inp, 'bad');
        return;
      }
      const dc = new Set(tr.dcs);
      const ones = new Set(tr.ones);
      for (let m = 0; m < tr.size; m++) {
        if (dc.has(m)) continue;
        const got = QM.evalExpr(node, m, tr.n);
        if (got !== ones.has(m)) {
          feedback(
            `That's a different function: on row ${m} (${bits(QM.toBits(m, tr.n))}) your expression gives <b>${got ? 1 : 0}</b>, but Y = <b>${ones.has(m) ? 1 : 0}</b>.`,
            'error'
          );
          flash(inp, 'bad');
          return;
        }
      }
      const a = QM.analyzeExpr(node, tr.form);
      if (!a.ok) {
        feedback(`Right function! But write it as a ${sop ? '<b>sum of products</b>, like AB + C\'D' : '<b>product of sums</b>, like (A + B)(C\' + D)'}.`, 'error');
        flash(inp, 'bad');
        return;
      }
      if (a.literals > tr.literalTotal || a.terms > tr.selected.length) {
        feedback(
          `Right function, but not minimal: yours has ${plural(a.terms, 'term')} and ${plural(a.literals, 'literal')}; the minimum is ${plural(
            tr.selected.length,
            'term'
          )} and ${plural(tr.literalTotal, 'literal')}.`,
          'error'
        );
        flash(inp, 'bad');
        return;
      }
      inp.readOnly = true;
      inp.classList.add('ok');
      api.done('', true);
      celebrate();
    }

    const api = {
      short: 'Answer',
      title: `Write the minimal ${sop ? 'SOP' : 'POS'}`,
      instr: tr.trivial
        ? `Y has no ${sop ? '1s' : '0s'} to cover, so it's a constant. Type it (0 or 1).`
        : `Put the chosen prime implicants together: ${sop ? 'OR the products with <b>+</b>' : 'AND the sums, each in <b>( )</b>'}. Press Enter to check.`,
      init(view) {
        const rows = tr.selected
          .map((p) => `<tr><td><b>${p.label}</b></td><td>${bits(p.bits)}</td></tr>`)
          .join('');
        view.innerHTML = `
          <div class="final-wrap">
            ${rows ? `<table class="qm-table pr-table"><thead><tr><th>Chosen</th><th>${tr.vars.join(' ')}</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
            <label class="final-label">Y =
              <input class="final-in" autocomplete="off" spellcheck="false" placeholder="${sop ? "e.g. AB'D' + C'D" : "e.g. (A + B)(C' + D)"}" aria-label="your answer">
            </label>
            <div class="final-preview"></div>
            <div class="celebrate-card"></div>
          </div>`;
        inp = $('.final-in', view);
        preview = $('.final-preview', view);
        inp.addEventListener('input', () => {
          try {
            preview.innerHTML = expr('Y = ' + QM.exprToString(QM.parseExpr(inp.value, tr.n)));
          } catch (e) {
            preview.innerHTML = '';
          }
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey && !inp.readOnly) {
            e.preventDefault();
            e.stopPropagation();
            check();
          }
        });
      },
      focus() {
        focusEl(inp);
      },
      hint() {
        feedback(
          tr.trivial
            ? `Is Y always 0 or always 1 (ignoring don't-cares)?`
            : `You chose ${tr.selected.map((p) => p.label).join(', ')}. You wrote each of them as a ${sop ? 'product' : 'sum'} in the “Primes” step — ${
                sop ? 'join them with +' : 'put each in brackets and write them side by side'
              }.`,
          'info'
        );
      },
      solve() {
        inp.value = tr.expression;
        inp.dispatchEvent(new Event('input'));
        check();
      },
      onEnter() {
        focusEl(inp);
      },
    };
    return api;
  }

  // ---------- celebration ----------

  function confetti(origin) {
    if (reduceMotion) return;
    const colors = ['#0071e3', '#34c759', '#ff9f0a', '#ff375f', '#5e5ce6', '#ffd60a'];
    const box = origin.getBoundingClientRect();
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    document.body.appendChild(layer);
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    for (let i = 0; i < 46; i++) {
      const p = document.createElement('i');
      p.style.background = colors[i % colors.length];
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      layer.appendChild(p);
      const ang = Math.random() * Math.PI * 2;
      const dist = 90 + Math.random() * 180;
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist - 60;
      p.animate(
        [
          { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: 0.6 },
          { transform: `translate(${dx * 1.1}px, ${dy + 160}px) rotate(${Math.random() * 720}deg)`, opacity: 0 },
        ],
        { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }
      );
    }
    setTimeout(() => layer.remove(), 2000);
  }

  function celebrate() {
    const tr = S.tr;
    const card = $('.celebrate-card', S.views[S.idx]);
    const clean = S.mistakes === 0 && S.reveals === 0;
    card.innerHTML = `
      <div class="cele-icon">${clean ? '🏆' : '🎉'}</div>
      <div class="cele-title">${clean ? 'Flawless!' : 'Solved!'}</div>
      <div class="result">${expr('Y = ' + tr.expression)}</div>
      <div class="muted">${plural(S.mistakes, 'mistake')} caught · ${plural(S.reveals, 'step')} shown</div>
      <div class="cele-actions">
        <button class="btn" type="button" data-act="again">🎲 Another function</button>
        <button class="btn" type="button" data-act="watch">Watch the full solution</button>
      </div>`;
    card.classList.add('show');
    els.toast.classList.remove('show');
    if (coarse.matches) {
      hideKeypad();
      document.activeElement && document.activeElement.blur && document.activeElement.blur();
    }
    requestAnimationFrame(() => reveal(card));
    confetti(card);
    $('[data-act="again"]', card).addEventListener('click', () => S.onAgain && S.onAgain());
    $('[data-act="watch"]', card).addEventListener('click', () => S.onWatch && S.onWatch());
    feedback(`You found the minimal ${tr.form}.`, 'ok');
  }

  // ---------- navigation ----------

  function renderStepper() {
    els.stepper.innerHTML = S.steps
      .map((s, i) => {
        const cls = [i === S.idx ? 'current' : '', s.complete ? 'done' : '', i > S.maxIdx ? 'locked' : ''].join(' ');
        return `<button type="button" class="pr-dot ${cls}" data-i="${i}" ${i > S.maxIdx ? 'disabled' : ''}><span class="n">${
          s.complete ? '✓' : i + 1
        }</span><span class="t">${s.short}</span></button>`;
      })
      .join('');
    $$('.pr-dot', els.stepper).forEach((b) => b.addEventListener('click', () => go(+b.dataset.i)));
    const cur = $('.pr-dot.current', els.stepper);
    if (cur) {
      const sc = els.stepper;
      const x = cur.offsetLeft - (sc.clientWidth - cur.offsetWidth) / 2;
      sc.scrollTo({ left: Math.max(0, x), behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  function updateBar() {
    const s = S.steps[S.idx];
    els.back.disabled = S.idx === 0;
    els.next.disabled = !s.complete || S.idx === S.steps.length - 1;
    els.next.classList.toggle('pulse', s.complete && S.idx < S.steps.length - 1);
    els.show.disabled = s.complete;
    els.hint.disabled = s.complete;
  }

  function go(i) {
    if (!S || i < 0 || i >= S.steps.length || i > S.maxIdx) return;
    const dir = i >= S.idx ? 'fwd' : 'back';
    const prev = S.views[S.idx];
    S.idx = i;
    const s = S.steps[i];
    if (!S.views[i]) {
      const v = document.createElement('div');
      v.className = 'pr-view';
      els.stage.appendChild(v);
      S.views[i] = v;
      s.init(v);
      // touch screens type with the on-screen keypad below, not the system keyboard
      if (coarse.matches) $$('input', v).forEach((x) => x.setAttribute('inputmode', 'none'));
    }
    const view = S.views[i];
    const prevRect = prev && prev !== view && !prev.hidden ? prev.getBoundingClientRect() : null;
    if (prev && prev !== view) prev.hidden = true;

    // reading pane: the previous step's table stays on screen, on the left
    $$('.pr-src', els.stage).forEach((x) => (x.hidden = true));
    if (S.srcs[i] === undefined) S.srcs[i] = buildSource(s, i);
    const src = S.srcs[i];
    els.stage.classList.toggle('has-src', !!src);
    view.classList.toggle('paned', !!src);
    if (src) {
      src.hidden = false;
      const snap = $('.pr-snap', src) || $('.pr-src-body > *', src);
      if (dir === 'fwd' && prevRect && snap && !reduceMotion && snap.animate) {
        // FLIP: start where the old table was, glide to the reading slot
        const now = snap.getBoundingClientRect();
        const dx = prevRect.left - now.left;
        const dy = prevRect.top - now.top;
        snap.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: 750,
          easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
        });
        $('.pr-src-head', src).animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: 750 });
      }
    }
    view.hidden = false;
    view.classList.remove('enter-fwd', 'enter-back');
    void view.offsetWidth;
    view.classList.add('enter-' + dir);

    els.kicker.textContent = `Step ${i + 1} of ${S.steps.length}`;
    els.title.textContent = s.title;
    els.instr.innerHTML = s.instr;
    setRuleOpen(!s.complete); // rule first; a finished step folds it away (phones)
    hideKeypad();
    els.sidecard.classList.remove('enter');
    void els.sidecard.offsetWidth;
    els.sidecard.classList.add('enter');
    highlightFn([]);
    if (s.complete) feedback(s.doneMsg || 'Step complete.', 'ok');
    else feedback('', 'info');
    renderStepper();
    updateBar();
    fitPanel();
    setTimeout(() => (s.complete ? els.next.focus({ preventScroll: true }) : s.focus()), 60);
  }

  function makeStep(api) {
    const s = api;
    s.complete = false;
    s.isComplete = () => s.complete;
    s.done = (msg, isFinal) => {
      if (s.complete) return;
      s.complete = true;
      s.doneMsg = msg;
      if (coarse.matches) hideKeypad(); // nothing left to type in this step
      const i = S.steps.indexOf(s);
      if (i === S.maxIdx && i < S.steps.length - 1) S.maxIdx = i + 1;
      if (msg) feedback(msg, 'ok');
      renderStepper();
      const dot = $(`.pr-dot[data-i="${i}"]`, els.stepper);
      dot && dot.classList.add('just-done');
      updateBar();
      if (!isFinal) {
        toast(coarse.matches ? `<b>✓ Nice!</b> Tap <b>Next →</b> to go on` : `<b>✓ Nice!</b> Press <kbd>Enter</kbd> for the next step`);
        setTimeout(() => S && S.steps[S.idx] === s && els.next.focus({ preventScroll: true }), 50);
      }
    };
    return s;
  }

  function buildSteps(tr) {
    const list = [stepTruth()];
    if (!tr.trivial) {
      list.push(stepGroup());
      tr.rounds.forEach((r, i) => r.produced.length && list.push(stepCombine(r, i)));
      list.push(stepPrimes(), stepChart(), stepEssentials(), stepCover());
    }
    list.push(stepFinal());
    return list.map(makeStep);
  }

  function fnHTML(tr) {
    const sop = tr.form === 'SOP';
    const num = (m) => `<span class="fn-num" data-m="${m}">${m}</span>`;
    const main = sop ? `Σm(${tr.ones.map(num).join(', ')})` : `ΠM(${tr.zeros.map(num).join(', ')})`;
    const d = tr.dcs.length ? ` + d(${tr.dcs.map(num).join(', ')})` : '';
    return `<div class="label">The function · minimize as ${tr.form}</div><div class="pr-fn-text">Y(${tr.vars.join(',')}) = ${main}${d}</div>`;
  }

  // ---------- public ----------

  function init() {
    const root_ = document.getElementById('practice');
    els = {
      root: root_,
      stepper: $('#pr-stepper'),
      stage: $('#pr-stage'),
      kicker: $('#pr-kicker'),
      title: $('#pr-title'),
      instr: $('#pr-instr'),
      fn: $('#pr-fn'),
      feedback: $('#pr-feedback'),
      sidecard: $('#pr-side'),
      back: $('#pr-back'),
      next: $('#pr-next'),
      hint: $('#pr-hint'),
      show: $('#pr-show'),
      toast: $('#pr-toast'),
      close: $('#pr-close'),
      keypad: $('#pr-keypad'),
      ruleToggle: $('#pr-rule-toggle'),
    };
    els.close.addEventListener('click', () => {
      const cb = S && S.onClose;
      stop();
      cb && cb();
    });
    els.ruleToggle.addEventListener('click', () => setRuleOpen(els.sidecard.classList.contains('rule-closed')));
    initKeypad();
    // the sheet follows the visible viewport (it shrinks if a system keyboard opens)
    const fit = () => {
      if (!isSheet() || !window.visualViewport) return els.root.style.removeProperty('--sheet-h');
      els.root.style.setProperty('--sheet-h', window.visualViewport.height + 'px');
    };
    if (window.visualViewport) visualViewport.addEventListener('resize', fit);
    window.addEventListener('resize', fit);
    els.fitSheet = fit;
    els.back.addEventListener('click', () => go(S.idx - 1));
    els.next.addEventListener('click', () => go(S.idx + 1));
    els.hint.addEventListener('click', () => {
      S.steps[S.idx].hint();
    });
    els.show.addEventListener('click', () => {
      const s = S.steps[S.idx];
      if (s.complete) return;
      S.reveals++;
      const m = S.mistakes;
      s.solve();
      S.mistakes = m; // revealing isn't a mistake
    });

    // The auto-scroll pill would sit on top of the practice panel: hide it while visible.
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        entries.forEach((en) => document.body.classList.toggle('practice-visible', en.isIntersecting && !root_.hidden));
      }).observe(root_);
    }

    els.stage.addEventListener('focusin', (e) => {
      reveal(e.target);
      srcHighlight(e.target);
    });
    els.stage.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'mouse' && e.target.closest('.cell-btn')) srcHighlight(e.target);
    });

    root_.addEventListener('keydown', (e) => {
      if (!S) return;
      const s = S.steps[S.idx];
      const inField = e.target.matches('input');
      if ((e.key === 'Enter' && e.shiftKey) || (e.altKey && e.key === 'ArrowLeft')) {
        e.preventDefault();
        return go(S.idx - 1);
      }
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        if (s.complete) go(S.idx + 1);
        return;
      }
      if (e.key === 'Escape') {
        s.onEscape && s.onEscape();
        return;
      }
      if (e.key === '?' && !inField) {
        e.preventDefault();
        s.hint();
        return;
      }
      if (e.key === 'Enter') {
        if (e.target.matches('button')) return; // the button handles it
        e.preventDefault();
        if (s.complete) go(S.idx + 1);
        else s.onEnter && s.onEnter();
      }
    });
  }

  function start(tr, hooks) {
    if (!els) init();
    els.stage.innerHTML = '';
    S = {
      tr,
      steps: [],
      views: [],
      srcs: [],
      idx: 0,
      maxIdx: 0,
      mistakes: 0,
      reveals: 0,
      onAgain: hooks && hooks.onAgain,
      onWatch: hooks && hooks.onWatch,
      onClose: hooks && hooks.onClose,
    };
    document.body.classList.add('pr-open');
    S.steps = buildSteps(tr);
    els.fn.innerHTML = fnHTML(tr);
    els.root.hidden = false;
    els.fitSheet();
    S.idx = -1;
    go(0);
  }

  function stop() {
    if (els) {
      els.root.hidden = true;
      hideKeypad();
    }
    document.body.classList.remove('pr-open', 'practice-visible');
    S = null;
  }

  function setRuleOpen(open) {
    els.sidecard.classList.toggle('rule-closed', !open);
    els.ruleToggle.setAttribute('aria-expanded', String(open));
    els.ruleToggle.textContent = open ? 'Hide rule' : 'Show rule';
  }

  // ---------- on-screen keypad (touch screens) ----------
  // Every answer here is a handful of symbols, so a small keypad beats the phone's
  // full keyboard: nothing jumps, nothing autocorrects, and the table stays visible.
  let kpTarget = null;
  let kpHideTimer = 0;

  function keysFor(inp) {
    const tr = S.tr;
    if (inp.classList.contains('cell-in')) {
      if (inp.closest('.truth')) return ['0', '1', 'X'];
      return Array.from({ length: tr.n + 1 }, (_, i) => String(i));
    }
    if (inp.classList.contains('compose-in')) return ['0', '1', '–'];
    const k = [...tr.vars, "'", '+'];
    if (tr.form === 'POS' && inp.classList.contains('final-in')) k.push('(', ')');
    return k;
  }

  function showKeypad(inp) {
    clearTimeout(kpHideTimer);
    if (kpTarget === inp && !els.keypad.hidden) return;
    kpTarget = inp;
    const enter = inp.classList.contains('compose-in') ? 'Add ↵' : '↵';
    els.keypad.innerHTML =
      keysFor(inp)
        .map((k) => `<button type="button" class="kp-key" data-k="${k}">${k}</button>`)
        .join('') +
      `<button type="button" class="kp-key kp-fn" data-k="back" aria-label="Delete">⌫</button>` +
      `<button type="button" class="kp-key kp-enter" data-k="enter" aria-label="Enter">${enter}</button>`;
    els.keypad.dataset.kind = inp.className.split(' ')[0];
    els.keypad.hidden = false;
    // the stage just got shorter: keep the field on screen
    requestAnimationFrame(() => reveal(inp));
  }

  function hideKeypad() {
    if (!els || !els.keypad) return;
    els.keypad.hidden = true;
    kpTarget = null;
  }

  function press(k) {
    const inp = kpTarget;
    if (!inp || inp.readOnly || !document.body.contains(inp)) return;
    if (isSheet() && !els.sidecard.classList.contains('rule-closed')) setRuleOpen(false); // started working
    if (k === 'enter') {
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      return;
    }
    const v = inp.value;
    const a = inp.selectionStart == null ? v.length : inp.selectionStart;
    const b = inp.selectionEnd == null ? v.length : inp.selectionEnd;
    let nv, pos;
    if (k === 'back') {
      if (a !== b) {
        nv = v.slice(0, a) + v.slice(b);
        pos = a;
      } else if (a > 0) {
        nv = v.slice(0, a - 1) + v.slice(a);
        pos = a - 1;
      } else return;
    } else {
      const max = +inp.getAttribute('maxlength') || Infinity;
      if (max === 1) {
        nv = k;
        pos = 1;
      } else {
        nv = v.slice(0, a) + k + v.slice(b);
        if (nv.length > max) return;
        pos = a + k.length;
      }
    }
    inp.value = nv;
    try {
      inp.setSelectionRange(pos, pos);
    } catch (e) {}
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function initKeypad() {
    const kp = els.keypad;
    // keep focus in the field while tapping keys
    kp.addEventListener('pointerdown', (e) => e.preventDefault());
    kp.addEventListener('mousedown', (e) => e.preventDefault());
    kp.addEventListener('click', (e) => {
      const b = e.target.closest('.kp-key');
      if (!b) return;
      press(b.dataset.k);
      b.classList.remove('tap');
      void b.offsetWidth;
      b.classList.add('tap');
    });
    const typable = (t) => t && t.matches && t.matches('.pr-stage input') && !t.readOnly;
    els.stage.addEventListener('pointerup', (e) => {
      if (coarse.matches && typable(e.target)) showKeypad(e.target);
    });
    els.root.addEventListener('focusin', (e) => {
      if (coarse.matches && typable(e.target)) showKeypad(e.target);
    });
    els.root.addEventListener('focusout', () => {
      clearTimeout(kpHideTimer);
      kpHideTimer = setTimeout(() => {
        if (!typable(document.activeElement)) hideKeypad();
      }, 150);
    });
  }

  root.Practice = { start, stop };
})(window);
