# Deployment

The site is a folder of static files. The project folder itself (with `index.html` at the top) is what gets served.

## GitHub Pages

1. Create a repository for this folder (the folder is the repository root, so `index.html` is at the top).
2. Check what goes in. See "Before publishing" below.
3. Push to the default branch.
4. In the repository, Settings > Pages > Build and deployment: source "Deploy from a branch", branch `main`, folder `/ (root)`.
5. The site is at `https://<owner>.github.io/<repository>/`. All links in the site are relative, so a project page under a sub-path works without configuration.

Updates are deployed by pushing. There is no build step.

## Before publishing

- **Only your own material.** Notes, drafts and exports that are not for students do not belong in the repository ([questions.md](questions.md)). Keep them in `private/` (ignored by git) or outside the folder.
- **Read every question and answer** once with a colleague who teaches the course.
- **License.** The repository has a `LICENSE` file (MIT). The TU Delft name and logo (`assets/`) are not covered by it; check the university's rules before using them in a fork, or replace them (see the Branding section of the README).
- **Names.** The site name in `js/catalog.js` and the page titles are final.
- **Run the checks:** `node tools/validate.js --strict` and `node tools/test.js`, and `/tools/check.html` in a browser. The check page can stay on the site or be deleted; it does nothing harmful.

## Other hosts

Any static host works (the university web space, an object store, Netlify). Upload the folder without `tools/`, `docs/` and `templates/` if you want a minimal site; the pages need only `index.html`, `css/`, `js/`, `assets/` and the course folders.

## Offline copy for a lecture

Run `node tools/serve.js` and open `http://127.0.0.1:8765/`. The heading font (Roboto Slab) is loaded from Google Fonts; without a network connection the pages fall back to a system serif font.
