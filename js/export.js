/* Turns a solved function into an Excel workbook: one sheet per table of the method. */
(function (root) {
  'use strict';
  const T = (...a) => I18N.t(...a);
  const H = (v) => ({ v, s: 'head' });

  function sheets(tr) {
    const sop = tr.form === 'SOP';
    const dcSet = new Set(tr.dcs);
    const onesSet = new Set(tr.ones);
    const label = (m) => (dcSet.has(m) ? 'd' + m : String(m));
    const mins = (list) => list.map(label).join(', ');
    const out = [];

    // 1. truth table
    const truth = [[H('#'), ...tr.vars.map(H), H('Y')]];
    for (let m = 0; m < tr.size; m++) {
      const bits = m.toString(2).padStart(tr.n, '0');
      const c = (v) => ({ v, s: 'center' });
      truth.push([c(m), ...[...bits].map((b) => c(+b)), c(dcSet.has(m) ? 'X' : onesSet.has(m) ? 1 : 0)]);
    }
    out.push({ name: T('x.truth'), rows: truth, widths: [6, ...tr.vars.map(() => 5), 6] });

    if (!tr.trivial) {
      // 2. one sheet per column of the combining
      tr.columns.forEach((col, k) => {
        if (!col.length) return;
        const rows = [[H(T('x.group')), H(T('x.terms', sop)), H(T('x.bits')), H(T('x.used'))]];
        const byOnes = new Map();
        col.forEach((t) => {
          if (!byOnes.has(t.ones)) byOnes.set(t.ones, []);
          byOnes.get(t.ones).push(t);
        });
        [...byOnes.keys()]
          .sort((a, b) => a - b)
          .forEach((g) => {
            byOnes.get(g).forEach((t, i) => {
              rows.push([i === 0 ? { v: g, s: 'bold' } : null, mins(t.mins), t.bits, t.checked ? { v: '✓', s: 'center' } : null]);
            });
          });
        out.push({ name: T('r.p.colShort', k + 1), rows, widths: [10, 26, 12, 10] });
      });

      // 3. prime implicants
      const ess = tr.essentialSet;
      const sel = new Set(tr.selected);
      const pis = [[H(''), H(T('x.terms', sop)), H(T('x.bits')), H(T('x.expr')), H(T('x.ess')), H(T('x.inAnswer'))]];
      tr.primes.forEach((p) => {
        pis.push([
          { v: p.label, s: 'bold' },
          mins(p.mins),
          p.bits,
          p.expr,
          ess.has(p) ? { v: '✓', s: 'center' } : null,
          sel.has(p) ? { v: '✓', s: 'center' } : null,
        ]);
      });
      out.push({ name: T('r.p.pi'), rows: pis, widths: [6, 26, 12, 22, 10, 12] });

      // 4. the chart: which prime covers which target
      const chart = [[H(''), H(T('x.expr')), ...tr.targets.map((m) => H(m))]];
      tr.primes.forEach((p) => {
        const e = ess.has(p);
        chart.push([
          { v: p.label, s: e ? 'mark' : 'bold' },
          e ? { v: p.expr, s: 'mark' } : p.expr,
          ...tr.targets.map((m) => (p.covers.includes(m) ? { v: 'X', s: e ? 'mark' : 'center' } : null)),
        ]);
      });
      chart.push([]);
      chart.push([{ v: T('x.chartNote'), s: 'mark' }]);
      out.push({ name: T('x.chart'), rows: chart, widths: [6, 22, ...tr.targets.map(() => 5)] });
    }

    // 5. the answer
    const no = QMRender.notation(tr);
    const ans = [
      [{ v: T('x.fn'), s: 'bold' }, sop ? no.sigma : no.pi],
      [{ v: T('x.form'), s: 'bold' }, tr.form],
      [{ v: T('x.answer'), s: 'bold' }, { v: 'Y = ' + tr.expression, s: 'mark' }],
    ];
    if (!tr.trivial) {
      ans.push([{ v: T('x.counts'), s: 'bold' }, T('x.countsVal', tr.selected.length, tr.literalTotal)]);
      (tr.alternatives || []).forEach((a) => ans.push([{ v: T('x.alt'), s: 'bold' }, 'Y = ' + a]));
    }
    out.push({ name: T('x.answerSheet'), rows: ans, widths: [22, 60] });
    return out;
  }

  function download(tr) {
    const v = tr.vars.length;
    XLSX.download(`quine-mccluskey-${tr.form}-${v}vars.xlsx`, sheets(tr));
  }

  root.QMExport = { sheets, download };
})(window);
