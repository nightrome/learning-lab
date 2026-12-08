/* {{TITLE}}. Page code; the maths lives in {{MATHFILE}} (no DOM, testable in node).
   This file is a working skeleton: a line y = a x + b with two sliders. Replace the figure, the controls and everything marked TODO.
   Rules for text and colors: docs/style-guide.md. Helper reference: docs/api.md. */
(function () {
  const C = TUD.col, M = {{MATH}};
  const P = TUD.page({
    course: '{{COURSE}}', id: '{{ID}}',
    goal: 'TODO: one sentence that starts with a verb (Compute, Explain, Predict, Compare) and says what the student can do afterwards.',
  });

  /* ---------- state ---------- */
  let a = 1, b = 0;
  const [W, H] = TUD.SIZE.wide;

  /* ---------- controls: scene choice first, then parameters, then toggles, then actions ---------- */
  const sA = P.slider({ sym: '<i>a</i>', name: 'slope', tip: 'TODO: a factual hint of at most 15 words.', min: -3, max: 3, step: 0.1, value: a,
    fmt: (v) => TUD.fmt(v, 1), onInput: (v) => { a = v; changed(); } });
  const sB = P.slider({ sym: '<i>b</i>', name: 'offset', min: -2, max: 2, step: 0.1, value: b,
    fmt: (v) => TUD.fmt(v, 1), onInput: (v) => { b = v; changed(); } });
  P.sep();
  P.buttons([{ label: 'Reset', onClick: () => { sA.set(1, true); sB.set(0, true); a = 1; b = 0; changed(); } }]);

  /* ---------- figure: read colors from TUD.col at draw time, so every theme works ---------- */
  const view = P.canvas(W, H, (g) => {
    const ax = TUD.axes(g, { x: 60, y: 44, w: W - 90, h: H - 90 }, { x: [-3, 3], y: [-6, 6], xlabel: 'x', ylabel: 'y' });
    const xs = Array.from({ length: 61 }, (_, i) => -3 + i * 0.1);
    TUD.refLine(g, ax, 0, { label: 'y = 0' });
    TUD.plotLine(g, ax, xs, xs.map((x) => M.line(a, b, x)), { color: C.accent, width: 2.5 });
    TUD.legend(g, 60, 16, [{ label: 'y = a x + b', color: C.accent, kind: 'line' }, { label: 'threshold', color: C.ink2, kind: 'dash' }]);
  }, { caption: 'TODO caption' });

  /* ---------- readouts: the numbers that matter go here, not onto the canvas ---------- */
  const rY = P.readout('y(1)');
  function changed() { view.redraw(); rY(TUD.fmt(M.line(a, b, 1), 2)); }
  changed();

  /* ---------- questions: 4 or 5 main, up to 3 more with deeper: true. show() puts the figure into the state of the answer ---------- */
  P.questions([
    { q: 'TODO: a scenario or explain question in the register of the lecture.', a: 'TODO: what a good answer contains, one to three sentences.',
      show: () => { sA.set(2); sB.set(1); } },
    { q: 'TODO: a small hand computation with a numeric answer.', a: 'TODO: the steps in one line, and the result.' },
    { q: 'TODO: an explain or compare question.', a: 'TODO' },
    { q: 'TODO: a question that links the concept to the course application.', a: 'TODO' },
    { q: 'TODO: a derivation or detail beyond the lecture level.', a: 'TODO', deeper: true },
  ]);
})();
