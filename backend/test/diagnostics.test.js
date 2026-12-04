import assert from 'node:assert/strict';
import test from 'node:test';
import { getDemoBilling } from '../src/billing/demo.js';
import { diagnoseInternet } from '../src/billing/diagnostics.js';

const expected = [
  ['whitelist', undefined],
  ['cooldown', undefined],
  ['unpaid', 15001],
  ['package_empty', undefined],
  ['negative_balance', 4635],
  ['no_mobile_internet', undefined],
  ['limited_internet', undefined],
  ['normal', undefined],
];

test('all eight demo accounts produce the expected cause and amount', () => {
  const actual = expected.map((_, index) => {
    const result = diagnoseInternet(getDemoBilling(String(index + 1)));
    return [result.reason, result.amount];
  });
  assert.deepEqual(actual, expected);
});

test('the first matching cause wins when several restrictions apply', () => {
  const billing = {
    ...getDemoBilling('3'),
    restricted: true,
    services: [2207, 2027],
    balance: -3635,
  };
  assert.equal(diagnoseInternet(billing).reason, 'whitelist');
});
