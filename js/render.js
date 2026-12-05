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
    return ltr(mins.map((m) => (dcSet.has(m) ? `<span class="dc">d${m}</span>` : m)).join(', '));
  }

  const t = (...a) => I18N.t(...a);
  // lists and labels are pinned left-to-right so Hebrew text never reverses them
  const ltr = (x) => `<bdi dir="ltr">${x}</bdi>`;
  const listText = (arr) => ltr(arr.length ? arr.join(', ') : '—');
  const labels = (list, sep) => ltr(list.map((p) => p.label).join(sep || ', '));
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
        if (c === '-') return t('r.skip', v);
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
        title: t('r.tt.title'),
        rule: t(sop ? 'r.tt.rule.sop' : 'r.tt.rule.pos'),
        source: 'fn',
        target: 'tt',
      },
      t('r.tt.intro')
    );
    for (let m = 0; m < tr.size; m++) {
      const act = ['tt-r' + m];
      let why;
      if (dcSet.has(m)) {
        why = t('r.tt.whyDc', m);
        act.push('fn-' + m);
      } else if (listed.has(m)) {
        why = t('r.tt.whyListed', m, listName, tv);
        act.push('fn-' + m);
      } else {
        why = t('r.tt.whyNot', m, sop ? '0' : '1');
      }
      K.tt[m] = beat(t('r.tt.row', m, bitsHTML(QM.toBits(m, tr.n)), why), act);
    }
    beat(
      tr.trivial ? t('r.tt.trivial', sop) : t('r.tt.done', tr.targets.length, tv)
    );

    if (!tr.trivial) {
      // ---- Step 2: truth table -> binary list
      const all = [...tr.targets, ...tr.dcs].sort((a, b) => a - b);
      step(
        {
          title: t('r.bin.title', sop),
          rule: t('r.bin.rule', tv, tr.n),
          source: 'tt',
          target: 'bin',
        },
        t('r.bin.intro')
      );
      for (const m of all) {
        const b = QM.toBits(m, tr.n);
        const k = [...b].filter((c) => c === '1').length;
        const name = dcSet.has(m) ? `<span class="dc">d${m}</span>` : 'm' + m;
        K.bin[m] = beat(t('r.bin.row', m, val(m), name, bitsHTML(b), k), ['tt-r' + m, 'bin-' + m]);
      }
      beat(t('r.bin.done', all.length));

      // ---- Step 3: binary list -> grouped column 1
      step(
        {
          title: t('r.grp.title'),
          rule: t('r.grp.rule'),
          source: 'bin',
          target: 'c0',
        },
        t('r.grp.intro')
      );
      for (const t of tr.columns[0]) {
        K.row[t.id] = beat(I18N.t('r.grp.row', minsHTML(t.mins, dcSet), t.ones), ['bin-' + t.mins[0], 't' + t.id]);
      }
      beat(t('r.grp.done', groupMap(tr.columns[0]).size));

      // ---- Combining rounds
      tr.rounds.forEach((r, i) => {
        if (!r.produced.length) return;
        const left = tr.columns[r.from];
        step(
          {
            title: t('r.cmb.title', i + 1),
            rule: t(i === 0 ? 'r.cmb.rule1' : 'r.cmb.rule2'),
            source: 'c' + r.from,
            target: 'c' + (r.from + 1),
          },
          t('r.cmb.intro', r.from + 1, r.from + 2)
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
              let cap = t('r.cmb.vs', minsHTML(a.mins, dcSet), minsHTML(b.mins, dcSet));
              if (p) {
                act.push('t' + p.result.id);
                cap += t('r.cmb.merge', tr.vars[diffs[0]], bitsHTML(p.result.bits), p.duplicate);
              } else {
                const dashMismatch = diffs.some((x) => a.bits[x] === '-' || b.bits[x] === '-');
                cap += dashMismatch ? t('r.cmb.dashes') : t('r.cmb.differ', diffs.length);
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
          unchecked.length ? t('r.cmb.doneStars', r.from + 1) : t('r.cmb.doneAll', r.from + 1),
          unchecked.map((t) => 't' + t.id)
        );
        unchecked.forEach((t) => (K.star[t.id] = end));
      });

      // ---- Prime implicants
      const piIntro = step(
        {
          title: t('r.pi.title'),
          rule: t('r.pi.rule', sop),
          source: 'stars',
          target: 'pi',
        },
        t('r.pi.intro')
      );
      tr.columns[tr.columns.length - 1].forEach((t) => {
        if (K.star[t.id] === undefined) K.star[t.id] = piIntro;
      });
      for (const p of tr.primes) {
        K.pi[p.label] = beat(`${ltr(`<b>${p.label}</b> = ${bitsHTML(p.bits)} → ${exprHTML(p.expr)}`)}<div class="map">${literalMap(p.bits, tr, sop)}</div>`, [
          's' + p.id,
          'pi-' + p.label,
        ]);
      }
      beat(t('r.pi.done', tr.primes.length, tr.droppedDcOnly.length));

      // ---- Chart
      step(
        {
          title: t('r.ch.title'),
          rule: t('r.ch.rule', sop),
          source: 'pi',
          target: 'chart',
        },
        t('r.ch.intro')
      );
      for (const p of tr.primes) {
        K.chartRow[p.label] = beat(t('r.ch.row', p.label, listText(p.covers)), ['pi-' + p.label, 'ch-r' + p.label]);
      }
      beat(t('r.ch.done'));

      // ---- Essentials
      step(
        {
          title: t('r.ess.title'),
          rule: t('r.ess.rule'),
          source: 'chart',
          target: 'ess',
        },
        t('r.ess.intro')
      );
      for (const m of tr.targets) {
        const cov = tr.coverers.get(m);
        if (cov.length === 1) {
          const p = cov[0];
          const known = K.found.has(p);
          const b = beat(
            known ? t('r.ess.known', m, p.label) : t('r.ess.single', m, p.label),
            ['ch-c' + m, ...(known ? [] : ['ess-' + p.label])]
          );
          K.single[m] = b;
          if (!known) K.found.set(p, { beat: b, col: m });
        } else {
          beat(t('r.ess.many', m, cov.length, labels(cov)), ['ch-c' + m]);
        }
      }
      for (const p of tr.essentials) {
        const b = beat(t('r.ess.cross', p.label, listText(p.covers)), ['ch-r' + p.label, 'ess-' + p.label]);
        K.coverP.set(p, b);
        p.covers.forEach((m) => {
          if (K.coverCol[m] === undefined) K.coverCol[m] = b;
        });
      }
      K.essSummary = beat(
        tr.essentials.length
          ? tr.remaining.length
            ? t('r.ess.left', listText(tr.remaining))
            : t('r.ess.all')
          : t('r.ess.cyclic')
      );

      // ---- Remaining
      const pk = tr.petrick;
      step(
        {
          title: t('r.cov.title', tr.remaining.length > 0),
          rule: t('r.cov.rule'),
          source: 'chart',
          target: 'pet',
        },
        tr.remaining.length ? t('r.cov.intro', listText(tr.remaining)) : t('r.cov.none')
      );
      if (tr.remaining.length) {
        const label = (st) => st.list.map((p) => p.label).join('·');
        pk.clauses.forEach((c, i) => {
          const names = c.opts.map((p) => p.label);
          K.clause[i] = beat(t('r.cov.clause', c.m, names), [
            'ch-c' + c.m,
            'cl-' + i,
            ...c.opts.map((p) => 'ch-r' + p.label),
          ]);
        });
        if (pk.expanded) {
          K.expand = beat(t('r.cov.expand'));
          pk.products.slice(0, 12).forEach((st, i) => {
            K.opt[i] = beat(t('r.cov.option', label(st), st.count, st.literals), ['opt' + i]);
          });
        } else {
          K.expand = beat(t('r.cov.tooBig'));
        }
        K.best = beat(
          t('r.cov.best', label(pk.best), pk.ties.length > 1),
          ['opt0', ...pk.best.list.map((p) => 'ch-r' + p.label)]
        );
      }
    }

    // ---- Final
    step(
      {
        title: t('r.fin.title', sop),
        rule: t(sop ? 'r.fin.rule.sop' : 'r.fin.rule.pos'),
        source: tr.trivial ? 'tt' : 'chart',
        target: 'final',
      },
      tr.trivial ? t('r.fin.introTrivial') : t('r.fin.intro')
    );
    for (const p of tr.selected) {
      K.fin[p.label] = beat(`${ltr(`<b>${p.label}</b> = ${bitsHTML(p.bits)} → ${exprHTML(p.expr)}`)}<div class="map">${literalMap(p.bits, tr, sop)}</div>`, [
        'ch-r' + p.label,
        'fin-' + p.label,
      ]);
    }
    K.verify = beat(
      tr.verify.ok ? t('r.fin.ok', tr.verify.rowsChecked) : t('r.fin.bad', tr.verify.failedAt)
    );

    return { steps, beats, panels: buildPanels(tr, K, steps) };
  }

  // ---------- panels ----------

  function colTable(terms, dcSet, o) {
    let h = '<table class="qm-table col-table"><tbody>';
    for (const [k, list] of groupMap(terms)) {
      const firstOn = o.rowOn ? Math.min(...list.map((t) => o.rowOn(t))) : undefined;
      h += `<tr class="grp"${on(firstOn)}><td colspan="3">${t('r.p.groupOnes', k)}</td></tr>`;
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
      t('r.p.fn'),
      `<div class="fn-card"><div class="fn-big">Y(${tr.vars.join(',')}) =<br>${main}${d}</div>
       <p class="muted">${t('r.p.fnNote', sop, tr.dcs.length > 0)}</p></div>`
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
    add('tt', t('r.p.tt'), tt + legend([['sw-target', t('r.p.mustCover', tv)], ['sw-dc', t('r.p.dc')]]));

    if (!tr.trivial) {
      // Binary list
      const all = [...tr.targets, ...tr.dcs].sort((a, b) => a - b);
      let bin = `<table class="qm-table"><thead><tr><th>${t('r.p.term')}</th><th>${tr.vars.join(' ')}</th><th>${t('r.p.ones')}</th></tr></thead><tbody>`;
      for (const m of all) {
        const b = QM.toBits(m, tr.n);
        bin += `<tr data-k="bin-${m}"${on(K.bin[m])}><td>${dcSet.has(m) ? `<span class="dc">d${m}</span>` : 'm' + m}</td><td>${bitsHTML(b)}</td><td>${
          [...b].filter((c) => c === '1').length
        }</td></tr>`;
      }
      add('bin', t('r.p.bin', sop), bin + '</tbody></table>');

      // Columns
      tr.columns.forEach((col, i) => {
        add(
          'c' + i,
          t('r.p.col', i + 1, 1 << i),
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
        stars += `<div class="stack-title">${t('r.p.colShort', i + 1)}</div>` +
          colTable(col, dcSet, {
            prefix: 's',
            rowAttrs: (t) => (t.checked ? ' class="is-checked"' : ' class="is-unchecked"'),
            tick: (t) => (t.checked ? '<span class="ok">✓</span>' : '<span class="star">★</span>'),
          });
      });
      add('stars', t('r.p.stars'), stars);

      // Prime implicants
      let pi = `<table class="qm-table"><thead><tr><th></th><th>${t('r.p.covers')}</th><th>${tr.vars.join(' ')}</th><th>${t('r.p.term')}</th></tr></thead><tbody>`;
      for (const p of tr.primes) {
        pi += `<tr data-k="pi-${p.label}"${on(K.pi[p.label])}><td><b>${p.label}</b></td><td class="mins">${minsHTML(p.mins, dcSet)}</td><td>${bitsHTML(
          p.bits
        )}</td><td>${exprHTML(p.expr)}</td></tr>`;
      }
      add('pi', t('r.p.pi'), pi + '</tbody></table>');

      // Chart
      const chosen = new Set(tr.chosen);
      let ch = `<table class="qm-table chart"><thead><tr><th></th><th>${t('r.p.term')}</th>`;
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
        t('r.p.chart'),
        ch + legend([['sw-single', t('r.p.single')], ['sw-ess', t('r.p.essential')], ['sw-chosen', t('r.p.chosen')], ['sw-covered', t('r.p.crossed')]])
      );

      // Essentials
      let ess = `<table class="qm-table"><thead><tr><th></th><th>${t('r.p.term')}</th><th>${t('r.p.why')}</th><th>${t('r.p.crosses')}</th></tr></thead><tbody>`;
      for (const p of tr.essentials) {
        const f = K.found.get(p);
        ess += `<tr data-k="ess-${p.label}"${on(f.beat)}><td><b>${p.label}</b></td><td>${exprHTML(p.expr)}</td><td>${t('r.p.onlyX', f.col)}</td><td><span${on(
          K.coverP.get(p)
        )}>${listText(p.covers)}</span></td></tr>`;
      }
      ess += '</tbody></table>';
      if (!tr.essentials.length) ess = '';
      ess += `<p class="panel-note"${on(K.essSummary)}>${
        tr.essentials.length
          ? tr.remaining.length
            ? t('r.p.stillLeft', listText(tr.remaining))
            : t('r.p.allCovered')
          : t('r.p.noEss')
      }</p>`;
      add('ess', t('r.p.ess'), ess);

      // Petrick
      const pk = tr.petrick;
      let pet;
      if (!tr.remaining.length) {
        pet = `<div class="big-check">✓</div><p class="panel-note">${t('r.p.nothingLeft')}</p>`;
      } else {
        const label = (st) => st.list.map((p) => p.label).join('·');
        pet = `<div class="petrick-line">P = ${pk.clauses
          .map((c, i) => `<span class="clause" data-k="cl-${i}"${on(K.clause[i])}>(${c.opts.map((p) => p.label).join(' + ')})</span>`)
          .join('')}</div>`;
        if (pk.expanded) {
          const shown = pk.products.slice(0, 12);
          pet += `<div class="petrick-line"${on(K.expand)}>= ${shown.map(label).join(' + ')}${pk.products.length > shown.length ? ' + …' : ''}</div>`;
          pet += `<table class="qm-table"><thead><tr><th>${t('r.p.option')}</th><th>${t('r.p.terms')}</th><th>${t('r.p.literals')}</th></tr></thead><tbody>`;
          shown.forEach((st, i) => {
            pet += `<tr data-k="opt${i}"${on(K.opt[i])}${adds([[i === 0 ? K.best : undefined, 'row-chosen']])}><td>${st.list
              .map((p) => p.label)
              .join(' · ')}</td><td>${st.count}</td><td>${st.literals}</td></tr>`;
          });
          pet += '</tbody></table>';
        } else {
          pet += `<p class="panel-note"${on(K.expand)}>${t('r.p.tooLarge')}</p><p class="panel-note"${on(K.best)}>${t('r.p.best', label(pk.best))}</p>`;
        }
      }
      add('pet', t('r.p.pet'), pet);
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
        ? `<p class="muted alts"${on(K.verify)}>${t('r.p.alts', tr.alternatives.map((a) => ltr(exprHTML('Y = ' + a))))}</p>`
        : '';
    add(
      'final',
      t('r.p.result'),
      `<div class="result">${exprHTML('Y = ')}${expr}</div>` +
        (rows ? `<table class="qm-table"><tbody>${rows}</tbody></table>` : '') +
        alts +
        `<div class="verify ${tr.verify.ok ? 'ok' : 'bad'}"${on(K.verify)}>${
          tr.verify.ok
            ? t('r.p.okFull', tr.verify.rowsChecked, tr.selected.length, tr.literalTotal)
            : t('r.p.bad', tr.verify.failedAt)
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
              <div class="kicker">${t('r.kicker', i + 1, n)} <span class="beat-count"></span></div>
              <div class="t-head"><h3>${s.title}</h3><button type="button" class="rule-toggle" aria-expanded="false">${t('r.rule')}</button></div>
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
                <span class="panel-tag"><span class="tag-read">${t('r.reading')}</span><span class="tag-write">${t('r.writing')}</span></span>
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
      b.textContent = open ? t('r.hideRule') : t('r.rule');
    });
    container.appendChild(sec);
    Scrolly.register(sec, flow);
  }

  root.QMRender = { renderFlow, notation, exprHTML, bitsHTML };
})(window);
