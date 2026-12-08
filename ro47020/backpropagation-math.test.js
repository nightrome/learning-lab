/* Tests for backpropagation-math.js. Run all tests with: node tools/test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('./backpropagation-math.js');

const close = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 1e-6), a + ' is not close to ' + b);
const clone = (q) => ({ x: q.x.slice(), y: q.y.slice(), b: q.b.slice(), W: q.W.map((r) => r.slice()) });
const L = (q, act, loss) => M.layerBackward(q, act, loss).L;

/* a 3 x 4 layer with values away from the kinks of ReLU and |.| */
const Q = { x: [0.9, 0.2, 0.7, 0.4], y: [1, 0, 0.3], b: [0.1, -0.05, 0.2],
  W: [[0.3, -0.2, 0.5, 0.1], [0.2, 0.4, -0.3, 0.6], [-0.1, 0.25, 0.35, 0.15]] };

for (const act of ['relu', 'sigmoid']) for (const loss of ['l2', 'l1']) {
  test('layerBackward matches central differences (' + act + ', ' + loss + ')', () => {
    const g = M.layerBackward(Q, act, loss), h = 1e-6;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 4; j++) {
        const a = clone(Q), b = clone(Q); a.W[i][j] += h; b.W[i][j] -= h;
        close(g.gW[i][j], (L(a, act, loss) - L(b, act, loss)) / (2 * h), 1e-5);
      }
      const a = clone(Q), b = clone(Q); a.b[i] += h; b.b[i] -= h;
      close(g.gb[i], (L(a, act, loss) - L(b, act, loss)) / (2 * h), 1e-5);
    }
    for (let j = 0; j < 4; j++) {
      const a = clone(Q), b = clone(Q); a.x[j] += h; b.x[j] -= h;
      close(g.gx[j], (L(a, act, loss) - L(b, act, loss)) / (2 * h), 1e-5);
    }
  });
}

test('the gradient of a weight row is the input scaled by dL/dz', () => {
  const g = M.layerBackward(Q, 'sigmoid', 'l2');
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) close(g.gW[i][j], g.gz[i] * Q.x[j], 1e-12);
});

test('the general layer agrees with the 2 x 2 layer of the graph view', () => {
  const p = { x: [1, 0.5], W: [[0.8, -0.4], [0.3, 0.6]], b: [0.1, -0.2], y: [0.5, 1.0] };
  const a = M.backward(p, 'relu', 'l2'), b = M.layerBackward(p, 'relu', 'l2');
  close(a.f.L, b.L, 1e-12);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) close(a.g.W[i][j], b.gW[i][j], 1e-12);
  for (let j = 0; j < 2; j++) close(a.g.x[j], b.gx[j], 1e-12);
});

test('a step with a small learning rate lowers the loss', () => {
  const g = M.layerBackward(Q, 'sigmoid', 'l2'), q2 = M.layerStep(Q, g, 0.1);
  assert.ok(L(q2, 'sigmoid', 'l2') < g.L);
});
