/* Maths of {{TITLE}}. No DOM access, so it runs in the browser (window.{{MATH}}) and in node (require). Test it in {{ID}}-math.test.js. */
(function (root) {
  const M = {};

  /* TODO: replace with the functions the figure needs */
  M.line = (a, b, x) => a * x + b;

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.{{MATH}} = M;
})(typeof window !== 'undefined' ? window : globalThis);
