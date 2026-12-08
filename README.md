# Learning Lab

Interactive figures for university courses: one concept per page, a few controls, and questions to work through. Plain HTML, canvas and JavaScript without dependencies and without a build step; the folder can be served from any static host, for example GitHub Pages. The look follows the TU Delft web style.

Courses live side by side in their own folders and share one toolkit. Adding a course or a concept is a command plus the figure itself.

| Course | Folder | Status |
|---|---|---|
| RO47020 Advanced Machine Perception | `ro47020/` | 18 concepts |
| RO47002 Machine Learning for Robotics | `ro47002/` | placeholder, activate with `new-course` |

The site name (`IV Learning Lab` at the time of writing) is set in `js/catalog.js`.

## Quick start

Requirements: Node 18 or newer (tools only; the site itself needs no Node) and any modern browser.

```bash
node tools/serve.js              # http://127.0.0.1:8765/
node tools/validate.js           # static checks, no browser needed
node tools/test.js               # unit tests of the maths modules
```

Then open http://127.0.0.1:8765/ for the home page and http://127.0.0.1:8765/tools/check.html to load every page and list errors.

Add a course and a first concept:

```bash
node tools/new-course.js ro47002 --code RO47002 --name "Machine Learning for Robotics" --about "One or two sentences." --units "1=Linear models,2=Neural networks"
node tools/new-concept.js ro47002 linear-regression --title "Linear regression" --unit 1 --tags "least squares, residuals"
```

`new-concept` writes a working skeleton (a slider, a plot, a readout, questions). Replace what is marked TODO; `validate` keeps reporting the TODOs until they are gone.

## Layout

```
index.html              home page: list of courses (built from the catalog)
js/catalog.js           site name, description and the order of the courses
js/tud.js               toolkit: themes, page skeleton, controls, questions, canvas and figure helpers
js/pages.js             builds the home page and the course pages from the catalog
css/tud.css             design tokens, four themes, layout
assets/                 TU Delft logo (white, cyan and black versions)
<course>/course.js      the course: code, name, units (lectures), list of concepts
<course>/index.html     course page: the concepts grouped by unit (generic, 15 lines)
<course>/<id>.html      one concept: loads the toolkit and the scripts below (generic, 15 lines)
<course>/<id>.js        the figure, the controls and the questions of the concept
<course>/<id>-math.js   optional: the maths of the concept without DOM code
<course>/<id>-math.test.js  optional: unit tests of the maths (node)
templates/              what the scaffolding tools copy
tools/                  serve, validate, test, check, new-course, new-concept
docs/                   documentation (below)
```

Everything a course needs is inside its folder. Only `js/catalog.js` knows which courses exist, and `tools/new-course.js` edits it.

## Documentation

| Document | Read it when |
|---|---|
| [docs/add-a-course.md](docs/add-a-course.md) | you start a new course |
| [docs/add-a-concept.md](docs/add-a-concept.md) | you build a page; includes how to decide whether a concept deserves one |
| [docs/api.md](docs/api.md) | you need a control, a figure helper or a color from the toolkit |
| [docs/style-guide.md](docs/style-guide.md) | you write any visible text or choose colors |
| [docs/questions.md](docs/questions.md) | you write the questions of a page |
| [docs/tools.md](docs/tools.md) | you run the checks, or something does not work |
| [docs/deployment.md](docs/deployment.md) | you publish the site, for example on GitHub Pages |

## Principles

1. One concept per page, understanding before completeness. Nothing trains for longer than a second or two.
2. Minimal text: title, one goal sentence, control labels, readouts and questions. The questions are the most important part of a page.
3. Every page looks and behaves the same: same controls, same color meaning, same helpers for axes, legends, grids and boxes. A student learns the interface once.
4. Static and small: no libraries, no network requests, no stored state, at most 100 kB per concept.
5. The text reads as written by the lecturer of the course: scientific register, American spelling, no slogans.

## Branding

The TU Delft look is a design choice, not a dependency: colors and fonts are tokens in `css/tud.css`, the logo files are in `assets/`, and the logo is chosen in `logoSrc()` in `js/tud.js`. For another institution replace those three. The JavaScript namespace is `TUD` for historical reasons.

## Licensing and content

The code and pages are released under the MIT license (see `LICENSE`). The TU Delft name and logo in `assets/` are not covered by it. Material that is not your own, or not for students, must not be committed to this folder (see [docs/questions.md](docs/questions.md)).
