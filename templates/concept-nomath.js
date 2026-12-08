/* {{TITLE}}. Working skeleton without a separate maths module: a line y = a x + b with two sliders.
   Replace the figure, the controls and everything marked TODO. Rules for text and colors: docs/style-guide.md. Helper reference: docs/api.md. */
(function () {
  const C = TUD.col;
  const P = TUD.page({
    course: '{{COURSE}}', id: '{{ID}}',
    goal: 'TODO: one sentence that starts with a verb (Compute, Explain, Predict, Compare) and says what the student can do afterwards.',
  });

  let a = 1, b = 0;
  const [W, H] = TUD.SIZE.wide;
  const line = (x) => a * x + b;

  const sA = P.slider({ sym: '<i>a</i>', name: 'slope', tip: 'TODO: a factual hint of at most 15 words.', min: -3, max: 3, step: 0.1, value: a,
    fmt: (v) => TUD.fmt(v, 1), onInput: (v) => { a = v; changed(); } });
  const sB = P.slider({ sym: '<i>b</i>', name: 'offset', min: -2, max: 2, step: 0.1, value: b,
    fmt: (v) => TUD.fmt(v, 1), onInput: (v) => { b = v; changed(); } });

  const view = P.canvas(W, H, (g) => {
    const ax = TUD.axes(g, { x: 60, y: 44, w: W - 90, h: H - 90 }, { x: [-3, 3], y: [-6, 6], xlabel: 'x', ylabel: 'y' });
    const xs = Array.from({ length: 61 }, (_, i) => -3 + i * 0.1);
    TUD.plotLine(g, ax, xs, xs.map(line), { color: C.accent, width: 2.5 });
    TUD.legend(g, 60, 16, [{ label: 'y = a x + b', color: C.accent, kind: 'line' }]);
  }, { caption: 'TODO caption' });

  const rY = P.readout('y(1)');
  function changed() { view.redraw(); rY(TUD.fmt(line(1), 2)); }
  changed();

  P.questions([
    { q: 'TODO: a scenario or explain question in the register of the lecture.', a: 'TODO: what a good answer contains.', show: () => { sA.set(2); sB.set(1); } },
    { q: 'TODO: a small hand computation.', a: 'TODO' },
    { q: 'TODO: an explain or compare question.', a: 'TODO' },
    { q: 'TODO: a question that links the concept to the course application.', a: 'TODO' },
  ]);
})();
