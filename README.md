# The Quine–McCluskey Method — interactive walkthrough

A scroll-driven web page that teaches the Quine–McCluskey (tabular) method for finding
the minimal **SOP** or **POS** form of a Boolean function, then lets you enter your own
function and watch it solved step by step.

## Open it

**Live site:** https://memememestar.github.io/Q_M_method/

Or locally — no install or internet needed. Open `index.html` in a browser, for example on a Mac:

```bash
open -a Safari index.html
```

Scroll to advance through the steps, or use the **Auto-scroll** player at the bottom
(Space = play/pause, + / − = speed).

In **Your turn** you can pick a mode:

- **Watch it solved** — the scroll-driven walkthrough for your function.
- **Solve it myself** — you fill in every step (truth table, counting 1s, combining,
  prime implicants, chart, essentials, cover, final answer) and each answer is checked
  as you type it. Keys: `Enter` check / next step, `Tab` next field, `Shift+Enter` back,
  `?` hint, `Esc` clear selection. **Hint** and **Show me** help when you're stuck.
  When you finish, **Download the tables (Excel)** saves every table of the solution as an
  `.xlsx` workbook, one sheet per table: truth table, each combining column, prime
  implicants, the chart and the answer.

## On phones

The page has its own layouts for phones held upright and on their side:

- **Portrait:** the step text sits on top and the two tables are stacked below it
  (reading on top, writing underneath). The rule shows on each step's first beat, then
  folds away. Tap **Rule** to bring it back.
- **Landscape:** the text is a narrow column on the left with the two tables side by side,
  like on a computer. The auto-scroll button moves to the bottom-left.
- **Solve it myself** opens as a full-screen sheet (✕ closes it). Answers are typed on a
  small keypad with only the keys that step needs (`0 1 X`, digits, `0 1 –`, or the
  variable letters plus `'` and `+`), so the phone keyboard never covers the tables.

## Hebrew / עברית

The **עברית / English** button in the top bar switches the whole page, including the
walkthrough, the practice mode and the error messages. The choice is remembered, and a link
can open straight in Hebrew: `https://memememestar.github.io/Q_M_method/?lang=he`.

In Hebrew the text runs right to left and the text column is on the right. The tables and
their animations stay left to right, exactly as in English: the reading table on the left,
the writing table on the right. Bit strings, expressions and number lists read the same in
both languages. Switching language while
**Solve it myself** is open starts the exercise again in the new language.

## Files

- `index.html` — page structure
- `css/style.css` — styles
- `js/qm.js` — the solver (no DOM): combining, prime implicants, chart, essentials, Petrick
- `js/render.js` — turns a solution into the step-by-step workspace
- `js/scrolly.js` — scroll engine (pinned workspace, beats, auto-scroll player)
- `js/practice.js` — "Solve it myself" mode: per-step checking, hints, keyboard flow
- `js/export.js` — builds the Excel workbook from a solution
- `js/xlsx.js` — tiny `.xlsx` writer (no library)
- `js/app.js` — tutorial example, the "try your own" form and the language switch
- `js/i18n.js` — language switching (`I18N.t`, `data-i18n`, right-to-left)
- `js/lang-en.js`, `js/lang-he.js` — all page text, in English and Hebrew
- `feedback/` — screenshots of design feedback

## Older versions

- `backup/v1-baseline` — first version, static steps
- `backup/v2-pinned-steps` — one pinned section per step
- `backup/v3-workspace` — reading/writing workspace, before the practice mode
