# Add a concept

A concept is one page: a figure with a few controls and live readouts, one goal sentence and four or five questions.

## Is it worth a page?

Build a page only if it meets most of these (they come from the review of the first course, in which 4 of 22 pages were cut):

1. **It shows something that is not obvious** from the lecture slide or the textbook figure: a trade-off that depends on a parameter, a failure mode, a quantity that changes by orders of magnitude, an effect that is easy to get wrong by hand.
2. **The student can predict, then check.** There is a question whose answer the figure can confirm or contradict.
3. **It serves a concept that students actually need for the course or its project.** Pages "for completeness" dilute the ones that matter.
4. **It runs in about a second.** No training of real networks. Closed-form fits, tiny models, a few hundred cheap steps, procedural scenes with a seeded random generator.
5. **It is not a duplicate**: another page does not already cover the same mechanism with different sliders.

A page that only lets the student drag a slider and watch a curve move teaches nothing; its questions must ask for a prediction or an explanation.

## Create the files

```bash
node tools/new-concept.js <course> <concept-id> --title "Title" --unit 2 --tags "keyword, keyword"
```

| File | Role |
|---|---|
| `<id>.html` | 15 lines: loads `css/tud.css`, `js/tud.js`, `js/catalog.js`, `course.js`, the maths module and the page script. Do not put anything else in it. |
| `<id>.js` | The page: `TUD.page(...)`, controls, the figure, readouts, questions. |
| `<id>-math.js` | The maths without any DOM code, exported as `module.exports` for node and as `window.<Name>Math` for the browser. Optional (`--no-math`), but recommended as soon as a question contains a number. |
| `<id>-math.test.js` | Unit tests for the maths. Every number that appears in a question or an answer is tested here. |

The concept id is lowercase with hyphens and becomes the file name and URL. The tool registers the concept at the end of the course's `concepts` list; move the line to change the order.

## Anatomy of `<id>.js`

```js
(function () {
  const C = TUD.col, M = LinearRegressionMath;
  const P = TUD.page({ course: 'ro47002', id: 'linear-regression', goal: 'Explain ...' });

  // 1 state
  // 2 controls: scene choice (seg), parameters (slider), toggles, actions last
  // 3 figure:   P.canvas(W, H, draw)   draw reads TUD.col at draw time and uses the shared helpers
  // 4 readouts: P.readout('label')     returns a setter for the number
  // 5 questions P.questions([...])
})();
```

The generated skeleton is a complete, working example of all five parts. [api.md](api.md) lists every control and helper.

Rules of thumb:

- **One redraw function.** Every control changes state and calls `view.redraw()` and the readout setters. Do not draw from several places.
- **Colors from `TUD.col` only**, read inside the draw function, so that all themes work. The meaning of each color is fixed ([style-guide.md](style-guide.md)).
- **Reuse the helpers** (`TUD.axes`, `plotLine`, `legend`, `cells`, `bev`, `box`, `handle`, `drag`, `player`) instead of drawing your own. If a helper is missing for something that two pages need, add it to `js/tud.js` and document it in `api.md`.
- **Page-specific CSS** is the exception. If you need it, inject a `<style>` element from the page script and use only the CSS variables.
- **Interaction:** drag to move, click to select, hover to inspect. Keyboard access comes from the standard controls; do not hide information behind hover only.
- **Motion:** use `TUD.loop`, ease toward targets, and respect `TUD.reduceMotion`.
- **Determinism:** use `TUD.rand(seed)` instead of `Math.random()`, so that every student sees the same scene and the questions can refer to it.

## The maths module

Keep everything that can be wrong in numbers in `<id>-math.js`:

```js
(function (root) {
  const M = {};
  M.iou = function (a, b) { /* ... */ };
  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.IoUMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
```

Test it in `<id>-math.test.js` with node's test runner (`node tools/test.js`). A figure that is drawn wrongly is visible; a number in an answer that is wrong is not.

## Size and dependencies

At most 100 kB for `.html` + `.js` + `-math.js` together (`validate` errors above 100 kB and warns above 80 kB). No libraries, no network requests, no images or data files, no `localStorage`. Generate everything procedurally.

## Checklist before a page is done

1. `node tools/validate.js <course>`: no errors, no warnings.
2. `node tools/test.js <course>`: passes.
3. `/tools/check.html?only=<course>` in the browser, in the default theme and with `?theme=black`: the page loads, has a goal, a canvas, 4 or 5 main questions and at most 3 deeper ones, and every **Show** button works.
4. Look at the page, in both themes: no overlapping labels, no text outside the canvas, readable colors, a sensible state after every **Show**.
5. Resize the window to phone width: the controls move below the figure, nothing scrolls sideways.
6. Read every visible sentence against [style-guide.md](style-guide.md), and every question against [questions.md](questions.md).
7. A second person (ideally a teaching assistant) reads the questions and the answers. Every sentence must be one the course coordinator would sign.
