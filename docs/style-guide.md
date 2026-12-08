# Style guide

The site must look and read as one work. The rules below come from the design of the first course and apply to every course.

## Text

The course coordinator must be able to sign every sentence as their own.

- **Register:** a lecturer writing a course reader. Precise, terse, technical. American spelling (normalization, color, neighbor, meter).
- **Not allowed:** marketing, slogans, enthusiasm, exclamation marks, emoji, em dashes, rhetorical questions, and words such as "let's", "dive", "unlock", "powerful", "magic", "simply", "insight", "intuition". `tools/validate.js` warns about the common ones.
- **Visible text by default is minimal:** the title (from the catalog), one goal sentence, control labels, readout labels, and the questions. No instruction paragraphs, no "about this page", no notes about how the page is built, how large it is or that it runs in the browser. Nothing that is not meant for students.
- **Goal sentence:** one sentence, at most about 30 words, starting with an operational verb: Compute, Explain, Predict, Relate, Derive, Estimate, Compare. It says what the student can do after the page.
- **Capital first letter:** every label, legend entry, control name, option, button, readout label and line of canvas text starts with a capital letter. `TUD.cap` does this automatically in `TUD.label`, `TUD.legend`, `P.seg`, `P.slider`, `P.toggle`, `P.buttons` and `P.readout`, so write the source in lowercase or capitalized, as you like. Math stays as written: a label that starts with a symbol (`x₁`, `a₁ − y₁`, `sgn(...)`, `zero_grad`) or a function or unit name is not changed. Captions are shown in capitals by the CSS.
- **Control labels:** noun phrases, with the standard symbol where one exists (`<i>k</i>`, `&eta;`, `&beta;`). Tooltips (`tip`) are factual and at most about 15 words.
- **As few numbers as possible:** colors, positions and shapes carry the values; a number appears only where the student needs it to answer a question or check a computation. No value on every cell of a grid or every point of a plot. Show the one number that matters (the current output, the loss, the result of the hand computation), in a readout or next to the selected item, and leave the rest to hover.
- **Canvas text:** short: axis names with units in parentheses (`range (m)`), a few labels, a legend. Numbers that matter go into readouts, not onto the canvas.
- **Facts about a course:** state a fact about the course (settings of a project, thresholds of a benchmark, a lecture's notation) only if you found it in the course material or code. Name the source in a code comment.
- **Citations** belong in answers of deeper questions (`He et al., 2016`), not in main answers or the figure.

## Color

Colors have one meaning on every page (see [api.md](api.md#colors-and-themes)): `accent` main data, `q` comparison, `hi` current or selected, `good` ground truth or correct, `neg` error or removed, `ink2` thresholds and secondary labels.

- Never hard-code a color. Read `TUD.col` at draw time. White text on a solid accent fill is the one exception.
- Few colors per figure: accent for the main thing, `hi` for the selected thing, `neg` for errors.
- A meaning must not rest on color alone: use dash patterns, shapes or labels as well (color-blind students, printouts).
- Grayscale images: `TUD.gray(v)`. Signed values: `TUD.div(v, scale)`. Probabilities and heatmaps: `TUD.seq(v)`.
- The default theme is `white` (light background, white top bar with the cyan logo). The black themes exist for testing and for a possible dark mode.

## Figure

- Sizes: one wide canvas (`TUD.SIZE.wide`, 1000 x 460) or two square canvases (`twoCol`). Labels at least 12 px in logical units; 11 px is allowed for secondary annotations (axis ticks, a scale bar, a hint under a panel), never smaller.
- Lines 1 to 2 px, 2 to 2.5 px for the emphasized item, dots 6 to 8 px.
- Legend in one row at the top left, axes start below it.
- Grids and frames are recessive (`line`, low alpha).
- Metric scenes use the bird's-eye frame `TUD.bev`: x forward (up), y left (left), yaw counter-clockwise from x, a scale bar in meters.

## Controls

- Order in the panel: scene or data choice (`seg`), parameters (`slider`), toggles, actions (`player`, reset) last. At most about 8 controls.
- Drag to move, click to select, hover to inspect (inspected values appear in readouts).
- Defaults show the most instructive state, not an empty or trivial one. Reset returns to it.
- Everything that is trained or optimized finishes within one to two seconds.

## Motion and accessibility

- Ease toward targets with `TUD.loop`; respect `TUD.reduceMotion`.
- Every canvas has a label (`P.canvas(..., { label })`); controls are real `input`, `button` elements and keyboard operable; tooltips are available on focus.
- Contrast: text on the theme backgrounds is checked; check any new text color.
- Layout works from phone width: controls move below the figure at 900 px, nothing scrolls sideways.

## Code

- Plain ES2017 in IIFEs, no modules, no build step. One concept per file set. Comment the intent of a figure in the first lines and the source of every course-specific number.
- No network requests, no `localStorage`, no external images. Fonts: the only external resource is Roboto Slab for headings; pages must stay usable without it.
