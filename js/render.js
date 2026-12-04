/*
 * Builds one continuous "workspace" per walkthrough.
 *
 * Layout:  [ explanation ] [ READING panel ] [ WRITING panel ]
 * Each step names a source panel (what we read) and a target panel (what we write).
 * When a step ends, its target slides left and becomes the next step's source,
 * staying at the same height, while the new target slides in on the right.
 *
 * Beats are global for the whole walkthrough; elements declare
 *   data-on="b"         visible from beat b
 *   data-add="b:cls"    class added from beat b
 *   data-k="key"        can be highlighted ("active") by a beat
 */
(function (root) {
  'use strict';

  // ---------- formatting helpers ----------

  // Bits; with `key`, each bit gets its own highlight key (key + 'b' + position).
  function bitsHTML(bits, key) {
    return (
      '<span class="bits">' +
      [...bits]
        .map((c, i) => {
          const ch = c === '-' ? '<span class="dash">–</span>' : c;
          return key ? `<span class="bit" data-k="${key}b${i}">${ch}</span>` : ch;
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

  function literalMap(bits, tr, sop) {
    return [...bits]
      .map((c, i) => {
        const v = tr.vars[i];
        if (c === '-') return `${v}: – skip`;
        const comp = sop ? c === '0' : c === '1';
        return `${v}: ${c}→${exprHTML(comp ? v + "'" : v)}`;
      })
      .join(' · ');
  }

  function groupMap(terms) {
    const g = new Map();
    for (const t of terms) {
      if (!g.has(t.ones)) g.set(t.ones, []);
      g.get(t.ones).push(t);
    }
    return g;
  }

  function legend(items) {
    return '<div class="legend">' + items.map(([cls, text]) => `<span><i class="${cls}"></i>${text}</span>`).join('') + '</div>';
  }

  // ---------- the walkthrough ----------

  function buildFlow(tr) {
    const sop = tr.form === 'SOP';
    const word = sop ? 'minterm' : 'maxterm';
    const tv = sop ? '1' : '0';
    const dcSet = new Set(tr.dcs);
    const onesSet = new Set(tr.ones);
    const val = (m) => (onesSet.has(m) ? '1' : dcSet.has(m) ? 'X' : '0');

    const steps = [];
    const beats = [];
    let cur = -1;
    const step = (def, intro) => {
      steps.push(def);
      cur = steps.length - 1;
      return beat(intro, [], 3);
    };
    const beat = (caption, active, len) => {
      beats.push({ caption, active: active || [], step: cur, len: len || 1 });
      return beats.length - 1;
    };

    // Beat numbers remembered for building the panels afterwards.
    const K = {
      tt: [], bin: {}, row: {}, check: {}, star: {}, pi: {}, chartRow: {},
      single: {}, found: new Map(), coverP: new Map(), coverCol: {},
      clause: [], opt: [], fin: {},
    };

    // ---- Step 1: function -> truth table
    const listed = sop ? onesSet : new Set(tr.zeros);
    const listName = sop ? 'Σm' : 'ΠM';
    step(
      {
        title: 'Fill in the truth table',
        rule: sop
          ? `For a <b>sum of products</b> (SOP) we care about the rows where Y = <b>1</b> — the <i>minterms</i>. Rows in d(…) are <i>don't-cares</i> (X): we may treat them as 1 if that helps build bigger groups, but we never have to cover them.`
          : `For a <b>product of sums</b> (POS) we care about the rows where Y = <b>0</b> — the <i>maxterms</i>. The trick: run the same method on the 0s, then at the end flip every product into a sum. Don't-cares (X) are wildcards here too.`,
        source: 'fn',
        target: 'tt',
      },
      `Read the function on the left and fill in the truth table, one row at a time.`
    );
    for (let m = 0; m < tr.size; m++) {
      const act = ['tt-r' + m];
      let why;
      if (dcSet.has(m)) {
        why = `${m} is in d(…) → <b>X</b>, a don't-care`;
        act.push('fn-' + m);
      } else if (listed.has(m)) {
        why = `${m} is in ${listName}(…) → Y = <b>${tv}</b>`;
        act.push('fn-' + m);
      } else {
        why = `${m} isn't listed → Y = <b>${sop ? '0' : '1'}</b>`;
      }
      K.tt[m] = beat(`<b>Row ${m}</b> ${bitsHTML(QM.toBits(m, tr.n))}: ${why}`, act);
    }
    beat(
      tr.trivial
        ? `Y has no ${sop ? '1s' : '0s'} — there is nothing to cover.`
        : `Done. Highlighted: the ${plural(tr.targets.length, 'row')} where Y = ${tv}, which we must cover.`
    );

    if (!tr.trivial) {
      // ---- Step 2: truth table -> binary list
      const all = [...tr.targets, ...tr.dcs].sort((a, b) => a - b);
      step(
        {
          title: `List every ${word} in binary`,
          rule: `Go down the truth table. Every row we must cover (Y = ${tv}) and every don't-care (X) goes into the list, written as a ${tr.n}-bit binary number. Count its 1s — we need that next.`,
          source: 'tt',
          target: 'bin',
        },
        `Go down the truth table and copy the rows we need.`
      );
      for (const m of all) {
        const b = QM.toBits(m, tr.n);
        const k = [...b].filter((c) => c === '1').length;
        const name = dcSet.has(m) ? `<span class="dc">d${m}</span>` : 'm' + m;
        K.bin[m] = beat(`Row ${m} has Y = ${val(m)} → ${name} = ${bitsHTML(b)}, ${plural(k, 'one', 'ones')}`, ['tt-r' + m, 'bin-' + m]);
      }
      beat(`${plural(all.length, 'term')} to work with.`);

      // ---- Step 3: binary list -> grouped column 1
      step(
        {
          title: 'Group them by the number of 1s',
          rule: `Two terms can merge only if they differ in <b>exactly one bit</b> — so their counts of 1s differ by exactly one. Sort the terms into groups by their count of 1s; from now on we only compare <b>neighboring</b> groups.`,
          source: 'bin',
          target: 'c0',
        },
        `Move each term into the group for its number of 1s.`
      );
      for (const t of tr.columns[0]) {
        K.row[t.id] = beat(`${minsHTML(t.mins, dcSet)} has ${plural(t.ones, 'one', 'ones')} → group ${t.ones}`, ['bin-' + t.mins[0], 't' + t.id]);
      }
      beat(`${plural(groupMap(tr.columns[0]).size, 'group')}. This is column 1.`);

      // ---- Combining rounds
      tr.rounds.forEach((r, i) => {
        if (!r.produced.length) return;
        const left = tr.columns[r.from];
        step(
          {
            title: `Combine neighbors — round ${i + 1}`,
            rule:
              i === 0
                ? `Take the first term of a group and compare it with every term of the next group, top to bottom; then the second term, and so on. If two terms differ in exactly one bit they merge: copy the bits with a dash <b>–</b> where they differ, and tick <b>✓</b> both. A term that's already written isn't written again.`
                : `Same rule, one level up. Now two terms may merge only if their dashes are in <b>the same places</b> and they differ in exactly one other bit. Each merge doubles the group size.`,
            source: 'c' + r.from,
            target: 'c' + (r.from + 1),
          },
          `Compare neighboring groups in column ${r.from + 1}, top to bottom, and write the merges into column ${r.from + 2}.`
        );
        const pairMap = new Map(r.pairs.map((p) => [p.a.id + '_' + p.b.id, p]));
        const groups = groupMap(left);
        for (const [k, A] of groups) {
          const B = groups.get(k + 1);
          if (!B) continue;
          for (const a of A) {
            for (const b of B) {
              const p = pairMap.get(a.id + '_' + b.id);
              const diffs = [];
              for (let x = 0; x < tr.n; x++) if (a.bits[x] !== b.bits[x]) diffs.push(x);
              const act = ['t' + a.id, 't' + b.id];
              diffs.forEach((x) => act.push(`t${a.id}b${x}`, `t${b.id}b${x}`));
              let cap = `<b>${minsHTML(a.mins, dcSet)}</b> vs <b>${minsHTML(b.mins, dcSet)}</b>: `;
              if (p) {
                act.push('t' + p.result.id);
                cap += `differ only in ${tr.vars[diffs[0]]} → ${bitsHTML(p.result.bits)} ${p.duplicate ? '— already written' : '— <b>new term</b>'}`;
              } else {
                const dashMismatch = diffs.some((x) => a.bits[x] === '-' || b.bits[x] === '-');
                cap += dashMismatch ? '✗ dashes in different places' : `✗ differ in ${diffs.length} bits`;
              }
              const bt = beat(cap, act);
              if (p) {
                if (K.check[a.id] === undefined) K.check[a.id] = bt;
                if (K.check[b.id] === undefined) K.check[b.id] = bt;
                if (!p.duplicate) K.row[p.result.id] = bt;
              }
            }
          }
        }
        const unchecked = left.filter((t) => !t.checked);
        const end = beat(
          unchecked.length
            ? `Column ${r.from + 1} is done. Terms with no ✓ get a ★ — they can't grow, so they're <b>prime implicants</b>.`
            : `Column ${r.from + 1} is done — every term got a ✓.`,
          unchecked.map((t) => 't' + t.id)
        );
        unchecked.forEach((t) => (K.star[t.id] = end));
      });

      // ---- Prime implicants
      const piIntro = step(
        {
          title: 'Collect the prime implicants',
          rule: `Every term that never got a ✓ (★) is a <b>prime implicant</b> — a group that can't get any bigger. Only these can appear in the answer. Turn each into a ${
            sop ? 'product: 1 → the variable, 0 → its complement, – → leave it out' : 'sum: 0 → the variable, 1 → its complement, – → leave it out'
          }.`,
          source: 'stars',
          target: 'pi',
        },
        `Nothing merges anymore. Collect every ★ from all the columns.`
      );
      tr.columns[tr.columns.length - 1].forEach((t) => {
        if (K.star[t.id] === undefined) K.star[t.id] = piIntro;
      });
      for (const p of tr.primes) {
        K.pi[p.label] = beat(`<b>${p.label}</b> = ${bitsHTML(p.bits)} → ${exprHTML(p.expr)}<div class="map">${literalMap(p.bits, tr, sop)}</div>`, [
          's' + p.id,
          'pi-' + p.label,
        ]);
      }
      beat(
        `${plural(tr.primes.length, 'prime implicant')}.` +
          (tr.droppedDcOnly.length ? ` (${plural(tr.droppedDcOnly.length, '★ group')} made only of don't-cares ${tr.droppedDcOnly.length === 1 ? 'is' : 'are'} dropped.)` : '')
      );

      // ---- Chart
      step(
        {
          title: 'Build the prime implicant chart',
          rule: `One row per prime implicant, one column per ${word} we must cover (don't-cares get no column). Put an × where the implicant covers that ${word}. Goal: the fewest rows that put an × in every column.`,
          source: 'pi',
          target: 'chart',
        },
        `Copy each prime implicant into the chart and mark what it covers.`
      );
      for (const p of tr.primes) {
        K.chartRow[p.label] = beat(`<b>${p.label}</b> covers ${listText(p.covers)} → × in those columns`, ['pi-' + p.label, 'ch-r' + p.label]);
      }
      beat(`Now: which rows do we need?`);

      // ---- Essentials
      step(
        {
          title: 'Find the essential prime implicants',
          rule: `A column with <b>exactly one ×</b> can only be covered by that one implicant, so it must be in the answer — it's <b>essential</b>. Take every essential implicant and cross off all the columns it covers.`,
          source: 'chart',
          target: 'ess',
        },
        `Scan the chart's columns from left to right, looking for a single ×.`
      );
      for (const m of tr.targets) {
        const cov = tr.coverers.get(m);
        if (cov.length === 1) {
          const p = cov[0];
          const known = K.found.has(p);
          const b = beat(
            known ? `Column ${m}: only ${p.label} — already essential.` : `Column ${m}: only <b>${p.label}</b> has an × → <b>essential</b>`,
            ['ch-c' + m, ...(known ? [] : ['ess-' + p.label])]
          );
          K.single[m] = b;
          if (!known) K.found.set(p, { beat: b, col: m });
        } else {
          beat(`Column ${m}: ${cov.length} ×s (${cov.map((p) => p.label).join(', ')}) — no decision.`, ['ch-c' + m]);
        }
      }
      for (const p of tr.essentials) {
        const b = beat(`${p.label} is in the answer → cross off columns ${listText(p.covers)}.`, ['ch-r' + p.label, 'ess-' + p.label]);
        K.coverP.set(p, b);
        p.covers.forEach((m) => {
          if (K.coverCol[m] === undefined) K.coverCol[m] = b;
        });
      }
      K.essSummary = beat(
        tr.essentials.length
          ? tr.remaining.length
            ? `Still uncovered: <b>${listText(tr.remaining)}</b>.`
            : `The essentials cover every column!`
          : `No column has a single × — a “cyclic” chart. We choose in the next step.`
      );

      // ---- Remaining
      const pk = tr.petrick;
      step(
        {
          title: tr.remaining.length ? 'Cover what is left' : 'Anything left to cover?',
          rule: `If the essentials cover everything, we're done choosing. Otherwise pick from the other implicants to cover what's left — fewest terms first, then fewest literals. The systematic way is <b>Petrick's method</b>: for each uncovered column write the sum of implicants that cover it, multiply, expand, and take the cheapest product.`,
          source: 'chart',
          target: 'pet',
        },
        tr.remaining.length
          ? `Uncovered columns: <b>${listText(tr.remaining)}</b>.`
          : `Nothing! The essential implicants already cover every column.`
      );
      if (tr.remaining.length) {
        const label = (st) => st.list.map((p) => p.label).join('·');
        pk.clauses.forEach((c, i) => {
          const names = c.opts.map((p) => p.label);
          K.clause[i] = beat(`Column ${c.m} can be covered by ${names.join(' or ')} → (${names.join(' + ')})`, [
            'ch-c' + c.m,
            'cl-' + i,
            ...c.opts.map((p) => 'ch-r' + p.label),
          ]);
        });
        if (pk.expanded) {
          K.expand = beat(`Multiply out, dropping any product that contains a smaller one (X + XY = X).`);
          pk.products.slice(0, 12).forEach((st, i) => {
            K.opt[i] = beat(`Option ${label(st)}: ${plural(st.count, 'term')}, ${plural(st.literals, 'literal')}`, ['opt' + i]);
          });
        } else {
          K.expand = beat(`Too big to expand by hand — the page searched every option systematically.`);
        }
        K.best = beat(
          `Cheapest: <b>${label(pk.best)}</b>.` + (pk.ties.length > 1 ? ` Other options are just as cheap — any of them is minimal.` : ''),
          ['opt0', ...pk.best.list.map((p) => 'ch-r' + p.label)]
        );
      }
    }

    // ---- Final
    step(
      {
        title: `The minimal ${sop ? 'SOP' : 'POS'}`,
        rule: sop
          ? 'Turn each chosen implicant into a product (1 → variable, 0 → complement, – → skip) and OR them together.'
          : 'Turn each chosen implicant into a sum (0 → variable, 1 → complement, – → skip — the opposite of SOP, because we grouped the zeros) and AND them together.',
        source: tr.trivial ? 'tt' : 'chart',
        target: 'final',
      },
      tr.trivial ? `Y is constant.` : `Take the chosen rows and write the answer.`
    );
    for (const p of tr.selected) {
      K.fin[p.label] = beat(`<b>${p.label}</b> = ${bitsHTML(p.bits)} → ${exprHTML(p.expr)}<div class="map">${literalMap(p.bits, tr, sop)}</div>`, [
        'ch-r' + p.label,
        'fin-' + p.label,
      ]);
    }
    K.verify = beat(
      tr.verify.ok
        ? `✓ Checked against all ${tr.verify.rowsChecked} rows of the truth table.`
        : `✗ Mismatch at row ${tr.verify.failedAt}.`
    );

    return { steps, beats, panels: buildPanels(tr, K, steps) };
  }

  // ---------- panels ----------

  function colTable(terms, dcSet, o) {
    let h = '<table class="qm-table col-table"><tbody>';
    for (const [k, list] of groupMap(terms)) {
      const firstOn = o.rowOn ? Math.min(...list.map((t) => o.rowOn(t))) : undefined;
      h += `<tr class="grp"${on(firstOn)}><td colspan="3">${plural(k, 'one', 'ones')}</td></tr>`;
      for (const t of list) {
        const key = o.prefix + t.id;
        h += `<tr data-k="${key}"${o.rowOn ? on(o.rowOn(t)) : ''}${o.rowAttrs ? o.rowAttrs(t) : ''}><td class="mins">${minsHTML(
          t.mins,
          dcSet
        )}</td><td>${bitsHTML(t.bits, o.bitKeys ? key : null)}</td><td class="tick">${o.tick ? o.tick(t) : ''}</td></tr>`;
      }
    }
    return h + '</tbody></table>';
  }

  function buildPanels(tr, K, steps) {
    const sop = tr.form === 'SOP';
    const tv = sop ? '1' : '0';
    const dcSet = new Set(tr.dcs);
    const onesSet = new Set(tr.ones);
    const val = (m) => (onesSet.has(m) ? '1' : dcSet.has(m) ? 'X' : '0');
    const cls = (m) => (dcSet.has(m) ? 'is-dc' : val(m) === tv ? 'is-target' : '');
    const panels = [];
    const add = (id, title, html) => panels.push({ id, title, html });

    // The function
    const num = (m) => `<span class="fn-num" data-k="fn-${m}">${m}</span>`;
    const main = sop ? `Σm(${tr.ones.map(num).join(', ')})` : `ΠM(${tr.zeros.map(num).join(', ')})`;
    const d = tr.dcs.length ? ` + d(${tr.dcs.map(num).join(', ')})` : '';
    add(
      'fn',
      'The function',
      `<div class="fn-card"><div class="fn-big">Y(${tr.vars.join(',')}) =<br>${main}${d}</div>
       <p class="muted">${sop ? 'Σm lists the rows where Y = 1' : 'ΠM lists the rows where Y = 0'}${
        tr.dcs.length ? ", d lists the don't-cares" : ''
      }. Every other row is ${sop ? '0' : '1'}.</p></div>`
    );

    // Truth table
    let tt;
    if (tr.n <= 4) {
      tt = '<table class="qm-table truth"><thead><tr><th class="muted">#</th>' + tr.vars.map((v) => `<th>${v}</th>`).join('') + '<th class="out">Y</th></tr></thead><tbody>';
      for (let m = 0; m < tr.size; m++) {
        tt += `<tr class="${cls(m)}" data-k="tt-r${m}"${on(K.tt[m])}><td class="muted">${m}</td>${[...QM.toBits(m, tr.n)]
          .map((c) => `<td>${c}</td>`)
          .join('')}<td class="out">${val(m)}</td></tr>`;
      }
      tt += '</tbody></table>';
    } else {
      tt = '<div class="tt-grid">';
      for (let m = 0; m < tr.size; m++) {
        tt += `<div class="tt-cell ${cls(m)}" data-k="tt-r${m}"${on(K.tt[m])}><span class="muted">${m}</span>${bitsHTML(QM.toBits(m, tr.n))}<b>${val(m)}</b></div>`;
      }
      tt += '</div>';
    }
    add('tt', 'Truth table', tt + legend([['sw-target', `Y = ${tv} (must cover)`], ['sw-dc', "don't-care"]]));

    if (!tr.trivial) {
      // Binary list
      const all = [...tr.targets, ...tr.dcs].sort((a, b) => a - b);
      let bin = `<table class="qm-table"><thead><tr><th>Term</th><th>${tr.vars.join(' ')}</th><th>1s</th></tr></thead><tbody>`;
      for (const m of all) {
        const b = QM.toBits(m, tr.n);
        bin += `<tr data-k="bin-${m}"${on(K.bin[m])}><td>${dcSet.has(m) ? `<span class="dc">d${m}</span>` : 'm' + m}</td><td>${bitsHTML(b)}</td><td>${
          [...b].filter((c) => c === '1').length
        }</td></tr>`;
      }
      add('bin', `${sop ? 'Minterms' : 'Maxterms'} in binary`, bin + '</tbody></table>');

      // Columns
      tr.columns.forEach((col, i) => {
        add(
          'c' + i,
          `Column ${i + 1} · ${i === 0 ? 'single terms' : `groups of ${1 << i}`}`,
          colTable(col, dcSet, {
            prefix: 't',
            bitKeys: true,
            rowOn: (t) => K.row[t.id],
            rowAttrs: (t) => adds([[K.check[t.id], 'is-checked'], [K.star[t.id], 'is-unchecked']]),
            tick: (t) =>
              (K.check[t.id] !== undefined ? `<span class="ok"${on(K.check[t.id])}>✓</span>` : '') +
              (K.star[t.id] !== undefined ? `<span class="star"${on(K.star[t.id])}>★</span>` : ''),
          })
        );
      });

      // All columns, for collecting the stars
      let stars = '';
      tr.columns.forEach((col, i) => {
        stars += `<div class="stack-title">Column ${i + 1}</div>` +
          colTable(col, dcSet, {
            prefix: 's',
            rowAttrs: (t) => (t.checked ? ' class="is-checked"' : ' class="is-unchecked"'),
            tick: (t) => (t.checked ? '<span class="ok">✓</span>' : '<span class="star">★</span>'),
          });
      });
      add('stars', 'All columns · ★ = never merged', stars);

      // Prime implicants
      let pi = `<table class="qm-table"><thead><tr><th></th><th>Covers</th><th>${tr.vars.join(' ')}</th><th>Term</th></tr></thead><tbody>`;
      for (const p of tr.primes) {
        pi += `<tr data-k="pi-${p.label}"${on(K.pi[p.label])}><td><b>${p.label}</b></td><td class="mins">${minsHTML(p.mins, dcSet)}</td><td>${bitsHTML(
          p.bits
        )}</td><td>${exprHTML(p.expr)}</td></tr>`;
      }
      add('pi', 'Prime implicants', pi + '</tbody></table>');

      // Chart
      const chosen = new Set(tr.chosen);
      let ch = '<table class="qm-table chart"><thead><tr><th></th><th>Term</th>';
      for (const m of tr.targets) ch += `<th data-k="ch-c${m}"${adds([[K.single[m], 'col-single'], [K.coverCol[m], 'col-covered']])}>${m}</th>`;
      ch += '</tr></thead><tbody>';
      for (const p of tr.primes) {
        const f = K.found.get(p);
        ch += `<tr data-k="ch-r${p.label}"${on(K.chartRow[p.label])}${adds([
          [f && f.beat, 'row-ess'],
          [chosen.has(p) ? K.best : undefined, 'row-chosen'],
        ])}><td><b>${p.label}</b></td><td>${exprHTML(p.expr)}</td>`;
        for (const m of tr.targets) {
          const has = p.covers.includes(m);
          ch += `<td data-k="ch-c${m}"${adds([[has ? K.single[m] : undefined, 'x-single'], [K.coverCol[m], 'col-covered']])}>${has ? '<span class="x">×</span>' : ''}</td>`;
        }
        ch += '</tr>';
      }
      ch += '</tbody></table>';
      add(
        'chart',
        'Prime implicant chart',
        ch + legend([['sw-single', 'single ×'], ['sw-ess', 'essential'], ['sw-chosen', 'chosen'], ['sw-covered', 'crossed off']])
      );

      // Essentials
      let ess = '<table class="qm-table"><thead><tr><th></th><th>Term</th><th>Why</th><th>Crosses off</th></tr></thead><tbody>';
      for (const p of tr.essentials) {
        const f = K.found.get(p);
        ess += `<tr data-k="ess-${p.label}"${on(f.beat)}><td><b>${p.label}</b></td><td>${exprHTML(p.expr)}</td><td>only × in column ${f.col}</td><td><span${on(
          K.coverP.get(p)
        )}>${listText(p.covers)}</span></td></tr>`;
      }
      ess += '</tbody></table>';
      if (!tr.essentials.length) ess = '';
      ess += `<p class="panel-note"${on(K.essSummary)}>${
        tr.essentials.length
          ? tr.remaining.length
            ? `Still uncovered: <b>${listText(tr.remaining)}</b>`
            : '✓ Every column is covered.'
          : 'No essential prime implicants.'
      }</p>`;
      add('ess', 'Essential prime implicants', ess);

      // Petrick
      const pk = tr.petrick;
      let pet;
      if (!tr.remaining.length) {
        pet = '<div class="big-check">✓</div><p class="panel-note">Nothing left to choose.</p>';
      } else {
        const label = (st) => st.list.map((p) => p.label).join('·');
        pet = `<div class="petrick-line">P = ${pk.clauses
          .map((c, i) => `<span class="clause" data-k="cl-${i}"${on(K.clause[i])}>(${c.opts.map((p) => p.label).join(' + ')})</span>`)
          .join('')}</div>`;
        if (pk.expanded) {
          const shown = pk.products.slice(0, 12);
          pet += `<div class="petrick-line"${on(K.expand)}>= ${shown.map(label).join(' + ')}${pk.products.length > shown.length ? ' + …' : ''}</div>`;
          pet += `<table class="qm-table"><thead><tr><th>Option</th><th>Terms</th><th>Literals</th></tr></thead><tbody>`;
          shown.forEach((st, i) => {
            pet += `<tr data-k="opt${i}"${on(K.opt[i])}${adds([[i === 0 ? K.best : undefined, 'row-chosen']])}><td>${st.list
              .map((p) => p.label)
              .join(' · ')}</td><td>${st.count}</td><td>${st.literals}</td></tr>`;
          });
          pet += '</tbody></table>';
        } else {
          pet += `<p class="panel-note"${on(K.expand)}>Too large to expand by hand.</p><p class="panel-note"${on(K.best)}>Best: <b>${label(pk.best)}</b></p>`;
        }
      }
      add('pet', "Petrick's method", pet);
    }

    // Final
    let expr = '';
    let rows = '';
    tr.selected.forEach((p, i) => {
      let piece = p.expr;
      if (!sop && tr.selected.length > 1 && piece.includes('+')) piece = '(' + piece + ')';
      expr += `<span data-k="fin-${p.label}"${on(K.fin[p.label])}>${exprHTML((i > 0 && sop ? ' + ' : '') + piece)}</span>`;
      rows += `<tr data-k="fin-${p.label}"${on(K.fin[p.label])}><td><b>${p.label}</b></td><td>${bitsHTML(p.bits)}</td><td>${exprHTML(p.expr)}</td></tr>`;
    });
    if (tr.trivial) expr = exprHTML(tr.expression);
    const alts =
      tr.alternatives && tr.alternatives.length
        ? `<p class="muted alts"${on(K.verify)}>Equally minimal: ${tr.alternatives.map((a) => exprHTML('Y = ' + a)).join(' or ')}</p>`
        : '';
    add(
      'final',
      'Result',
      `<div class="result">${exprHTML('Y = ')}${expr}</div>` +
        (rows ? `<table class="qm-table"><tbody>${rows}</tbody></table>` : '') +
        alts +
        `<div class="verify ${tr.verify.ok ? 'ok' : 'bad'}"${on(K.verify)}>${
          tr.verify.ok
            ? `✓ Checked against all ${tr.verify.rowsChecked} rows of the truth table${tr.selected.length ? ` · ${plural(tr.selected.length, 'term')}, ${plural(tr.literalTotal, 'literal')}` : ''}`
            : `✗ Mismatch at row ${tr.verify.failedAt}`
        }</div>`
    );

    // Only keep panels that some step actually uses.
    const used = new Set(steps.flatMap((s) => [s.source, s.target]));
    return panels.filter((p) => used.has(p.id));
  }

  // ---------- DOM ----------

  function renderFlow(container, tr) {
    container.innerHTML = '';
    const flow = buildFlow(tr);
    const n = flow.steps.length;
    const sec = document.createElement('section');
    sec.className = 'flow';
    sec.innerHTML = `
      <div class="workspace">
        <div class="text-col">
          ${flow.steps
            .map(
              (s, i) => `
            <div class="tblock t-next" data-step="${i}">
              <div class="kicker">Step ${i + 1} of ${n} <span class="beat-count"></span></div>
              <div class="t-head"><h3>${s.title}</h3><button type="button" class="rule-toggle" aria-expanded="false">Rule</button></div>
              <div class="rule">${s.rule}</div>
              <div class="hint"></div>
              <div class="progress"><i></i></div>
            </div>`
            )
            .join('')}
        </div>
        <div class="panels">
          ${flow.panels
            .map(
              (p) => `
            <div class="panel p-in" data-panel="${p.id}">
              <div class="panel-head">
                <span class="panel-tag"><span class="tag-read">Reading</span><span class="tag-write">Writing</span></span>
                <span class="panel-title">${p.title}</span>
              </div>
              <div class="panel-body scroller"><div class="panel-inner">${p.html}</div></div>
            </div>`
            )
            .join('')}
        </div>
      </div>`;
    // phones: the rule is collapsed after a step's first beat; this re-opens it
    sec.addEventListener('click', (e) => {
      const b = e.target.closest('.rule-toggle');
      if (!b) return;
      const open = b.closest('.tblock').classList.toggle('rule-open');
      b.setAttribute('aria-expanded', String(open));
      b.textContent = open ? 'Hide rule' : 'Rule';
    });
    container.appendChild(sec);
    Scrolly.register(sec, flow);
  }

  root.QMRender = { renderFlow, notation, exprHTML, bitsHTML };
})(window);
