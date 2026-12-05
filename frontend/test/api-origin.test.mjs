import assert from 'node:assert/strict';
import test from 'node:test';
import { isProtectedEndpoint } from '../src/api-origin.js';

test('allows HTTPS and local development, including the Android emulator', () => {
  assert.equal(isProtectedEndpoint('https://example.test'), true);
  assert.equal(isProtectedEndpoint('http://localhost:3000'), true);
  assert.equal(isProtectedEndpoint('http://[::1]:3000'), true);
  assert.equal(isProtectedEndpoint('http://10.0.2.2:3000', true), true);
});

test('blocks unencrypted remote APIs and credentials in URLs', () => {
  for (const address of ['http://example.test', 'http://10.0.2.2', 'https://user:pass@example.test', 'file:///index.html']) {
    assert.equal(isProtectedEndpoint(address), false);
  }
});
