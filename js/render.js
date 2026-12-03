/*
 * Turns a QM trace into pinned, scroll-driven steps.
 * Every step = { title, rule, visual (HTML with data-on / data-add / data-k), beats }.
 * Beat 0 is the empty starting state; each further beat is one "pen stroke".
 */
(function (root) {
  'use strict';

  // ---------- formatting helpers ----------

  function bitsHTML(bits) {
    return (
      '<span class="bits">' +
      [...bits].map((c) => (c === '-' ? '<span class="dash">–</span>' : c)).join('') +
      '</span>'
    );
  }

  // Bits with the positions that differ from `other` highlighted.
  function diffBitsHTML(bits, other) {
    return (
      '<span class="bits">' +
      [...bits]
        .map((c, i) => {
          const ch = c === '-' ? '<span class="dash">–</span>' : c;
          return c !== other[i] ? `<span class="diff">${ch}</span>` : ch;
        })
        .join('') +
      '</span>'
    );
  }

  function exprHTML(s) {
    return '<span class="expr">' + s.replace(/([A-F])'/g, '<span class="bar">$1</span>') + '</span>';
  }

  function minsHTML(mins, dcSet) {
    return mins.map((m) => (dcSet.has(m) ? `<span class="dc">d${m}</span>` : m)).join(', ');
  }

  const listText = (arr) => (arr.length ? arr.join(', ') : '—');
  const plural = (k, one, many) => `${k} ${k === 1 ? one : many || one + 's'}`;
  const on = (b) => (b === undefined || b === null ? '' : ` data-on="${b}"`);
  const adds = (list) => {
    const l = list.filter(([b]) => b !== undefined && b !== null);
    return l.length ? ` data-add="${l.map(([b, c]) => b + ':' + c).join(' ')}"` : '';
  };

  function notation(tr) {
    const v = tr.vars.join(',');
    const d = tr.dcs.length ? ` + d(${tr.dcs.join(', ')})` : '';
    return {
      sigma: `Y(${v}) = Σm(${tr.ones.join(', ')})${d}`,
      pi: `Y(${v}) = ΠM(${tr.zeros.join(', ')})${d}`,
    };
  }

  const isSOP = (tr) => tr.form === 'SOP';
  const targetWord = (tr) => (isSOP(tr) ? 'minterm' : 'maxterm');
  const targetValue = (tr) => (isSOP(tr) ? '1' : '0');

  // "A=1 → A, B=0 → B̄, C=– → skip"
  function literalMap(bits, tr) {
    return [...bits]
      .map((c, i) => {
        const v = tr.vars[i];
        if (c === '-') return `${v}: – → skip`;
        const comp = isSOP(tr) ? c === '0' : c === '1';
        return `${v}: ${c} → ${exprHTML(comp ? v + "'" : v)}`;
      })
      .join(' &nbsp;·&nbsp; ');
  }

  // Beat sequencer
  class Seq {
    constructor(intro) {
      this.beats = [{ caption: intro, active: [] }];
    }
    add(caption, active) {
      this.beats.push({ caption, active: active || [] });
      return this.beats.length - 1;
    }
  }

  // Column of terms grouped by number of 1s.
  function colTable(title, terms, dcs, o) {
    const groups = new Map();
    for (const t of terms) {
      if (!groups.has(t.ones)) groups.set(t.ones, []);
      groups.get(t.ones).push(t);
    }
    let h = `<table class="qm-table col-table"><thead><tr><th colspan="3">${title}</th></tr></thead><tbody>`;
    for (const [k, list] of groups) {
      h += `<tr class="grp"${o.groupOn ? on(o.groupOn(k, list)) : ''}><td colspan="3">${plural(k, 'one', 'ones')}</td></tr>`;
      for (const t of list) {
        h += `<tr data-k="${o.prefix}${t.id}"${o.rowAttrs ? o.rowAttrs(t) : ''}><td class="mins">${minsHTML(
          t.mins,
          dcs
        )}</td><td>${bitsHTML(t.bits)}</td><td class="tick">${o.tick ? o.tick(t) : ''}</td></tr>`;
      }
    }
    return h + '</tbody></table>';
  }

  // Prime implicant chart.
  function chartHTML(rows, cols, o) {
    o = o || {};
    let h = '<table class="qm-table chart"><thead><tr><th></th><th>Term</th>';
    for (const m of cols) h += `<th data-k="col${m}"${adds(o.headAdd ? o.headAdd(m) : [])}>${m}</th>`;
    h += '</tr></thead><tbody>';
    for (const p of rows) {
      h += `<tr data-k="row${p.label}"${o.rowOn ? on(o.rowOn(p)) : ''}${adds(o.rowAdd ? o.rowAdd(p) : [])}><td><b>${p.label}</b></td><td>${exprHTML(p.expr)}</td>`;
      for (const m of cols) {
        const has = p.covers.includes(m);
        h += `<td data-k="col${m}"${adds(o.cellAdd ? o.cellAdd(p, m, has) : [])}>${has ? '<span class="x">×</span>' : ''}</td>`;
      }
      h += '</tr>';
    }
    return h + '</tbody></table>';
  }

  function legend(items) {
    return '<div class="legend">' + items.map(([cls, text]) => `<span><i class="${cls}"></i>${text}</span>`).join('') + '</div>';
  }

  // ---------- steps ----------

  function stepTruth(tr) {
    const ones = new Set(tr.ones);
    const dcs = new Set(tr.dcs);
    const tv = targetValue(tr);
    const not = notation(tr);
    const val = (m) => (ones.has(m) ? '1' : dcs.has(m) ? 'X' : '0');
    const cls = (m) => (dcs.has(m) ? 'is-dc' : val(m) === tv ? 'is-target' : '');

    const s = new Seq(
      `<div class="notation">${isSOP(tr) ? not.sigma : not.pi}</div>An empty truth table. Keep scrolling and it fills in, one row at a time.`
    );
    const rowBeat = [];
    for (let m = 0; m < tr.size; m++) {
      const v = val(m);
      const note =
        v === 'X'
          ? " — a <b>don't-care</b>, we may use it"
          : v === tv
          ? ` — a <b>${targetWord(tr)}</b>, we must cover it`
          : '';
      rowBeat[m] = s.add(`<b>Row ${m}</b>: ${tr.vars.join('')} = ${bitsHTML(QM.toBits(m, tr.n))} → Y = <b>${v}</b>${note}`, ['r' + m]);
    }
    s.add(
      tr.trivial
        ? `Y has no ${isSOP(tr) ? '1s' : '0s'} at all — nothing to cover.`
        : `Done. We must cover the ${plural(tr.targets.length, 'row')} where Y = ${tv}: <b>${listText(tr.targets)}</b>.` +
            (tr.dcs.length ? ` Don't-cares we may use: <b>${listText(tr.dcs)}</b>.` : '')
    );

    let visual;
    if (tr.n <= 4) {
      visual = '<table class="qm-table truth"><thead><tr><th class="muted">#</th>';
      visual += tr.vars.map((v) => `<th>${v}</th>`).join('') + '<th class="out">Y</th></tr></thead><tbody>';
      for (let m = 0; m < tr.size; m++) {
        visual += `<tr class="${cls(m)}" data-k="r${m}"${on(rowBeat[m])}><td class="muted">${m}</td>`;
        visual += [...QM.toBits(m, tr.n)].map((c) => `<td>${c}</td>`).join('');
        visual += `<td class="out">${val(m)}</td></tr>`;
      }
      visual += '</tbody></table>';
    } else {
      visual = '<div class="tt-grid">';
      for (let m = 0; m < tr.size; m++) {
        visual += `<div class="tt-cell ${cls(m)}" data-k="r${m}"${on(rowBeat[m])}><span class="muted">${m}</span>${bitsHTML(
          QM.toBits(m, tr.n)
        )}<b>${val(m)}</b></div>`;
      }
      visual += '</div>';
    }
    visual += legend([['sw-target', `Y = ${tv} (must cover)`], ['sw-dc', "don't-care"]]);

    return {
      title: 'Start from the truth table',
      rule: isSOP(tr)
        ? `For a <b>sum of products</b> (SOP) we look at the rows where Y = <b>1</b> — the <i>minterms</i>. Rows marked <b>X</b> are <i>don't-cares</i>: we may treat them as 1 if that helps build bigger groups, but we never have to cover them.`
        : `For a <b>product of sums</b> (POS) we look at the rows where Y = <b>0</b> — the <i>maxterms</i>. The trick: run the exact same method on the 0s, then at the very end flip every product into a sum. Don't-cares (<b>X</b>) are wildcards here too.`,
      visual,
      beats: s.beats,
    };
  }

  function stepBinary(tr) {
    const dcs = new Set(tr.dcs);
    const all = [...tr.targets, ...tr.dcs].sort((a, b) => a - b);
    const s = new Seq(`We list every ${targetWord(tr)} and every don't-care in binary.`);
    let rows = '';
    for (const m of all) {
      const b = QM.toBits(m, tr.n);
      const k = [...b].filter((c) => c === '1').length;
      const name = dcs.has(m) ? `<span class="dc">d${m}</span>` : 'm' + m;
      const beat = s.add(`${name} → ${bitsHTML(b)} → <b>${plural(k, 'one', 'ones')}</b>`, ['b' + m]);
      rows += `<tr data-k="b${m}"${on(beat)}><td>${name}</td><td>${bitsHTML(b)}</td><td>${k}</td></tr>`;
    }
    s.add(`${plural(tr.targets.length, targetWord(tr))} + ${plural(tr.dcs.length, "don't-care")} = ${all.length} rows.`);
    return {
      title: `Write every ${targetWord(tr)} in binary`,
      rule: `Write each ${targetWord(tr)} we must cover, plus every don't-care, as a ${tr.n}-bit binary number (${tr.vars[0]} is the leftmost bit). Count the 1s in each — we need that next.`,
      visual: `<table class="qm-table"><thead><tr><th>Term</th><th>${tr.vars.join(' ')}</th><th># of 1s</th></tr></thead><tbody>${rows}</tbody></table>`,
      beats: s.beats,
    };
  }

  function stepGroup(tr) {
    const dcs = new Set(tr.dcs);
    const s = new Seq('Now we sort the same terms into groups by their number of 1s.');
    const beatOf = new Map();
    for (const t of tr.columns[0]) {
      beatOf.set(t.id, s.add(`${minsHTML(t.mins, dcs)} = ${bitsHTML(t.bits)} has ${plural(t.ones, 'one', 'ones')} → <b>group ${t.ones}</b>`, ['g' + t.id]));
    }
    const groupCount = new Set(tr.columns[0].map((t) => t.ones)).size;
    s.add(`${plural(groupCount, 'group')}. From now on we only compare <b>neighboring</b> groups.`);
    return {
      title: 'Group them by the number of 1s',
      rule: `Two terms can merge only if they differ in <b>exactly one bit</b> — so their counts of 1s differ by exactly one. Sort the terms into groups by their count of 1s; from now on only <b>neighboring</b> groups are compared.`,
      visual: colTable('Column 1 · single terms', tr.columns[0], dcs, {
        prefix: 'g',
        rowAttrs: (t) => on(beatOf.get(t.id)),
        groupOn: (k, list) => beatOf.get(list[0].id),
      }),
      beats: s.beats,
    };
  }

  function compareCaption(tr, a, b, pair, dcs, k) {
    const res = QM.combine(a.bits, b.bits);
    const diffs = [...a.bits].filter((c, i) => c !== b.bits[i]).length;
    const dashMismatch = [...a.bits].some((c, i) => (c === '-') !== (b.bits[i] === '-'));
    let verdict;
    if (res) {
      const pos = [...a.bits].findIndex((c, i) => c !== b.bits[i]);
      verdict = `<div class="cmp-res yes">Differ only in ${tr.vars[pos]} → ${bitsHTML(res)}${
        pair && pair.duplicate ? ' <span class="muted">— already written, skip</span>' : ' — <b>new term!</b>'
      }</div>`;
    } else if (dashMismatch) {
      verdict = `<div class="cmp-res no">✗ The dashes are in different places</div>`;
    } else {
      verdict = `<div class="cmp-res no">✗ Differ in ${diffs} bits</div>`;
    }
    return (
      `<div class="cmp-head">Group ${k} vs group ${k + 1}</div>` +
      `<div class="cmp"><div class="cmp-row"><span class="cmp-lab">${minsHTML(a.mins, dcs)}</span>${diffBitsHTML(a.bits, b.bits)}</div>` +
      `<div class="cmp-row"><span class="cmp-lab">${minsHTML(b.mins, dcs)}</span>${diffBitsHTML(b.bits, a.bits)}</div>${verdict}</div>`
    );
  }

  function stepRound(tr, r, i) {
    const dcs = new Set(tr.dcs);
    const left = tr.columns[r.from];
    const right = tr.columns[r.from + 1];
    const s = new Seq(
      `Column ${r.from + 1} is ready, column ${r.from + 2} is empty. Scroll to compare each term with every term of the next group — top to bottom.`
    );
    const pairMap = new Map(r.pairs.map((p) => [p.a.id + '_' + p.b.id, p]));
    const firstMerge = new Map();
    const madeAt = new Map();

    const groups = new Map();
    for (const t of left) {
      if (!groups.has(t.ones)) groups.set(t.ones, []);
      groups.get(t.ones).push(t);
    }
    for (const [k, A] of groups) {
      const B = groups.get(k + 1);
      if (!B) continue;
      for (const a of A) {
        for (const b of B) {
          const p = pairMap.get(a.id + '_' + b.id);
          const active = ['L' + a.id, 'L' + b.id];
          if (p) active.push('R' + p.result.id);
          const beat = s.add(compareCaption(tr, a, b, p, dcs, k), active);
          if (p) {
            if (!firstMerge.has(a.id)) firstMerge.set(a.id, beat);
            if (!firstMerge.has(b.id)) firstMerge.set(b.id, beat);
            if (!p.duplicate) madeAt.set(p.result.id, beat);
          }
        }
      }
    }
    const unchecked = left.filter((t) => !t.checked);
    const end = s.add(
      `No more pairs to compare. ${plural(r.pairs.length, 'merge')} produced ${plural(right.length, 'new term')}.` +
        (unchecked.length
          ? ` Terms with no ✓ get a <b>★</b> — they can't grow, so they're <b>prime implicants</b>.`
          : ' Every term got a ✓.'),
      unchecked.map((t) => 'L' + t.id)
    );

    const leftHTML = colTable(`Column ${r.from + 1}${r.from === 0 ? ' · single terms' : ` · groups of ${1 << r.from}`}`, left, dcs, {
      prefix: 'L',
      rowAttrs: (t) => adds(t.checked ? [[firstMerge.get(t.id), 'is-checked']] : [[end, 'is-unchecked']]),
      tick: (t) => (t.checked ? `<span class="ok"${on(firstMerge.get(t.id))}>✓</span>` : `<span class="star"${on(end)}>★</span>`),
    });
    const rightHTML = colTable(`Column ${r.from + 2} · groups of ${1 << (r.from + 1)}`, right, dcs, {
      prefix: 'R',
      rowAttrs: (t) => on(madeAt.get(t.id)),
      groupOn: (k, list) => Math.min(...list.map((t) => madeAt.get(t.id))),
    });

    return {
      title: `Combine neighbors — round ${i + 1}`,
      rule:
        i === 0
          ? `Take the first term of a group and compare it with every term of the next group, top to bottom. Then the second term, and so on. If two terms differ in exactly one bit they merge: copy the bits and put a dash <b>–</b> where they differ, and tick <b>✓</b> both. A merged term that's already written isn't written again.`
          : `Same rule, one level up. Now two terms may merge only if their dashes are in <b>the same places</b> and they differ in exactly one other bit. Each merge doubles the group size.`,
      split: true,
      visual: `<div class="cols"><div class="scroller">${leftHTML}</div><div class="arrow">→</div><div class="scroller">${rightHTML}</div></div>`,
      beats: s.beats,
    };
  }

  function stepPrimes(tr) {
    const dcs = new Set(tr.dcs);
    const s = new Seq(`Nothing merges anymore. Now we collect every ★ term from all the columns.`);
    let rows = '';
    for (const p of tr.primes) {
      const b = s.add(`<b>${p.label}</b> = ${bitsHTML(p.bits)} (from column ${p.col + 1})<div class="map">${literalMap(p.bits, tr)}</div>→ ${exprHTML(p.expr)}`, [
        'p' + p.label,
      ]);
      rows += `<tr data-k="p${p.label}"${on(b)}><td><b>${p.label}</b></td><td class="mins">${minsHTML(p.mins, dcs)}</td><td>${bitsHTML(
        p.bits
      )}</td><td>${exprHTML(p.expr)}</td><td class="muted">col ${p.col + 1}</td></tr>`;
    }
    s.add(
      `${plural(tr.primes.length, 'prime implicant')}.` +
        (tr.droppedDcOnly.length
          ? ` (${plural(tr.droppedDcOnly.length, 'group')} made only of don't-cares ${tr.droppedDcOnly.length === 1 ? 'was' : 'were'} dropped — it covers nothing we need.)`
          : '')
    );
    return {
      title: 'Collect the prime implicants',
      rule: `Every term that never got a ✓ is a <b>prime implicant</b> — a group that can't get any bigger. Only these can appear in the answer. Turn each into a ${
        isSOP(tr) ? 'product: 1 → the variable, 0 → its complement, – → leave it out' : 'sum: 0 → the variable, 1 → its complement, – → leave it out'
      }.`,
      visual: `<table class="qm-table"><thead><tr><th>Name</th><th>Covers</th><th>${tr.vars.join(
        ' '
      )}</th><th>Term</th><th class="muted">From</th></tr></thead><tbody>${rows}</tbody></table>`,
      beats: s.beats,
    };
  }

  function stepChart(tr) {
    const s = new Seq(`An empty chart: one column per ${targetWord(tr)} we must cover. Don't-cares get no column.`);
    const rowBeat = new Map();
    for (const p of tr.primes) {
      rowBeat.set(p, s.add(`<b>${p.label}</b> ${exprHTML(p.expr)} covers <b>${listText(p.covers)}</b> → put an × in those columns.`, ['row' + p.label]));
    }
    s.add(`Goal: pick the fewest rows so that every column has at least one ×.`);
    return {
      title: 'Build the prime implicant chart',
      rule: `One row per prime implicant, one column per ${targetWord(tr)} we must cover. Put an × where the implicant covers that ${targetWord(
        tr
      )}. Then we need the fewest rows that together put an × in every column.`,
      visual: chartHTML(tr.primes, tr.targets, { rowOn: (p) => rowBeat.get(p) }),
      beats: s.beats,
    };
  }

  function stepEssentials(tr) {
    const s = new Seq('Scan the columns from left to right. Look for a column with only one ×.');
    const foundAt = new Map(); // prime -> beat it became essential
    const singleAt = new Map(); // column -> beat
    for (const m of tr.targets) {
      const cov = tr.coverers.get(m);
      let cap;
      if (cov.length === 1) {
        const p = cov[0];
        if (foundAt.has(p)) cap = `Column <b>${m}</b>: only ${p.label} — already essential.`;
        else cap = `Column <b>${m}</b>: only <b>${p.label}</b> has an × → ${p.label} is <b>essential</b>!`;
        const b = s.add(cap, ['col' + m]);
        singleAt.set(m, b);
        if (!foundAt.has(p)) foundAt.set(p, b);
      } else {
        s.add(`Column <b>${m}</b>: ${cov.length} ×s (${cov.map((p) => p.label).join(', ')}) — no decision yet.`, ['col' + m]);
      }
    }
    const coverAt = new Map();
    for (const p of tr.essentials) {
      const b = s.add(`${p.label} is in the answer, so cross off every column it covers: <b>${listText(p.covers)}</b>.`, ['row' + p.label]);
      for (const m of p.covers) if (!coverAt.has(m)) coverAt.set(m, b);
    }
    s.add(
      tr.essentials.length
        ? tr.remaining.length
          ? `Essential: <b>${listText(tr.essentials.map((p) => p.label))}</b>. Still uncovered: <b>${listText(tr.remaining)}</b>.`
          : `Essential: <b>${listText(tr.essentials.map((p) => p.label))}</b> — and they cover every column!`
        : `No column has a single × — no essential implicants (a “cyclic” chart). We'll choose in the next step.`
    );
    return {
      title: 'Pick the essential prime implicants',
      rule: `A column with <b>exactly one ×</b> can only be covered by that one implicant, so it must be in the answer — it's <b>essential</b>. Take every essential implicant and cross off all the columns it covers.`,
      visual:
        chartHTML(tr.primes, tr.targets, {
          headAdd: (m) => [
            [singleAt.get(m), 'col-single'],
            [coverAt.get(m), 'col-covered'],
          ],
          rowAdd: (p) => [[foundAt.get(p), 'row-ess']],
          cellAdd: (p, m, has) => [
            [has && singleAt.has(m) ? singleAt.get(m) : undefined, 'x-single'],
            [coverAt.get(m), 'col-covered'],
          ],
        }) +
        legend([
          ['sw-single', 'single × → essential'],
          ['sw-ess', 'essential row'],
          ['sw-covered', 'column crossed off'],
        ]),
      beats: s.beats,
    };
  }

  function stepRemaining(tr) {
    const rule = `If the essentials cover everything, we're done choosing. Otherwise pick from the other implicants to cover what's left — fewest terms first, then fewest literals. The systematic way is <b>Petrick's method</b>: for each uncovered column write the sum of the implicants that cover it, multiply the sums, expand, and take the cheapest product.`;
    if (!tr.remaining.length) {
      const s = new Seq('The essential prime implicants already cover every column — there is no choice to make.');
      return { title: 'Anything left to cover?', rule, visual: '', beats: s.beats };
    }
    const pk = tr.petrick;
    const s = new Seq(`The chart that's left: uncovered columns <b>${listText(tr.remaining)}</b>, and the implicants that could cover them.`);
    let clauses = '';
    pk.clauses.forEach((c) => {
      const b = s.add(
        `Column <b>${c.m}</b> is covered by ${c.opts.map((p) => p.label).join(' or ')} → <b>(${c.opts.map((p) => p.label).join(' + ')})</b>`,
        ['col' + c.m]
      );
      clauses += `<span class="clause"${on(b)}>(${c.opts.map((p) => p.label).join(' + ')})</span>`;
    });

    let expand = '';
    const label = (st) => st.list.map((p) => p.label).join('·');
    if (pk.expanded) {
      const shown = pk.products.slice(0, 12);
      const bx = s.add('Multiply it out, and drop any product that contains a smaller one (X + XY = X).');
      let rows = '';
      shown.forEach((st, i) => {
        const b = s.add(`Option <b>${label(st)}</b>: ${plural(st.count, 'term')}, ${plural(st.literals, 'literal')}.`, ['opt' + i]);
        rows += `<tr data-k="opt${i}"${on(b)}${i === 0 ? '' : ''}><td>${st.list.map((p) => p.label).join(' · ')}</td><td>${st.count}</td><td>${st.literals}</td></tr>`;
      });
      const bb = s.add(
        `Cheapest: <b>${label(pk.best)}</b>.` +
          (pk.ties.length > 1 ? ` (${pk.ties.length - 1} other option${pk.ties.length > 2 ? 's are' : ' is'} just as cheap — any of them is minimal.)` : ''),
        ['opt0']
      );
      expand =
        `<div class="petrick-line"${on(bx)}><span class="muted">=</span> ${shown.map(label).join(' + ')}${pk.products.length > shown.length ? ' + …' : ''}</div>` +
        `<table class="qm-table options"><thead><tr><th>Option</th><th>Terms</th><th>Literals</th></tr></thead><tbody>${rows.replace(
          'data-k="opt0"',
          `data-k="opt0"${adds([[bb, 'row-ess']])}`
        )}</tbody></table>`;
    } else {
      const b = s.add(
        `This product is too big to expand by hand, so the page searched every option. Cheapest: <b>${label(pk.best)}</b> (${plural(pk.best.count, 'term')}, ${plural(
          pk.best.literals,
          'literal'
        )}).`
      );
      expand = `<p class="muted"${on(b)}>Too large to expand by hand — searched systematically. Best: <b>${label(pk.best)}</b></p>`;
    }
    return {
      title: 'Cover what is left',
      rule,
      visual: chartHTML(pk.candidates, tr.remaining) + `<div class="petrick"><div class="petrick-line">P = ${clauses}</div>${expand}</div>`,
      beats: s.beats,
    };
  }

  function stepFinal(tr) {
    const sop = isSOP(tr);
    const v = tr.verify;
    const s = new Seq(
      tr.trivial
        ? `Y is constant.`
        : `Translate each chosen implicant and ${sop ? 'OR the products' : 'AND the sums'} together.`
    );
    let rows = '';
    let expr = '';
    tr.selected.forEach((p, i) => {
      const b = s.add(`<b>${p.label}</b> = ${bitsHTML(p.bits)}<div class="map">${literalMap(p.bits, tr)}</div>→ ${exprHTML(p.expr)}`, ['f' + p.label]);
      rows += `<tr data-k="f${p.label}"${on(b)}><td><b>${p.label}</b></td><td>${bitsHTML(p.bits)}</td><td>${exprHTML(p.expr)}</td></tr>`;
      let piece = p.expr;
      if (!sop && tr.selected.length > 1 && piece.includes('+')) piece = '(' + piece + ')';
      const sep = i > 0 && sop ? ' + ' : '';
      expr += `<span${on(b)} data-k="f${p.label}">${exprHTML(sep + piece)}</span>`;
    });
    if (tr.trivial) expr = exprHTML(tr.expression);
    const vb = s.add(
      (v.ok ? `✓ Checked against all ${v.rowsChecked} rows of the truth table.` : `✗ Mismatch at row ${v.failedAt}.`) +
        (tr.trivial ? '' : ` ${plural(tr.selected.length, 'term')}, ${plural(tr.literalTotal, 'literal')}.`)
    );
    const alts =
      tr.alternatives && tr.alternatives.length
        ? `<p class="muted alts"${on(vb)}>Equally minimal: ${tr.alternatives.map((a) => exprHTML('Y = ' + a)).join(' &nbsp;or&nbsp; ')}</p>`
        : '';
    const check = `<div class="verify ${v.ok ? 'ok' : 'bad'}"${on(vb)}>${
      v.ok ? `✓ Checked against all ${v.rowsChecked} rows of the truth table (don't-cares skipped).` : `✗ Mismatch at row ${v.failedAt}.`
    }</div>`;
    return {
      title: `The minimal ${sop ? 'SOP' : 'POS'}`,
      rule: sop
        ? 'Turn each chosen implicant into a product (1 → variable, 0 → complement, – → skip) and OR them together.'
        : 'Turn each chosen implicant into a sum (0 → variable, 1 → complement, – → skip — the opposite of SOP, because we grouped the zeros) and AND them together.',
      visual:
        `<div class="result">${exprHTML('Y = ')}${expr}</div>` +
        (rows ? `<table class="qm-table"><thead><tr><th></th><th>${tr.vars.join(' ')}</th><th>Term</th></tr></thead><tbody>${rows}</tbody></table>` : '') +
        alts +
        check,
      beats: s.beats,
      final: true,
    };
  }

  function buildSteps(tr) {
    if (tr.trivial) return [stepTruth(tr), stepFinal(tr)];
    const steps = [stepTruth(tr), stepBinary(tr), stepGroup(tr)];
    tr.rounds.forEach((r, i) => {
      if (r.produced.length) steps.push(stepRound(tr, r, i));
    });
    steps.push(stepPrimes(tr), stepChart(tr), stepEssentials(tr), stepRemaining(tr), stepFinal(tr));
    return steps;
  }

  // ---------- DOM ----------

  function renderSteps(container, tr) {
    container.innerHTML = '';
    const steps = buildSteps(tr);
    steps.forEach((s, i) => {
      const sec = document.createElement('section');
      sec.className = 'pin' + (s.final ? ' pin-final' : '');
      sec.innerHTML = `
        <div class="stage">
          <div class="stage-text">
            <div class="kicker">Step ${i + 1} of ${steps.length}</div>
            <h3>${s.title}</h3>
            <div class="rule"><div class="label">The rule</div><p>${s.rule}</p></div>
            <div class="now">
              <div class="label">Now <span class="beat-count"></span></div>
              <div class="now-body"></div>
              <div class="progress"><i></i></div>
            </div>
          </div>
          <div class="visual ${s.split ? 'split' : 'scroller'}">${s.visual || '<div class="empty-visual">✓</div>'}</div>
        </div>`;
      container.appendChild(sec);
      Scrolly.register(sec, s.beats);
    });
    return steps.length;
  }

  root.QMRender = { renderSteps, notation, exprHTML, bitsHTML };
})(window);
