/* Tests for {{ID}}-math.js. Run all tests with: node tools/test.js
   Check every number that appears in a question or an answer here, so the page text cannot drift from the maths. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('./{{ID}}-math.js');

test('line', () => {
  assert.strictEqual(M.line(2, 1, 3), 7);
});
