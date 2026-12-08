/* Tests for iou-math.js. Run all tests with: node tools/test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('./iou-math.js');

const box = (x, y, l, w, yaw) => ({ x, y, l, w, yaw: yaw || 0 });
const close = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 1e-9), a + ' is not close to ' + b);

test('identical boxes have IoU 1', () => close(M.iou(box(0, 0, 4, 2), box(0, 0, 4, 2)).iou, 1));

test('two 2 x 2 boxes offset by 1 along x have IoU 1/3', () => close(M.iou(box(0, 0, 2, 2), box(1, 0, 2, 2)).iou, 1 / 3));

test('disjoint boxes have IoU 0', () => assert.strictEqual(M.iou(box(0, 0, 2, 2), box(5, 0, 2, 2)).iou, 0));

test('a 180 degree heading error does not change the IoU', () => close(M.iou(box(0, 0, 4.5, 1.8, 0), box(0, 0, 4.5, 1.8, Math.PI)).iou, 1));

test('the same offset costs a pedestrian more IoU than a car', () => {
  const car = M.atDx(box(0, 0, 4.5, 1.8), box(0, 0, 4.5, 1.8), 0.3), ped = M.atDx(box(0, 0, 0.8, 0.6), box(0, 0, 0.8, 0.6), 0.3);
  assert.ok(ped < car);
});

test('generalized IoU is negative for far apart boxes and equals IoU for identical ones', () => {
  assert.ok(M.giou(box(0, 0, 2, 2), box(10, 0, 2, 2)) < 0);
  close(M.giou(box(0, 0, 2, 2), box(0, 0, 2, 2)), 1);
});
