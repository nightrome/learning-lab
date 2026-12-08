# Tools

All tools are Node scripts without dependencies (Node 18 or newer) in `tools/`. Run them from the project folder. The same commands are available as `npm run <name>`, for example `npm run validate`.

| Command | Purpose |
|---|---|
| `node tools/serve.js [port]` | static server for local work, default `http://127.0.0.1:8765/` |
| `node tools/validate.js [course] [--strict]` | static checks (no browser) |
| `node tools/test.js [course]` | unit tests of the maths modules (`<course>/*.test.js`) |
| `tools/check.html` (open in the browser) | loads every page in a frame, reports JavaScript errors and the page structure |
| `node tools/check.js [target] [--theme t] [--shots dir]` | the same with a headless Edge or Chrome, optionally with screenshots |
| `node tools/new-course.js <id> --code C --name N --about A [--units "1=a,2=b"]` | create or activate a course |
| `node tools/new-concept.js <course> <id> --title T [--unit N] [--tags "a, b"] [--no-math]` | create a concept page from the templates |

## validate

Errors (exit code 1):

- a course listed in `order` without a `course.js`; a concept without its `.html` or `.js`; an `.html` that does not load the toolkit, `course.js`, its script or its maths module (the maths module must load first);
- duplicate or malformed ids; a syntax error in any script;
- a concept above 100 kB (`.html` + `.js` + `-math.js`).

Warnings (exit code 1 only with `--strict`):

- a unit that the course does not define; a page in the folder that the course does not list; a title longer than 60 characters;
- no goal, no questions, a page that calls `TUD.page` with a different id or course than its file;
- network or storage access in a page; DOM access in a maths module; a maths module without `module.exports`;
- text rules in string literals: em dash, exclamation mark, British spelling, informal or promotional wording, TODO. The scan is approximate; read the warning in context.

## check.html and check.js

Both open every page of the site (or of one course) and look for:

- a JavaScript error (the red bar `#jserr` that `tud.js` shows), an empty page, a missing canvas;
- no goal sentence; fewer than 4 or more than 5 main questions; more than 3 deeper ones.

`check.html` runs in any browser and needs only the server. It also presses every **Show** button and checks again for errors. Options: `?theme=black`, `?only=<course>`. It does not take screenshots.

`check.js` starts its own server and runs a headless Edge or Chrome per page; it can save screenshots (`--shots dir`) so that you can look at the pages without opening them. Set `BROWSER=<path>` if the browser is not found.

If `check.js` reports "no DOM", the headless browser printed nothing. This happened after a browser update on the development machine (headless `--dump-dom` returned an empty result even for a blank page). Use `check.html` instead, or update or reinstall the browser.

## Tests

`node tools/test.js` runs every `<course>/*.test.js` with `node --test`. Tests exist for the maths modules (see `ro47020/iou-math.test.js`); the generated `-math.test.js` is a template to extend.

## Scaffolding

`new-course` and `new-concept` copy files from `templates/` and edit `js/catalog.js` and `<course>/course.js`. If a placeholder in a template changes, the tools change with it; the placeholders are `{{ID}}`, `{{TITLE}}`, `{{COURSE}}`, `{{MATH}}` and similar, see the files.

## Continuous integration

`.github/workflows/validate.yml` runs `validate` and `test` on every push and pull request when the project is on GitHub. It does not need a browser.
