/*
 * Turns a QM trace into a list of step sections (rule + applied example + visual).
 * Used by both the tutorial and the "your own function" section.
 */
(function (root) {
  'use strict';

  // ---------- small formatting helpers ----------

  function bitsHTML(bits) {
    return (
      '<span class="bits">' +
      [...bits].map((c) => (c === '-' ? '<span class="dash">–</span>' : c)).join('') +
      '</span>'
    );
  }

  // A' -> A with an overline
  function exprHTML(s) {
    return '<span class="expr">' + s.replace(/([A-F])'/g, '<span class="bar">$1</span>') + '</span>';
  }

  function minsHTML(mins, dcSet) {
    return mins.map((m) => (dcSet.has(m) ? `<span class="dc" title="don't-care">d${m}</span>` : m)).join(', ');
  }

  const listText = (arr) => (arr.length ? arr.join(', ') : '—');
  const plural = (k, one, many) => `${k} ${k === 1 ? one : many || one + 's'}`;

  function notation(tr) {
    const v = tr.vars.join(',');
    const d = tr.dcs.length ? ` + d(${tr.dcs.join(', ')})` : '';
    const sigma = `Y(${v}) = Σm(${tr.ones.join(', ')})${d}`;
    const pi = `Y(${v}) = ΠM(${tr.zeros.join(', ')})${d}`;
    return { sigma, pi };
  }

  const isSOP = (tr) => tr.form === 'SOP';
  const targetWord = (tr) => (isSOP(tr) ? 'minterm' : 'maxterm');
  const targetValue = (tr) => (isSOP(tr) ? '1' : '0');

  // ---------- visuals ----------

  function truthTable(tr) {
    const ones = new Set(tr.ones);
    const dcs = new Set(tr.dcs);
    const tv = targetValue(tr);
    const val = (m) => (ones.has(m) ? '1' : dcs.has(m) ? 'X' : '0');
    const cls = (m) => (dcs.has(m) ? 'is-dc' : val(m) === tv ? 'is-target' : '');

    if (tr.n <= 4) {
      let h = '<table class="qm-table truth"><thead><tr><th class="muted">#</th>';
      h += tr.vars.map((v) => `<th>${v}</th>`).join('') + '<th class="out">Y</th></tr></thead><tbody>';
      for (let m = 0; m < tr.size; m++) {
        const b = QM.toBits(m, tr.n);
        h += `<tr class="${cls(m)}"><td class="muted">${m}</td>`;
        h += [...b].map((c) => `<td>${c}</td>`).join('');
        h += `<td class="out">${val(m)}</td></tr>`;
      }
      return h + '</tbody></table>';
    }
    // 5–6 variables: compact grid
    let h = '<div class="tt-grid">';
    for (let m = 0; m < tr.size; m++) {
      h += `<div class="tt-cell ${cls(m)}"><span class="muted">${m}</span>${bitsHTML(QM.toBits(m, tr.n))}<b>${val(m)}</b></div>`;
    }
    return h + '</div>';
  }

  function binaryTable(tr) {
    const dcs = new Set(tr.dcs);
    const all = [...tr.targets, ...tr.dcs].sort((a, b) => a - b);
    let h = '<table class="qm-table"><thead><tr><th>Term</th><th>' + tr.vars.join(' ') + '</th><th># of 1s</th></tr></thead><tbody>';
    for (const m of all) {
      const b = QM.toBits(m, tr.n);
      h += `<tr class="${dcs.has(m) ? 'is-dc' : ''}"><td>${dcs.has(m) ? `<span class="dc">d${m}</span>` : 'm' + m}</td><td>${bitsHTML(b)}</td><td>${[...b].filter((c) => c === '1').length}</td></tr>`;
    }
    return h + '</tbody></table>';
  }

  function columnTable(tr, colIndex, opts) {
    const col = tr.columns[colIndex];
    const dcs = new Set(tr.dcs);
    const showChecks = opts && opts.checks;
    const newIds = opts && opts.newIds;
    const groups = new Map();
    for (const t of col) {
      if (!groups.has(t.ones)) groups.set(t.ones, []);
      groups.get(t.ones).push(t);
    }
    let h = `<table class="qm-table col-table"><thead><tr><th colspan="3">Column ${colIndex + 1}${
      colIndex === 0 ? ' · single terms' : ` · groups of ${1 << colIndex}`
    }</th></tr></thead><tbody>`;
    for (const [k, terms] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
      h += `<tr class="grp"><td colspan="3">${plural(k, 'one', 'ones')}</td></tr>`;
      for (const t of terms) {
        let cls = '';
        if (showChecks) cls = t.checked ? 'is-checked' : 'is-unchecked';
        if (newIds && newIds.has(t.id)) cls += ' is-new';
        h += `<tr class="${cls}"><td class="mins">${minsHTML(t.mins, dcs)}</td><td>${bitsHTML(t.bits)}</td><td class="tick">${
          showChecks ? (t.checked ? '✓' : '<span class="star" title="never combined → prime implicant">★</span>') : ''
        }</td></tr>`;
      }
    }
    return h + '</tbody></table>';
  }

  function pairsList(tr, round) {
    const dcs = new Set(tr.dcs);
    const items = round.pairs
      .map(
        (p) =>
          `<li><span class="pair">${minsHTML(p.a.mins, dcs)}</span> + <span class="pair">${minsHTML(p.b.mins, dcs)}</span>` +
          ` <span class="muted">→</span> ${bitsHTML(p.result.bits)}${p.duplicate ? ' <span class="muted">(duplicate, already written)</span>' : ''}</li>`
      )
      .join('');
    return `<details class="pairs"><summary>Show all ${plural(round.pairs.length, 'merge')}</summary><ul>${items}</ul></details>`;
  }

  function primesTable(tr) {
    const dcs = new Set(tr.dcs);
    let h = '<table class="qm-table"><thead><tr><th>Name</th><th>Covers</th><th>' + tr.vars.join(' ') + '</th><th>Term</th><th class="muted">From</th></tr></thead><tbody>';
    for (const p of tr.primes) {
      h += `<tr><td><b>${p.label}</b></td><td class="mins">${minsHTML(p.mins, dcs)}</td><td>${bitsHTML(p.bits)}</td><td>${exprHTML(p.expr)}</td><td class="muted">col ${p.col + 1}</td></tr>`;
    }
    return h + '</tbody></table>';
  }

  /*
   * mode: 'plain' | 'essentials' | 'reduced'
   */
  function chartTable(tr, mode) {
    const rows = mode === 'reduced' ? tr.petrick.candidates : tr.primes;
    const cols = mode === 'reduced' ? tr.remaining : tr.targets;
    const single = new Set(tr.singleCols);
    const covered = tr.coveredByEss;
    const ess = tr.essentialSet;
    const hl = mode === 'essentials';

    let h = '<table class="qm-table chart"><thead><tr><th></th><th>Term</th>';
    for (const m of cols) {
      let c = '';
      if (hl && single.has(m)) c = 'col-single';
      else if (hl && covered.has(m)) c = 'col-covered';
      h += `<th class="${c}">${m}</th>`;
    }
    h += '</tr></thead><tbody>';
    for (const p of rows) {
      const rowCls = hl && ess.has(p) ? 'row-ess' : '';
      h += `<tr class="${rowCls}"><td><b>${p.label}</b></td><td>${exprHTML(p.expr)}</td>`;
      for (const m of cols) {
        const has = p.covers.includes(m);
        let c = '';
        if (hl && covered.has(m)) c = 'col-covered';
        if (hl && has && single.has(m)) c += ' x-single';
        h += `<td class="${c}">${has ? '<span class="x">×</span>' : ''}</td>`;
      }
      h += '</tr>';
    }
    return h + '</tbody></table>';
  }

  function legend(items) {
    return '<div class="legend">' + items.map(([cls, text]) => `<span><i class="${cls}"></i>${text}</span>`).join('') + '</div>';
  }

  // ---------- steps ----------

  function buildSteps(tr) {
    const steps = [];
    const sop = isSOP(tr);
    const word = targetWord(tr);
    const not = notation(tr);

    // 1. The function
    steps.push({
      title: 'Start from the truth table',
      rule: sop
        ? `For a <b>sum of products</b> (SOP) we look at the rows where Y = <b>1</b> — the <i>minterms</i>. Rows marked <b>X</b> are <i>don't-cares</i>: we may treat them as 1 if that helps us build bigger groups, but we never have to cover them.`
        : `For a <b>product of sums</b> (POS) we look at the rows where Y = <b>0</b> — the <i>maxterms</i>. The trick: we run the exact same method on the 0s (this finds a minimal SOP for Y′), and at the very end flip every product into a sum. Don't-cares (<b>X</b>) are wildcards here too.`,
      applied:
        `<div class="notation">${sop ? not.sigma : not.pi}</div>` +
        (tr.trivial
          ? `Y has no ${sop ? '1s' : '0s'} at all, so there is nothing to cover.`
          : `We must cover the ${plural(tr.targets.length, 'row')} where Y = ${targetValue(tr)}: <b>${listText(tr.targets)}</b>.` +
            (tr.dcs.length ? ` Don't-cares we may use: <b>${listText(tr.dcs)}</b>.` : '')),
      visual: truthTable(tr) + legend([['sw-target', `Y = ${targetValue(tr)} (must cover)`], ['sw-dc', "don't-care"]]),
    });

    if (tr.trivial) {
      steps.push(finalStep(tr));
      return steps;
    }

    // 2. Binary
    steps.push({
      title: `Write every ${word} in binary`,
      rule: `Write each ${word} we must cover, plus every don't-care, as a ${tr.n}-bit binary number. ${tr.vars[0]} is the leftmost bit. Count the 1s in each one — we'll need that next.`,
      applied: `${plural(tr.targets.length, word)} + ${plural(tr.dcs.length, "don't-care")} = ${tr.targets.length + tr.dcs.length} rows.`,
      visual: binaryTable(tr),
    });

    // 3. Group
    steps.push({
      title: 'Group them by the number of 1s',
      rule: `Two terms can merge only if they differ in <b>exactly one bit</b>. That means their counts of 1s differ by exactly one. So we sort the terms into groups by how many 1s they have, and from now on we only compare <b>neighboring</b> groups.`,
      applied: `We get ${plural(new Set(tr.columns[0].map((t) => t.ones)).size, 'group')}.`,
      visual: columnTable(tr, 0, { checks: false }),
    });

    // 4. Combining rounds
    tr.rounds.forEach((r, i) => {
      if (!r.produced.length) return;
      const newIds = new Set(r.produced.map((t) => t.id));
      steps.push({
        title: `Combine neighbors — round ${i + 1}`,
        rule:
          i === 0
            ? `Compare every term in a group with every term in the next group. If they differ in exactly one bit, they merge: copy the bits and put a dash <b>–</b> where they differ. Tick <b>✓</b> both parents. The same merged term can come out of different pairs — write it only once.`
            : `Same rule, one level up: compare neighboring groups again. Now two terms may merge only if their dashes are in <b>the same positions</b> and they differ in exactly one other bit. Each merge doubles the group size.`,
        applied: `From column ${r.from + 1}, ${plural(r.pairs.length, 'pair')} merged into ${plural(r.produced.length, 'new term')} (column ${r.from + 2}). Terms that got no ✓ are marked ★ — they can't grow anymore.`,
        visual:
          `<div class="cols">${columnTable(tr, r.from, { checks: true })}<div class="arrow">→</div>${columnTable(tr, r.from + 1, {
            checks: false,
            newIds,
          })}</div>` + pairsList(tr, r),
      });
    });

    // 5. Prime implicants
    const lastCol = tr.columns.length;
    steps.push({
      title: 'Collect the prime implicants',
      rule: `Keep going until no more terms merge. Every term that never got a ✓ (the ★s) is a <b>prime implicant</b> — a group that cannot be made any bigger. These are the only candidates for the final answer. Turn each into a ${
        sop ? 'product: 1 → the variable, 0 → its complement, – → leave it out' : 'sum: 0 → the variable, 1 → its complement, – → leave it out'
      }.`,
      applied:
        `Column ${lastCol} has nothing left to merge, so we stop. We found ${plural(tr.primes.length, 'prime implicant')}.` +
        (tr.droppedDcOnly.length
          ? ` (${plural(tr.droppedDcOnly.length, 'group')} made only of don't-cares ${tr.droppedDcOnly.length === 1 ? 'was' : 'were'} dropped — it covers nothing we need.)`
          : ''),
      visual: primesTable(tr),
    });

    // 6. Chart
    steps.push({
      title: 'Build the prime implicant chart',
      rule: `Make a table with one row per prime implicant and one column per ${word} we must cover. Don't-cares get <b>no</b> column — we don't have to cover them. Put an × where the implicant covers that ${word}. Goal: choose the fewest rows so that every column has an ×.`,
      applied: `${plural(tr.primes.length, 'row')} × ${plural(tr.targets.length, 'column')}.`,
      visual: chartTable(tr, 'plain'),
    });

    // 7. Essentials
    steps.push({
      title: 'Pick the essential prime implicants',
      rule: `Look for columns with <b>exactly one ×</b>. That ${word} can only be covered by one implicant, so that implicant must be in the answer — it's <b>essential</b>. Take every essential implicant and cross off all the columns it covers.`,
      applied: tr.essentials.length
        ? `Columns ${listText(tr.singleCols)} have a single ×, so ${listText(tr.essentials.map((p) => `<b>${p.label}</b>`))} ${
            tr.essentials.length === 1 ? 'is' : 'are'
          } essential. ${tr.remaining.length ? `Still uncovered: <b>${listText(tr.remaining)}</b>.` : 'Together they cover every column.'}`
        : `No column has a single × — there are no essential implicants here (a “cyclic” chart). We'll have to choose in the next step.`,
      visual:
        chartTable(tr, 'essentials') +
        legend([
          ['sw-single', 'single × → essential'],
          ['sw-ess', 'essential row'],
          ['sw-covered', 'column already covered'],
        ]),
    });

    // 8. Remaining cover
    steps.push(remainingStep(tr));

    // 9. Final
    steps.push(finalStep(tr));
    return steps;
  }

  function remainingStep(tr) {
    const rule = `If the essentials cover every column, we're done choosing. Otherwise we pick from the remaining implicants to cover what's left — fewest terms first, then fewest literals. Small charts can be done by eye. The systematic way is <b>Petrick's method</b>: for every uncovered column write the sum of the implicants that cover it, multiply all those sums together, expand, and pick the cheapest product.`;

    if (!tr.remaining.length) {
      return {
        title: 'Anything left to cover?',
        rule,
        applied: 'Nothing! The essential prime implicants already cover every column, so there is no choice to make.',
        visual: '',
      };
    }
    const pk = tr.petrick;
    const sumOf = (c) => '(' + c.opts.map((p) => p.label).join(' + ') + ')';
    const pos = pk.clauses.map(sumOf).join('');
    let expand = '';
    if (pk.expanded) {
      const shown = pk.products.slice(0, 12);
      expand =
        `<div class="petrick-line"><span class="muted">expand →</span> P = ${shown.map((s) => s.list.map((p) => p.label).join('·')).join(' + ')}${
          pk.products.length > shown.length ? ' + …' : ''
        }</div>` +
        `<table class="qm-table"><thead><tr><th>Option</th><th>Terms</th><th>Literals</th></tr></thead><tbody>` +
        shown
          .map(
            (s, i) =>
              `<tr class="${i === 0 ? 'row-ess' : ''}"><td>${s.list.map((p) => p.label).join(' · ')}</td><td>${s.count}</td><td>${s.literals}</td></tr>`
          )
          .join('') +
        '</tbody></table>';
    } else {
      expand = `<p class="muted">This product is too large to expand by hand, so the page searched all options systematically.</p>`;
    }
    const best = pk.best.list.map((p) => `<b>${p.label}</b>`);
    return {
      title: 'Cover what is left',
      rule,
      applied:
        `Uncovered: <b>${listText(tr.remaining)}</b>. The cheapest choice is ${listText(best)} (${plural(pk.best.count, 'term')}, ${plural(pk.best.literals, 'literal')}).` +
        (pk.ties.length > 1 ? ` There ${pk.ties.length === 2 ? 'is another option' : `are ${pk.ties.length - 1} other options`} that ${pk.ties.length === 2 ? 'is' : 'are'} just as cheap — either answer is minimal.` : ''),
      visual:
        chartTable(tr, 'reduced') +
        `<div class="petrick"><div class="petrick-line">P = ${pos}</div>${expand}</div>`,
    };
  }

  function finalStep(tr) {
    const sop = isSOP(tr);
    const v = tr.verify;
    const check = v.ok
      ? `<div class="verify ok">✓ Checked against all ${v.rowsChecked} rows of the truth table (don't-cares skipped).</div>`
      : `<div class="verify bad">✗ Mismatch at row ${v.failedAt} — please report this function.</div>`;
    let mapping = '';
    if (tr.selected.length) {
      mapping =
        '<table class="qm-table"><thead><tr><th></th><th>' +
        tr.vars.join(' ') +
        '</th><th>Term</th></tr></thead><tbody>' +
        tr.selected.map((p) => `<tr><td><b>${p.label}</b></td><td>${bitsHTML(p.bits)}</td><td>${exprHTML(p.expr)}</td></tr>`).join('') +
        '</tbody></table>';
    }
    const alts = tr.alternatives && tr.alternatives.length
      ? `<p class="muted alts">Equally minimal: ${tr.alternatives.map((a) => exprHTML('Y = ' + a)).join(' &nbsp;or&nbsp; ')}</p>`
      : '';
    return {
      title: `The minimal ${sop ? 'SOP' : 'POS'}`,
      rule: sop
        ? 'Turn each chosen implicant into a product (1 → variable, 0 → complement, – → skip) and OR them together.'
        : 'Turn each chosen implicant into a sum (0 → variable, 1 → complement, – → skip — the opposite of SOP, because we grouped the zeros) and AND them together.',
      applied: tr.trivial
        ? `Y is constant ${tr.expression}.`
        : `${plural(tr.selected.length, 'term')}, ${plural(tr.literalTotal, 'literal')} in total.`,
      visual: `<div class="result">${exprHTML('Y = ' + tr.expression)}</div>` + alts + mapping + check,
      final: true,
    };
  }

  // ---------- DOM ----------

  function renderSteps(container, tr) {
    container.innerHTML = '';
    const steps = buildSteps(tr);
    steps.forEach((s, i) => {
      const sec = document.createElement('section');
      sec.className = 'step reveal' + (s.final ? ' step-final' : '');
      sec.innerHTML = `
        <div class="step-head">
          <div class="kicker">Step ${i + 1} of ${steps.length}</div>
          <h3>${s.title}</h3>
        </div>
        <div class="step-body">
          <div class="rule"><div class="label">The rule</div><p>${s.rule}</p></div>
          <div class="applied"><div class="label">On this function</div><p>${s.applied}</p></div>
          ${s.visual ? `<div class="visual">${s.visual}</div>` : ''}
        </div>`;
      container.appendChild(sec);
    });
    return steps.length;
  }

  root.QMRender = { renderSteps, notation, exprHTML, bitsHTML };
})(window);
