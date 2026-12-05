/*
 * Quine–McCluskey solver.
 * Pure logic, no DOM. Produces a "trace" object describing every step,
 * which the renderer turns into the scrolling walkthrough.
 */
(function (root) {
  'use strict';

  const VARS = ['A', 'B', 'C', 'D', 'E', 'F'];

  const toBits = (m, n) => m.toString(2).padStart(n, '0');
  const countOnes = (bits) => [...bits].filter((c) => c === '1').length;
  const literalCount = (bits) => [...bits].filter((c) => c !== '-').length;
  const byNum = (a, b) => a - b;

  // Merge two terms if they differ in exactly one (non-dash) position.
  function combine(a, b) {
    let diff = -1;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      if (a[i] === '-' || b[i] === '-') return null; // dashes must line up
      if (diff !== -1) return null; // more than one difference
      diff = i;
    }
    if (diff === -1) return null;
    return a.slice(0, diff) + '-' + a.slice(diff + 1);
  }

  function matches(bits, m, n) {
    const mb = toBits(m, n);
    for (let i = 0; i < n; i++) {
      if (bits[i] !== '-' && bits[i] !== mb[i]) return false;
    }
    return true;
  }

  // SOP: 1 -> A, 0 -> A', - -> omitted
  function termToProduct(bits, vars) {
    let s = '';
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') s += vars[i];
      else if (bits[i] === '0') s += vars[i] + "'";
    }
    return s || '1';
  }

  // POS: 0 -> A, 1 -> A', - -> omitted
  function termToSum(bits, vars) {
    const parts = [];
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '0') parts.push(vars[i]);
      else if (bits[i] === '1') parts.push(vars[i] + "'");
    }
    return parts.length ? parts.join(' + ') : '0';
  }

  function termToExpr(bits, form, vars) {
    return form === 'SOP' ? termToProduct(bits, vars) : termToSum(bits, vars);
  }

  function joinExpr(terms, form) {
    if (form === 'SOP') return terms.join(' + ');
    if (terms.length === 1) return terms[0];
    return terms.map((t) => (t.includes('+') ? '(' + t + ')' : t)).join('');
  }

  function popcount(x) {
    let c = 0;
    while (x) {
      c += Number(x & 1n);
      x >>= 1n;
    }
    return c;
  }

  // Remove products that contain another product (X + XY = X).
  function absorb(list) {
    const sorted = [...new Set(list)].sort((a, b) => popcount(a) - popcount(b));
    const kept = [];
    for (const p of sorted) {
      if (!kept.some((k) => (p & k) === k)) kept.push(p);
    }
    return kept;
  }

  function groupByOnes(terms) {
    const map = new Map();
    for (const t of terms) {
      if (!map.has(t.ones)) map.set(t.ones, []);
      map.get(t.ones).push(t);
    }
    return new Map([...map.entries()].sort((a, b) => a[0] - b[0]));
  }

  function sortColumn(col) {
    col.sort((a, b) => a.ones - b.ones || a.mins[0] - b.mins[0] || (a.bits < b.bits ? -1 : 1));
  }

  function verify(trace, selected) {
    const { n, size, form } = trace;
    const ones = new Set(trace.ones);
    const dcs = new Set(trace.dcs);
    for (let m = 0; m < size; m++) {
      if (dcs.has(m)) continue;
      const covered = selected.some((t) => matches(t.bits, m, n));
      const value = form === 'SOP' ? covered : !covered;
      if (value !== ones.has(m)) return { ok: false, failedAt: m, rowsChecked: size - dcs.size };
    }
    return { ok: true, rowsChecked: size - dcs.size };
  }

  /**
   * spec: { n, ones: number[], dcs: number[], form: 'SOP' | 'POS' }
   */
  function solve(spec) {
    const n = spec.n;
    const form = spec.form;
    const vars = VARS.slice(0, n);
    const size = 1 << n;
    const onesSet = new Set(spec.ones);
    const dcSet = new Set(spec.dcs);
    const ones = [...onesSet].sort(byNum);
    const dcs = [...dcSet].sort(byNum);
    const zeros = [];
    for (let m = 0; m < size; m++) if (!onesSet.has(m) && !dcSet.has(m)) zeros.push(m);
    const targets = form === 'SOP' ? ones : zeros;
    const targetSet = new Set(targets);

    const trace = { n, form, vars, size, ones, zeros, dcs, targets };

    if (targets.length === 0) {
      trace.trivial = true;
      trace.selected = [];
      trace.expression = form === 'SOP' ? '0' : '1';
      trace.verify = verify(trace, []);
      return trace;
    }

    // ---- Column 0: every target + don't-care as a single minterm
    let nextId = 0;
    const mk = (bits, mins, dcOnly, col) => ({
      id: nextId++,
      bits,
      mins,
      dcOnly,
      col,
      ones: countOnes(bits),
      checked: false,
    });

    const col0 = [...targets, ...dcs].sort(byNum).map((m) => mk(toBits(m, n), [m], dcSet.has(m), 0));
    sortColumn(col0);
    const columns = [col0];
    const rounds = [];

    // ---- Repeated combining
    for (;;) {
      const cur = columns[columns.length - 1];
      const groups = groupByOnes(cur);
      const next = [];
      const seen = new Map();
      const pairs = [];
      for (const [k, A] of groups) {
        const B = groups.get(k + 1);
        if (!B) continue;
        for (const a of A) {
          for (const b of B) {
            const r = combine(a.bits, b.bits);
            if (!r) continue;
            a.checked = true;
            b.checked = true;
            let t = seen.get(r);
            const duplicate = !!t;
            if (!t) {
              const mins = [...new Set([...a.mins, ...b.mins])].sort(byNum);
              t = mk(r, mins, a.dcOnly && b.dcOnly, columns.length);
              seen.set(r, t);
              next.push(t);
            }
            pairs.push({ a, b, result: t, duplicate });
          }
        }
      }
      rounds.push({ from: columns.length - 1, pairs, produced: next });
      if (!next.length) break;
      // Keep the order the terms were produced in: top-to-bottom comparisons,
      // exactly like a student filling the next column by hand.
      columns.push(next);
    }

    // ---- Prime implicants
    const unchecked = columns.flat().filter((t) => !t.checked);
    const primes = [];
    const droppedDcOnly = [];
    for (const t of unchecked) (t.dcOnly ? droppedDcOnly : primes).push(t);
    primes.forEach((p, i) => {
      p.label = 'P' + (i + 1);
      p.covers = p.mins.filter((m) => targetSet.has(m));
      p.expr = termToExpr(p.bits, form, vars);
      p.literals = literalCount(p.bits);
    });

    // ---- Prime implicant chart + essentials
    const coverers = new Map(targets.map((m) => [m, primes.filter((p) => p.covers.includes(m))]));
    const singleCols = targets.filter((m) => coverers.get(m).length === 1);
    const essentialSet = new Set(singleCols.map((m) => coverers.get(m)[0]));
    const essentials = primes.filter((p) => essentialSet.has(p));
    const coveredByEss = new Set();
    essentials.forEach((p) => p.covers.forEach((m) => coveredByEss.add(m)));
    const remaining = targets.filter((m) => !coveredByEss.has(m));

    // ---- Petrick's method for whatever the essentials leave uncovered
    let petrick = null;
    let chosen = [];
    if (remaining.length) {
      const candidates = primes.filter(
        (p) => !essentialSet.has(p) && p.covers.some((m) => remaining.includes(m))
      );
      const idx = new Map(candidates.map((p, i) => [p, i]));
      const clauses = remaining.map((m) => ({
        m,
        opts: coverers.get(m).filter((p) => !essentialSet.has(p)),
      }));
      const masks = clauses.map((c) => c.opts.reduce((acc, p) => acc | (1n << BigInt(idx.get(p))), 0n));
      const uniq = [...new Set(masks)];
      const minimal = uniq.filter((a) => !uniq.some((b) => b !== a && (a & b) === b));

      const toList = (mask) => candidates.filter((_, i) => mask & (1n << BigInt(i)));
      const score = (list) => ({
        list,
        count: list.length,
        literals: list.reduce((s, p) => s + p.literals, 0),
      });
      const better = (a, b) => a.count < b.count || (a.count === b.count && a.literals < b.literals);
      const same = (a, b) => a.count === b.count && a.literals === b.literals;

      // Full Petrick expansion — only kept for display when it stays small.
      const EXPAND_LIMIT = 400;
      let products = [0n];
      for (const c of minimal) {
        const np = [];
        for (const p of products) {
          for (let i = 0; i < candidates.length; i++) {
            const bit = 1n << BigInt(i);
            if (c & bit) np.push(p | bit);
          }
        }
        products = absorb(np);
        if (products.length > EXPAND_LIMIT) {
          products = null;
          break;
        }
      }

      let scored;
      if (products) {
        scored = products.map((mask) => score(toList(mask)));
        scored.sort((a, b) => a.count - b.count || a.literals - b.literals);
      } else {
        // Too big to expand by hand: exact branch-and-bound search over the same clauses.
        const lits = candidates.map((p) => p.literals);
        let best = null;
        const found = [];
        const dfs = (chosenMask, count, literals) => {
          if (best && (count > best.count || (count === best.count && literals > best.literals))) return;
          let pick = null;
          let pickSize = Infinity;
          for (const c of minimal) {
            if (c & chosenMask) continue;
            const size = popcount(c);
            if (size < pickSize) {
              pick = c;
              pickSize = size;
            }
          }
          if (pick === null) {
            const cand = { count, literals, mask: chosenMask };
            if (!best || better(cand, best)) {
              best = cand;
              found.length = 0;
              found.push(chosenMask);
            } else if (same(cand, best) && found.length < 12) {
              found.push(chosenMask);
            }
            return;
          }
          if (best && count + 1 > best.count) return;
          for (let i = 0; i < candidates.length; i++) {
            const bit = 1n << BigInt(i);
            if (pick & bit) dfs(chosenMask | bit, count + 1, literals + lits[i]);
          }
        };
        dfs(0n, 0, 0);
        scored = [...new Set(found)].map((mask) => score(toList(mask)));
      }

      const best = scored[0];
      const ties = scored.filter((s) => same(s, best));
      chosen = best.list;
      petrick = {
        candidates,
        clauses,
        expanded: !!products,
        products: products ? scored : null,
        best,
        ties,
      };
    }

    const selected = primes.filter((p) => essentialSet.has(p) || chosen.includes(p));
    const expression = joinExpr(selected.map((p) => p.expr), form);

    const alternatives = petrick
      ? petrick.ties.slice(1).map((t) => {
          const sel = primes.filter((p) => essentialSet.has(p) || t.list.includes(p));
          return joinExpr(sel.map((p) => p.expr), form);
        })
      : [];

    Object.assign(trace, {
      columns,
      rounds,
      primes,
      droppedDcOnly,
      coverers,
      singleCols,
      essentials,
      essentialSet,
      coveredByEss,
      remaining,
      petrick,
      chosen,
      selected,
      expression,
      alternatives,
      literalTotal: selected.reduce((s, p) => s + p.literals, 0),
    });
    trace.verify = verify(trace, selected);
    return trace;
  }

  // ---- Input helpers
  // messages come from the page's language files when they are loaded
  const msg = (...a) => (typeof I18N !== 'undefined' ? I18N.t(...a) : a[0]);

  // Accepts "0, 1, 4-7  9" and also pasted forms like "Σm(1,2,3)".
  function parseList(str, size) {
    // Allow the notation characters (Σ m M Π d and brackets) but reject other letters.
    const stray = String(str || '').match(/[^\d,\s;\-–—()ΣΠmMd+]/);
    if (stray) return { error: msg('q.stray', stray[0]) };
    const cleaned = String(str || '')
      .replace(/[–—]/g, '-')
      .replace(/[^\d,\s;\-]/g, ' ');
    const out = new Set();
    for (const tok of cleaned.split(/[\s,;]+/)) {
      if (!tok) continue;
      const range = tok.match(/^(\d+)-(\d+)$/);
      if (range) {
        const a = +range[1];
        const b = +range[2];
        if (a > b) return { error: msg('q.backwards', tok) };
        for (let m = a; m <= b; m++) out.add(m);
      } else if (/^\d+$/.test(tok)) {
        out.add(+tok);
      } else {
        return { error: msg('q.unreadable', tok) };
      }
    }
    const values = [...out].sort(byNum);
    const bad = values.find((m) => m >= size);
    if (bad !== undefined) {
      return { error: msg('q.tooLarge', bad, size - 1) };
    }
    return { values };
  }

  // Random function that actually exercises the interesting parts of the method.
  function randomSpec(n) {
    n = n || 4;
    const size = 1 << n;
    let fallback = null;
    for (let attempt = 0; attempt < 300; attempt++) {
      const ones = [];
      const dcs = [];
      for (let m = 0; m < size; m++) {
        const r = Math.random();
        if (r < 0.42) ones.push(m);
        else if (r < 0.5) dcs.push(m);
      }
      if (ones.length < 3) continue;
      const spec = { n, ones, dcs };
      fallback = spec;
      const s = solve({ ...spec, form: 'SOP' });
      const p = solve({ ...spec, form: 'POS' });
      if (s.trivial || p.trivial) continue;
      const deep = s.columns.length >= 3;
      const choice = s.remaining.length > 0 || p.remaining.length > 0;
      if (deep && choice) return spec;
    }
    return fallback;
  }

  // ---- Boolean expression parser (for checking what the user types)
  //   OR:  +  |      AND: juxtaposition, * · & .      NOT: postfix ' or prefix ~ ! ¬
  function parseExpr(str, n) {
    const vars = VARS.slice(0, n);
    const s = String(str || '').replace(/[’‘`´′]/g, "'");
    let i = 0;
    const fail = (msg) => {
      throw new Error(msg);
    };
    const peek = () => {
      while (i < s.length && /\s/.test(s[i])) i++;
      return s[i];
    };
    const startsFactor = (c) => c !== undefined && /[A-Za-z01(~!¬]/.test(c);

    function expr() {
      const a = [term()];
      for (;;) {
        const c = peek();
        if (c === '+' || c === '|') {
          i++;
          a.push(term());
        } else break;
      }
      return a.length === 1 ? a[0] : { t: 'or', a };
    }
    function term() {
      const a = [factor()];
      for (;;) {
        const c = peek();
        if (c === '*' || c === '·' || c === '&' || c === '.' || c === '⋅') {
          i++;
          a.push(factor());
        } else if (startsFactor(c)) a.push(factor());
        else break;
      }
      return a.length === 1 ? a[0] : { t: 'and', a };
    }
    function factor() {
      let neg = 0;
      let c = peek();
      while (c === '~' || c === '!' || c === '¬') {
        neg++;
        i++;
        c = peek();
      }
      let node = atom();
      while (peek() === "'") {
        neg++;
        i++;
      }
      if (neg % 2) node = { t: 'not', a: node };
      return node;
    }
    function atom() {
      const c = peek();
      if (c === undefined) fail(msg('q.endsEarly'));
      if (c === '(') {
        i++;
        const e = expr();
        if (peek() !== ')') fail(msg('q.missingParen'));
        i++;
        return e;
      }
      if (c === '0' || c === '1') {
        i++;
        return { t: 'const', v: c === '1' };
      }
      if (/[A-Za-z]/.test(c)) {
        const up = c.toUpperCase();
        const v = vars.indexOf(up);
        if (v < 0) fail(msg('q.noVar', up, vars.join(', ')));
        i++;
        return { t: 'var', v };
      }
      fail(msg('q.unexpected', c));
    }

    if (!s.trim()) throw new Error(msg('q.empty'));
    const node = expr();
    if (peek() !== undefined) fail(msg('q.unexpected', peek()));
    return node;
  }

  function evalExpr(node, m, n) {
    switch (node.t) {
      case 'const': return node.v;
      case 'var': return ((m >> (n - 1 - node.v)) & 1) === 1;
      case 'not': return !evalExpr(node.a, m, n);
      case 'and': return node.a.every((x) => evalExpr(x, m, n));
      case 'or': return node.a.some((x) => evalExpr(x, m, n));
    }
    return false;
  }

  function literalOf(node) {
    if (node.t === 'var') return { v: node.v, neg: false };
    if (node.t === 'not' && node.a.t === 'var') return { v: node.a.v, neg: true };
    return null;
  }
  // A single product (for SOP) or a single sum (for POS) as a list of literals, else null.
  function literalsOf(node, form) {
    const join = form === 'SOP' ? 'and' : 'or';
    const unit = form === 'SOP' ? true : false;
    if (node.t === 'const' && node.v === unit) return [];
    const lit = literalOf(node);
    if (lit) return [lit];
    if (node.t === join) {
      const lits = node.a.map(literalOf);
      return lits.every(Boolean) ? lits : null;
    }
    return null;
  }

  // Is it written as an SOP / POS, and how big is it?
  function analyzeExpr(node, form) {
    if (node.t === 'const') return { ok: true, terms: 0, literals: 0 };
    const outer = form === 'SOP' ? 'or' : 'and';
    const parts = node.t === outer ? node.a : [node];
    let literals = 0;
    for (const p of parts) {
      const l = literalsOf(p, form);
      if (!l) return { ok: false };
      literals += l.length;
    }
    return { ok: true, terms: parts.length, literals };
  }

  function exprToString(node, top) {
    switch (node.t) {
      case 'const': return node.v ? '1' : '0';
      case 'var': return VARS[node.v];
      case 'not':
        return node.a.t === 'var' ? VARS[node.a.v] + "'" : '(' + exprToString(node.a) + ")'";
      case 'and':
        return node.a.map((x) => (x.t === 'or' ? '(' + exprToString(x) + ')' : exprToString(x))).join('');
      case 'or': {
        const s = node.a.map((x) => exprToString(x)).join(' + ');
        return top === false ? '(' + s + ')' : s;
      }
    }
    return '';
  }

  const QM = {
    VARS, solve, parseList, randomSpec, toBits, termToExpr, joinExpr, matches, combine,
    parseExpr, evalExpr, literalsOf, analyzeExpr, exprToString,
  };
  root.QM = QM;
  if (typeof module !== 'undefined' && module.exports) module.exports = QM;
})(typeof window !== 'undefined' ? window : globalThis);
