# Add a course

A course is a folder with a `course.js`, an `index.html` and its concept pages. Nothing outside the folder changes except one line in `js/catalog.js`.

## 1. Create it

```bash
node tools/new-course.js ro47002 --code RO47002 --name "Machine Learning for Robotics" \
  --about "One or two sentences for the course tile and the course page." \
  --units "1=Linear models,2=Neural networks,3=Probabilistic models"
```

| Option | Meaning |
|---|---|
| `<id>` | folder and URL name: lowercase letters, digits and hyphens, usually the course code (`ro47002`) |
| `--code` | course code as shown to students |
| `--name` | course name |
| `--about` | description on the home page tile and the course page; plain text or simple HTML |
| `--units` | `number=name` pairs; the teaching units concepts are grouped by |
| `--unit` | what a unit is called, default `Lecture` (use `Week` or `Module` if you prefer) |

This creates `<id>/course.js`, `<id>/index.html` and adds the id to `order` in `js/catalog.js`.

If `<id>/course.js` already exists as a placeholder (`later: true`, as `ro47002` does now), run the same command without `--code` and `--name`: it removes the flag and creates the course page. Edit `about` and `units` in `course.js` by hand afterwards.

## 2. The course file

```js
CATALOG.courses.push({
  id: 'ro47002', code: 'RO47002', name: 'Machine Learning for Robotics',
  about: '...',
  unitName: 'Lecture',
  units: { 1: 'Linear models', 2: 'Neural networks' },
  concepts: [
    { id: 'linear-regression', unit: 1, title: 'Linear regression', tags: 'least squares, residuals' },
  ],
});
```

- `concepts` is the order of the pages and of the previous and next arrows. Within the course page the tiles are grouped by `unit`, in the order of `units`.
- `title` is shown as the page heading and on the tile. Keep it a short noun phrase.
- `tags` is the small grey line on the tile: a few keywords, lowercase except for names.
- `later: true` shows the course as a disabled tile on the home page (use it for a course that is announced but not built).

## 3. Plan the content before building

Write down, per teaching unit, the concepts a student has to understand (not memorize), and for each concept what the page shows that the lecture slides cannot. [add-a-concept.md](add-a-concept.md) lists the criteria for a page that is worth building. A useful size is 10 to 20 concepts per course; a page per slide is too many.

Keep course material that is not for students (coverage maps, reviews, drafts) outside this folder, or in a folder that is ignored by git (`private/` is in `.gitignore`).

## 4. Build the concepts

```bash
node tools/new-concept.js ro47002 linear-regression --title "Linear regression" --unit 1 --tags "least squares, residuals"
```

See [add-a-concept.md](add-a-concept.md). Check the course at any time with

```bash
node tools/validate.js ro47002
node tools/test.js ro47002
```

and by opening `/tools/check.html?only=ro47002` in the browser.

## 5. Course-specific things

- **Shared code stays shared.** If a figure helper is useful for two courses, it belongs in `js/tud.js` (and `docs/api.md`). If it is only for one concept, define it inside that concept's file.
- **Course-specific data** (for example the settings of a course project) goes into the concept's maths module with a comment saying where it comes from. Do not state a fact about a course project unless you checked it in the course material.
- **A different look for one course is not supported on purpose.** Students move between courses and should find the same interface.
