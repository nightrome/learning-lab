# Toolkit reference (`js/tud.js`)

Everything is a method of the global `TUD`. The toolkit has no dependencies. Page scripts call `TUD.page(...)` once and then use the returned page object `P`.

Contents: [Catalog](#catalog) · [Page](#page) · [Controls](#controls) · [Readouts and questions](#readouts-and-questions) · [Canvas](#canvas) · [Figure helpers](#figure-helpers) · [Colors and themes](#colors-and-themes) · [Utilities](#utilities)

## Catalog

`js/catalog.js` defines `CATALOG = { site, about, order: [courseIds], courses: [] }`. Each `<course>/course.js` pushes its course object into `CATALOG.courses`. `TUD.course(id)` returns a course object:

| Field | Meaning |
|---|---|
| `id`, `code`, `name`, `about` | folder name, code, name and description |
| `unitName` | what a unit is called (`Lecture`) |
| `units` | `{ 1: 'Neural networks', ... }` |
| `concepts` | `[{ id, unit, title, tags }]` in page order |
| `later` | `true` for a placeholder tile |

`TUD.homePage()` and `TUD.coursePage()` (in `js/pages.js`) build the home and course pages. The course page reads the course id from `<body data-course="...">`.

## Page

```js
const P = TUD.page({ course: 'ro47020', id: 'iou', goal: 'Compute ...', twoCol: false });
```

Builds the header bar with the previous and next arrows, the heading, the goal sentence, the figure area, the controls panel and the question section. The title and unit come from the catalog entry with the same `id`.

| Option | Meaning |
|---|---|
| `course`, `id` | catalog keys |
| `goal` | one sentence starting with a verb, at most about 30 words |
| `twoCol` | `true` to place two square canvases side by side |

Properties of `P`: `P.fig` (figure container), `P.ctl` (controls panel), `P.ro` (readout row), `P.qgrid` (question container).

## Controls

All controls are appended to the controls panel in the order of the calls. Every control returns an object with `el`, `get()`, `set(value, silent)` and `flash()`. `set` calls the handler unless `silent` is true.

| Call | Options | Notes |
|---|---|---|
| `P.slider(o)` | `sym` (HTML symbol), `name`, `tip`, `min`, `max`, `step`, `value`, `fmt(v)` (HTML), `onInput(v)` | also `setRange(min, max)`, `refresh()`, `.input` (the `<input>`) |
| `P.seg(o)` | `name`, `tip`, `options: [value or {v, label}]`, `value`, `onPick(v)` | one of several choices |
| `P.toggle(o)` | `name`, `tip`, `value`, `onChange(checked)` | checkbox |
| `P.buttons(list)` | `[{ label, primary, onClick }]` | one row; returns the buttons |
| `P.sep()` | | thin line between groups |
| `TUD.player(P, o)` | `{ step, play(running), reset }` | Step, Play and Reset row; returns `{ setPlaying(bool), playing }` |

`tip` is shown behind a small **i**; at most about 15 words. Order of the panel: scene choice, parameters, toggles, actions.

## Readouts and questions

```js
const setIoU = P.readout('IoU');     // label, optional CSS class
setIoU('0.42');                      // HTML string
```

```js
P.questions([
  { q: 'Question text (HTML).', a: 'Answer text (HTML).', show: () => { /* put the figure into the state of the answer */ } },
  { q: '...', a: '...', deeper: true },   // goes into the collapsed "Going further" block, numbered +1, +2, ...
]);
```

Each question has an **Answer** button that toggles the answer and, if `show` is given, a **Show** button that calls it and scrolls the figure into view. See [questions.md](questions.md) for what to write.

Mathematics in text: HTML entities (`&times; &le; &sigma; &radic;`), `<sub>`, `<sup>`, `<i>`, and `<span class="math">...</span>` for formulas.

## Canvas

```js
const view = P.canvas(W, H, (g, W, H) => { /* draw */ }, { caption: 'lowercase caption', label: 'aria label', parent });
view.redraw();            // call after every state change
view.pos(pointerEvent);   // [x, y] in logical canvas units
```

`W` and `H` are the logical size; the canvas scales to the page width and to the device pixel ratio, and redraws on resize and on theme change. Standard sizes: `TUD.SIZE.wide` (1000 x 460), `.square` (420 x 420), `.strip` (1000 x 240). `TUD.canvas(el, W, H, draw)` is the same for a canvas you create yourself.

Draw functions must read colors from `TUD.col` each time they run.

## Figure helpers

Use these instead of drawing your own, so that every page looks the same. `g` is the 2D context.

| Helper | Purpose |
|---|---|
| `TUD.label(g, text, x, y, {color, size, weight, align, base, mono, serif})` | all canvas text (12 px, `ink2` by default) |
| `TUD.axes(g, rect, {x:[min,max], y:[min,max], xlabel, ylabel, xticks, yticks, xlog, ylog, fx, fy, grid})` | axes with ticks; returns `{X(v), Y(v), inv(px,py), r}` |
| `TUD.plotLine(g, ax, xs, ys, {color, width, alpha, dash})` | line series on axes, clipped |
| `TUD.plotDots(g, ax, xs, ys, {color, r})` | scatter |
| `TUD.plotBars(g, ax, xs, ys, {color, width, base})` | bars; `color` may be a function of the index |
| `TUD.refLine(g, ax, value, {vertical, label, color})` | dashed threshold or limit |
| `TUD.legend(g, x, y, [{label, color, kind}])` | one row; `kind`: `line`, `dash`, `dot`, `box`; at the top left of the figure |
| `TUD.cells(g, x0, y0, cols, rows, size, fill(c, r), {gap, text, textColor})` | grids of values: feature maps, heatmaps, matrices |
| `TUD.bev(g, rect, {x:[..], y:[..], grid, ego, scale})` | bird's-eye view in meters (x forward = up, y left = left); returns `{P(x,y), inv(sx,sy), s}` |
| `TUD.box(g, T, {x, y, l, w, yaw}, {color, fill, dash, width, heading})` | rotated box in a `bev` frame |
| `TUD.handle(g, x, y, {active, color})` | marker for anything draggable |
| `TUD.drag(view, {hit, move, down, up, hover})` | pointer handling: `hit(x, y)` returns an id or null |
| `TUD.arrow(g, x0, y0, x1, y1, color, width, head)` | arrow |
| `TUD.font(px, weight, family)` | CSS font string (`'mono'` or `'serif'`) |

## Colors and themes

Read colors from `TUD.col` inside draw functions: `bg, surface, surface2, line, ink, ink2, canvas, accent, accent2, hi, neg, q, good`, plus `TUD.col.glow` (shadow blur, 0 in the light themes) and `TUD.col.light` (true on light themes). Their meaning is fixed on every page:

| Token | Meaning |
|---|---|
| `accent` | main data, model output, prediction |
| `q` | second series, the method being compared |
| `hi` | current or selected item, the thing a question is about |
| `good` | ground truth, correct, true positive |
| `neg` | negative value, error, false positive, removed |
| `ink2` | thresholds and secondary labels (dashed), `line` for grids and frames |

Color helpers: `TUD.a(hex, alpha)` (rgba string), `TUD.gray(v)` and `TUD.grayText(v)` for image intensities in [0, 1], `TUD.seq(v, hex)` one-hue sequential color, `TUD.div(v, scale)` signed values (accent for positive, neg for negative).

Themes: `white` (default, the only one students see), `whitebar`, `black`, `glow`. Choose one for testing with `?theme=black`. Register a callback for a theme change with `TUD.onTheme.push(fn)` (canvases redraw by themselves).

The palette was checked for contrast and for separation under red-green color blindness. Do not add colors; if a figure needs more than these, use shape, dash pattern or labels as well.

## Utilities

| Helper | Purpose |
|---|---|
| `TUD.el(tag, attrs, ...children)` | create an element (`class`, `html` attributes are special) |
| `TUD.fmt(v, digits)` | number to string with fixed digits, no `-0` |
| `TUD.clamp(v, a, b)`, `TUD.lerp(a, b, t)` | |
| `TUD.rand(seed)` | seeded generator returning a function in [0, 1) |
| `TUD.randn(rnd)` | standard normal sample from such a generator |
| `TUD.loop(fn)` | `requestAnimationFrame` loop that runs while `fn(dt)` returns true; `.start()` |
| `TUD.reduceMotion` | true if the user prefers reduced motion |

Uncaught errors are shown in a red bar at the bottom of the page (`<pre id="jserr">`), which `tools/check.html` and `tools/check.js` read. If you see the bar, the page has a bug.
