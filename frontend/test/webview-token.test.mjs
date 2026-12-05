import assert from 'node:assert/strict';
import test from 'node:test';
import { takeWebViewToken } from '../src/webview-token.js';

function open(suffix) {
  const historyUpdates = [];
  const token = takeWebViewToken(
    { href: 'https://example.test/app' + suffix },
    { replaceState: (_state, _title, url) => historyUpdates.push(url) },
  );
  return { token, historyUpdates };
}

test('preserves query-based WebView entry and removes the token before exchange', () => {
  assert.deepEqual(open('?theme=dark&token=fixture%2Babc#home'), {
    token: 'fixture+abc', historyUpdates: ['/app?theme=dark#home'],
  });
});

test('accepts a fragment and preserves other parameters', () => {
  assert.deepEqual(open('?theme=dark#token=fixture&screen=home'), {
    token: 'fixture', historyUpdates: ['/app?theme=dark#screen=home'],
  });
});

test('scrubs empty or ambiguous credentials without using them', () => {
  for (const suffix of ['?token=', '?token=one&token=two', '?token=one#token=two']) {
    assert.deepEqual(open(suffix), { token: null, historyUpdates: ['/app'] });
  }
  assert.deepEqual(open('#home'), { token: null, historyUpdates: [] });
});
