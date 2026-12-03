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

## Files

- `index.html` — page structure
- `css/style.css` — styles
- `js/qm.js` — the solver (no DOM): combining, prime implicants, chart, essentials, Petrick
- `js/render.js` — turns a solution into the step-by-step workspace
- `js/scrolly.js` — scroll engine (pinned workspace, beats, auto-scroll player)
- `js/practice.js` — "Solve it myself" mode: per-step checking, hints, keyboard flow
- `js/app.js` — tutorial example and the "try your own" form
- `feedback/` — screenshots of design feedback

## Older versions

- `backup/v1-baseline` — first version, static steps
- `backup/v2-pinned-steps` — one pinned section per step
- `backup/v3-workspace` — reading/writing workspace, before the practice mode
