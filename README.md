# The Quine–McCluskey Method — interactive walkthrough

A scroll-driven web page that teaches the Quine–McCluskey (tabular) method for finding
the minimal **SOP** or **POS** form of a Boolean function, then lets you enter your own
function and watch it solved step by step.

## Open it

No install or internet needed. Open `index.html` in a browser, for example on a Mac:

```bash
open -a Safari index.html
```

Scroll to advance through the steps, or use the **Auto-scroll** player at the bottom
(Space = play/pause, + / − = speed).

## Files

- `index.html` — page structure
- `css/style.css` — styles
- `js/qm.js` — the solver (no DOM): combining, prime implicants, chart, essentials, Petrick
- `js/render.js` — turns a solution into the step-by-step workspace
- `js/scrolly.js` — scroll engine (pinned workspace, beats, auto-scroll player)
- `js/app.js` — tutorial example and the "try your own" form
- `feedback/` — screenshots of design feedback

## Older versions

- `backup/v1-baseline` — first version, static steps
- `backup/v2-pinned-steps` — one pinned section per step
