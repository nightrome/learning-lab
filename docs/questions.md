# Writing the questions

The questions are the most important part of a page. The figure exists so that a student can answer them with understanding, and so that the answer can be checked.

## Format

- **4 or 5 main questions** and **0 to 3 deeper ones** per page (`deeper: true`, shown in a collapsed "Going further" block). `tools/check.html` warns outside these numbers.
- Each question has an answer text that a good answer contains: one to three sentences, a short list, or for a computation the steps in one line and the result. Every number must be checked, preferably in the unit test of the maths module.
- A question can have a **Show** button (`show: () => ...`) that puts the figure into the state the answer refers to. Give it to every question the figure can illustrate.

## Content

A good page has this mix in its main questions:

| Kind | Example of the form (not of the content) |
|---|---|
| **Scenario reasoning** (at least one) | A team does X and observes Y. What is wrong, and what should they do instead? |
| **Explain or compare** (at least one) | Why does A work? What are advantages and disadvantages of A compared with B? |
| **Small hand computation** (where the topic has one) | An output size, a count of parameters, a gradient as a product of local derivatives, the IoU of two simple boxes. Small numbers, a minute of work. |
| **True or false with a one-line justification**, or choose between options | welcome as a variation |
| **Link to the application** | how the concept appears in the course project or in automated driving |

Deeper questions are for derivations, theory beyond the lecture, and details of a configuration. Cite the standard source there if there is one.

## What a question must not be

- **An instruction to operate the figure.** No "set", "drag", "switch", "move" in the question text. The student answers first, then uses **Show** or the controls to check. At most one main question per page refers to the figure, phrased as an observation ("In the figure, ... Why?").
- **Heavy notation.** Formulas only where the lecture uses them.
- **Answerable only with the page open.** A main question should make sense on paper, without the figure in front of you.
- **A copy of a question from elsewhere** (a textbook, another course, a published problem set), also not with other numbers.

## Originality and sources

- Write the questions and scenarios yourself, from the concept the page teaches.
- Do not copy figures, text or numbers from lecture slides, textbooks or papers. Cite the source where a page builds on one.
- Keep notes that are not for students (coverage maps, drafts, reviews) outside the repository, or in `private/`, which is ignored by git.

## Review

Before a course goes public, one person who teaches the course reads all questions and answers, and signs them. [add-a-concept.md](add-a-concept.md) has the checklist per page. A bank of all questions of a course, with answers, makes this review quick: print it from the page scripts (the `P.questions` arrays) or collect it by opening each page.
